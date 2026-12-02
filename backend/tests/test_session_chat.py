"""Real PostgreSQL + Redis room protocol tests (opt in on isolated DB)."""

import json
import os
import time
import uuid
from datetime import datetime, timedelta, timezone
import pytest
from app.models.verification import VerificationSession
from app.db.session import SessionLocal
from app.services import chat, room_broker as broker
from app.schemas.verification import ChatMessageCreate
from tests import test_verification_postgres as postgres

# Reuse the isolated database fixture without importing a fixture as a local name.
env = postgres.env
opened = postgres.opened

pytestmark = pytest.mark.skipif(
    not os.getenv("ANTAM_TEST_DATABASE_URL"), reason="requires isolated PostgreSQL"
)


def receive(ws, kind, predicate=lambda frame: True):
    for _ in range(60):
        frame = ws.receive_json()
        if frame["type"] == kind and predicate(frame):
            return frame
    raise AssertionError("Expected WebSocket event did not arrive: " + kind)


def auth(ws, header=None, guest=None):
    ws.send_json(
        {
            "type": "authenticate",
            "access_token": header.get("Authorization", "").replace("Bearer ", "")
            if header
            else None,
            "guest_credential": guest,
        }
    )
    return receive(ws, "snapshot")["session"]


def joined(env):
    a, b, c, h = env
    sid, token = opened(env)
    result = b.post("/api/v1/invitations/redeem", json={"token": token})
    assert result.status_code == 200, result.text
    return sid, result.json()["guest_credential"]


def frame(text, mid=None):
    return {
        "type": "message",
        "client_message_id": mid or str(uuid.uuid4()),
        "content": text,
    }


def test_single_response_push_typing_and_reconnect_history(env):
    a, b, c, h = env
    sid, g = joined(env)
    with (
        a.websocket_connect(f"/api/v1/sessions/{sid}/ws") as sw,
        b.websocket_connect(f"/api/v1/sessions/{sid}/ws") as rw,
    ):
        auth(sw, h[0])
        auth(rw, guest=g)
        rw.send_json({"type": "typing"})
        assert receive(sw, "typing")["role"] == "recipient"
        r = b.post(
            f"/api/v1/sessions/{sid}/responses",
            headers={"X-Session-Guest": g},
            json={"answers": ["Mua sách."]},
        )
        assert r.status_code == 200, r.text
        state = receive(
            sw, "snapshot", lambda f: f["session"]["verification_exchange"]["submitted"]
        )["session"]
        assert state["verification_exchange"]["answers"] == ["Mua sách."]
    with b.websocket_connect(f"/api/v1/sessions/{sid}/ws") as rw:
        state = auth(rw, guest=g)
        assert state["verification_exchange"]["submitted"]
        assert not state["verification_exchange"]["can_respond"]
        assert [m["sequence"] for m in state["messages"]] == [1, 2]


def test_socket_rejects_free_messages_from_both_sides(env):
    a, b, c, h = env
    sid, g = joined(env)
    with (
        a.websocket_connect(f"/api/v1/sessions/{sid}/ws") as sw,
        b.websocket_connect(f"/api/v1/sessions/{sid}/ws") as rw,
    ):
        auth(sw, h[0])
        auth(rw, guest=g)
        for ws in (sw, rw):
            ws.send_json(frame("Không được gửi chat"))
            assert receive(ws, "error")["code"] == 409
    state = a.get(f"/api/v1/sessions/{sid}", headers=h[0]).json()
    assert (
        len(state["messages"]) == 1 and not state["verification_exchange"]["submitted"]
    )


def test_ai_cannot_enable_a_second_reply(env):
    a, b, c, h = env
    sid, g = joined(env)
    gh = {"X-Session-Guest": g}
    assert (
        b.post(
            f"/api/v1/sessions/{sid}/responses",
            headers=gh,
            json={"answers": ["Mua sách."]},
        ).status_code
        == 200
    )
    result = a.post(f"/api/v1/sessions/{sid}/analyze", headers=h[0])
    assert result.status_code == 200, result.text
    assert (
        b.post(
            f"/api/v1/sessions/{sid}/responses",
            headers=gh,
            json={"answers": ["Sửa lại."]},
        ).status_code
        == 409
    )
    state = a.get(f"/api/v1/sessions/{sid}", headers=h[0]).json()
    assert state["analysis"] == result.json()["analysis"]
    assert state["verification_exchange"]["answers"] == ["Mua sách."]


def test_message_history_pagination_remains_private(env):
    a, b, c, h = env
    sid, g = joined(env)
    b.post(
        f"/api/v1/sessions/{sid}/responses",
        headers={"X-Session-Guest": g},
        json={"answers": ["Mua sách."]},
    )
    result = a.get(f"/api/v1/sessions/{sid}/messages?limit=1", headers=h[0]).json()
    assert len(result["items"]) == 1 and result["has_more"]
    before = result["items"][0]["sequence"]
    result = a.get(
        f"/api/v1/sessions/{sid}/messages?before_sequence={before}", headers=h[0]
    ).json()
    assert all(m["sequence"] < before for m in result["items"])
    assert c.get(f"/api/v1/sessions/{sid}/messages", headers=h[2]).status_code == 404


def test_outsider_and_wrong_origin_cannot_join(env):
    a, b, c, h = env
    sid, g = joined(env)
    with c.websocket_connect(f"/api/v1/sessions/{sid}/ws") as ws:
        ws.send_json(
            {
                "type": "authenticate",
                "access_token": h[2]["Authorization"].replace("Bearer ", ""),
            }
        )
        assert receive(ws, "unavailable")["code"] == 404
    from starlette.websockets import WebSocketDisconnect

    with pytest.raises(WebSocketDisconnect):
        with c.websocket_connect(
            f"/api/v1/sessions/{sid}/ws",
            headers={"origin": "https://untrusted.example"},
        ):
            pass


def test_cancel_closes_guest_room_and_blocks_messages(env):
    a, b, c, h = env
    sid, g = joined(env)
    with b.websocket_connect(f"/api/v1/sessions/{sid}/ws") as ws:
        auth(ws, guest=g)
        assert a.post(f"/api/v1/sessions/{sid}/cancel", headers=h[0]).status_code == 200
        closed = receive(ws, "closed")
        assert closed["status"] == "CANCELLED"
    with SessionLocal() as db:
        with pytest.raises(Exception) as exc:
            chat.send(
                db,
                uuid.UUID(sid),
                ChatMessageCreate(client_message_id=uuid.uuid4(), content="late"),
                None,
                g,
            )
        assert exc.value.status_code == 404


def test_expiry_closes_live_guest_socket(env):
    a, b, c, h = env
    sid, g = joined(env)
    with b.websocket_connect(f"/api/v1/sessions/{sid}/ws") as ws:
        auth(ws, guest=g)
        with SessionLocal() as db:
            s = db.get(VerificationSession, uuid.UUID(sid))
            s.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
            db.commit()
        ws.send_json({"type": "ping"})
        assert receive(ws, "closed")["status"] == "EXPIRED"


def test_redis_external_worker_notification():
    sid = uuid.uuid4()
    eid = str(uuid.uuid4())
    with broker.subscribe(sid) as sub:
        # Bypass local queues: this simulates a publish from another API process.
        broker.redis_client().publish(
            "antam:room:" + str(sid),
            json.dumps({"type": "session_changed", "event_id": eid}),
        )
        end = time.monotonic() + 3
        while time.monotonic() < end:
            result = broker.receive(sub)
            if result and result.get("event_id") == eid:
                return
    pytest.fail("Cross-worker Redis notification missing")
