"""Exactly one response, also across concurrent workers and live sockets."""

import os
import uuid
from concurrent.futures import ThreadPoolExecutor
import pytest
from sqlalchemy import select, func
from tests import test_verification_postgres as postgres
from tests.test_session_chat import joined, auth, receive
from app.db.session import SessionLocal
from app.models.verification import VerificationEvent, ChatMessage

env = postgres.env
pytestmark = pytest.mark.skipif(
    not os.getenv("ANTAM_TEST_DATABASE_URL"), reason="requires isolated PostgreSQL"
)


def reply(client, sid, guest, text):
    return client.post(
        f"/api/v1/sessions/{sid}/responses",
        headers={"X-Session-Guest": guest},
        json={"answers": [text]},
    )


def test_batch_response_pushes_once_to_sender_and_recipient(env):
    a, b, c, h = env
    sid, g = joined(env)
    with (
        a.websocket_connect(f"/api/v1/sessions/{sid}/ws") as sw,
        b.websocket_connect(f"/api/v1/sessions/{sid}/ws") as rw,
    ):
        auth(sw, h[0])
        auth(rw, guest=g)
        r = reply(b, sid, g, "Mua sách.")
        assert r.status_code == 200
        for ws in (sw, rw):
            state = receive(
                ws,
                "snapshot",
                lambda f: f["session"]["verification_exchange"]["submitted"],
            )["session"]
            assert state["verification_exchange"]["answers"] == ["Mua sách."]
            assert not state["verification_exchange"]["can_respond"]


def test_concurrent_different_responses_have_only_one_winner(env):
    a, b, c, h = env
    sid, g = joined(env)
    with ThreadPoolExecutor(2) as pool:
        results = list(
            pool.map(lambda text: reply(b, sid, g, text).status_code, ["Một", "Hai"])
        )
    assert sorted(results) == [200, 409]
    state = a.get(f"/api/v1/sessions/{sid}", headers=h[0]).json()
    assert state["verification_exchange"]["answers"] in (["Một"], ["Hai"])
    assert len(state["messages"]) == 2


def test_concurrent_identical_retries_create_one_event_and_answer(env):
    a, b, c, h = env
    sid, g = joined(env)
    with ThreadPoolExecutor(2) as pool:
        results = list(
            pool.map(
                lambda _: reply(b, sid, g, "Một câu trả lời").status_code, range(2)
            )
        )
    assert results == [200, 200]
    with SessionLocal() as db:
        assert (
            db.scalar(
                select(func.count())
                .select_from(VerificationEvent)
                .where(
                    VerificationEvent.session_id == uuid.UUID(sid),
                    VerificationEvent.action == "responses_submitted",
                )
            )
            == 1
        )
        assert (
            db.scalar(
                select(func.count())
                .select_from(ChatMessage)
                .where(
                    ChatMessage.session_id == uuid.UUID(sid),
                    ChatMessage.kind == "answer",
                )
            )
            == 1
        )


def test_response_racing_decision_cannot_record_unseen_content(env):
    a, b, c, h = env
    sid, g = joined(env)
    version = a.get(f"/api/v1/sessions/{sid}", headers=h[0]).json()["version"]

    def decide():
        return a.post(
            f"/api/v1/sessions/{sid}/decision",
            headers=h[0],
            json={
                "decision": "APPROVED",
                "human_confirmed": True,
                "expected_version": version,
            },
        ).status_code

    with ThreadPoolExecutor(2) as pool:
        responded = pool.submit(lambda: reply(b, sid, g, "Mới").status_code)
        decided = pool.submit(decide)
        assert sorted([responded.result(), decided.result()]) == [200, 409]
