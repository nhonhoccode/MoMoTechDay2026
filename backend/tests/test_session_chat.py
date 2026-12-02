"""Real PostgreSQL + Redis room protocol tests (opt in on isolated DB)."""

import json
import os
import time
import uuid
from datetime import datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor
from threading import Event
import pytest
from sqlalchemy import select, func
from app.models.verification import ChatMessage, VerificationSession
from app.db.session import SessionLocal
from app.services import chat, verification as svc, room_broker as broker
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


def test_two_way_chat_typing_and_reload_history(env):
    a, b, c, h = env
    sid, g = joined(env)
    with (
        a.websocket_connect(f"/api/v1/sessions/{sid}/ws") as sender,
        b.websocket_connect(f"/api/v1/sessions/{sid}/ws") as recipient,
    ):
        auth(sender, h[0])
        auth(recipient, guest=g)
        recipient.send_json({"type": "typing"})
        assert receive(sender, "typing")["role"] == "recipient"
        recipient.send_json(frame("Tôi cần 2 triệu để mua sách."))
        saved = receive(recipient, "message_ack")["message"]
        state = receive(
            sender,
            "snapshot",
            lambda f: any(m["id"] == saved["id"] for m in f["session"]["messages"]),
        )["session"]
        assert state["status"] == "SUBMITTED"
        sender.send_json(frame("Phiên này chỉ có 500.000 đồng, vì sao thay đổi?"))
        sent = receive(sender, "message_ack")["message"]
        receive(
            recipient,
            "snapshot",
            lambda f: any(m["id"] == sent["id"] for m in f["session"]["messages"]),
        )
    with b.websocket_connect(f"/api/v1/sessions/{sid}/ws") as ws:
        state = auth(ws, guest=g)
        assert [m["sequence"] for m in state["messages"]] == list(
            range(1, len(state["messages"]) + 1)
        )
        assert any("vì sao thay đổi" in m["content"] for m in state["messages"])


def test_retry_idempotence_and_conflicting_payload(env):
    a, b, c, h = env
    sid, g = joined(env)
    message = frame("Một tin nhắn duy nhất")
    with b.websocket_connect(f"/api/v1/sessions/{sid}/ws") as ws:
        auth(ws, guest=g)
        ws.send_json(message)
        first = receive(ws, "message_ack")["message"]
        ws.send_json(message)
        second = receive(ws, "message_ack")["message"]
        assert first == second
        ws.send_json({**message, "content": "Changed"})
        assert receive(ws, "error")["code"] == 409
    with SessionLocal() as db:
        assert (
            db.scalar(
                select(func.count())
                .select_from(ChatMessage)
                .where(
                    ChatMessage.session_id == uuid.UUID(sid),
                    ChatMessage.client_message_id
                    == uuid.UUID(message["client_message_id"]),
                )
            )
            == 1
        )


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


def test_new_chat_invalidates_analysis_and_approval_requires_human_review(env):
    a, b, c, h = env
    sid, g = joined(env)
    with b.websocket_connect(f"/api/v1/sessions/{sid}/ws") as ws:
        auth(ws, guest=g)
        ws.send_json(frame("Mua sách như thỏa thuận."))
        receive(ws, "message_ack")
        r = a.post(f"/api/v1/sessions/{sid}/analyze", headers=h[0])
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "REVIEW_READY"
        ws.send_json(frame("Nhưng tôi cần 2 triệu."))
        receive(ws, "message_ack")
        r = a.post(
            f"/api/v1/sessions/{sid}/decision",
            headers=h[0],
            json={"decision": "APPROVED"},
        )
        assert r.status_code == 409
        r = a.post(f"/api/v1/sessions/{sid}/analyze", headers=h[0])
        assert r.status_code == 200, r.text
        assert any(
            e["source"].startswith("chat:") for e in r.json()["analysis"]["evidence"]
        )
        assert r.json()["analysis"]["contradictions"]


def test_message_during_ai_discards_late_analysis(env, monkeypatch):
    a, b, c, h = env
    sid, g = joined(env)
    started = Event()
    release = Event()
    with b.websocket_connect(f"/api/v1/sessions/{sid}/ws") as ws:
        auth(ws, guest=g)
        ws.send_json(frame("Mua sách."))
        receive(ws, "message_ack")

        def slow(s):
            started.set()
            assert release.wait(10)
            return {"summary_vi": "old", "risk_level": "low"}

        monkeypatch.setattr(svc, "analyze_session", slow)
        with ThreadPoolExecutor(2) as pool:
            future = pool.submit(
                lambda: a.post(f"/api/v1/sessions/{sid}/analyze", headers=h[0])
            )
            assert started.wait(10)
            ws.send_json(frame("Có thêm thông tin mới."))
            receive(ws, "message_ack")
            release.set()
            assert future.result().status_code == 409
    state = a.get(f"/api/v1/sessions/{sid}", headers=h[0]).json()
    assert not state["analysis"] and not state["analysis_running"]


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


def test_concurrent_chat_sequence_and_history_pagination(env):
    a, b, c, h = env
    sid, g = joined(env)

    def save(text):
        with SessionLocal() as db:
            return chat.send(
                db,
                uuid.UUID(sid),
                ChatMessageCreate(client_message_id=uuid.uuid4(), content=text),
                None,
                g,
            )

    with ThreadPoolExecutor(2) as pool:
        rows = list(pool.map(save, ["One", "Two"]))
    assert abs(rows[0]["sequence"] - rows[1]["sequence"]) == 1
    result = a.get(f"/api/v1/sessions/{sid}/messages?limit=1", headers=h[0]).json()
    assert len(result["items"]) == 1 and result["has_more"]
    before = result["items"][0]["sequence"]
    result = a.get(
        f"/api/v1/sessions/{sid}/messages?before_sequence={before}", headers=h[0]
    ).json()
    assert all(row["sequence"] < before for row in result["items"])
    assert c.get(f"/api/v1/sessions/{sid}/messages", headers=h[2]).status_code == 404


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
