"""Live verification cards and atomic participant decisions on PostgreSQL/Redis."""

import os
import uuid
from concurrent.futures import ThreadPoolExecutor
import pytest
from tests import test_verification_postgres as postgres
from tests.test_session_chat import joined, auth, receive

env = postgres.env
pytestmark = pytest.mark.skipif(
    not os.getenv("ANTAM_TEST_DATABASE_URL"), reason="requires isolated PostgreSQL"
)


def test_question_answer_review_and_confirmation_push_to_other_socket(env):
    a, b, c, h = env
    sid, g = joined(env)
    gh = {"X-Session-Guest": g}
    with (
        a.websocket_connect(f"/api/v1/sessions/{sid}/ws") as sw,
        b.websocket_connect(f"/api/v1/sessions/{sid}/ws") as rw,
    ):
        auth(sw, h[0])
        initial = auth(rw, guest=g)
        q = initial["verification_questions"][0]
        r = b.post(
            f"/api/v1/sessions/{sid}/questions/{q['id']}/answer",
            headers=gh,
            json={
                "client_message_id": str(uuid.uuid4()),
                "answer": "Mua sách theo thỏa thuận.",
                "expected_answer_revision": 0,
            },
        )
        assert r.status_code == 200, r.text
        state = receive(
            sw,
            "snapshot",
            lambda f: any(
                v["id"] == q["id"] and v["answer"]
                for v in f["session"]["verification_questions"]
            ),
        )["session"]
        assert (
            state["verification_progress"]["roles"]["sender"]["answers_received"] == 1
        )
        assert state["verification_progress"]["ready"]
        r = a.post(
            f"/api/v1/sessions/{sid}/questions/{q['id']}/review",
            headers=h[0],
            json={
                "client_message_id": str(uuid.uuid4()),
                "status": "accepted",
                "expected_answer_revision": 1,
            },
        )
        assert r.status_code == 200, r.text
        receive(
            rw,
            "snapshot",
            lambda f: any(
                v["id"] == q["id"] and v["review_status"] == "accepted"
                for v in f["session"]["verification_questions"]
            ),
        )
        r = b.post(
            f"/api/v1/sessions/{sid}/questions",
            headers=gh,
            json={
                "client_question_id": str(uuid.uuid4()),
                "question": "Bạn dự định chuyển cho việc gì?",
            },
        )
        assert r.status_code == 200, r.text
        receive(
            sw,
            "snapshot",
            lambda f: f["session"]["verification_progress"]["roles"]["sender"][
                "to_answer"
            ]
            == 1,
        )
        r = b.post(
            f"/api/v1/sessions/{sid}/confirm-transaction",
            headers=gh,
            json={"client_message_id": str(uuid.uuid4()), "confirmed": True},
        )
        assert r.status_code == 200, r.text
        receive(
            sw,
            "snapshot",
            lambda f: f["session"]["participant_confirmations"]
            .get("recipient", {})
            .get("confirmed"),
        )


def test_two_concurrent_participant_confirmations_preserve_both(env):
    a, b, c, h = env
    sid, g = joined(env)

    def confirm(headers):
        return a.post(
            f"/api/v1/sessions/{sid}/confirm-transaction",
            headers=headers,
            json={"client_message_id": str(uuid.uuid4()), "confirmed": True},
        ).status_code

    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(confirm, [h[0], {"X-Session-Guest": g}]))
    assert results == [200, 200]
    state = a.get(f"/api/v1/sessions/{sid}", headers=h[0]).json()
    assert all(
        state["participant_confirmations"][role]["confirmed"]
        for role in ("sender", "recipient")
    )


def test_answer_edit_racing_review_cannot_accept_unseen_answer(env):
    a, b, c, h = env
    sid, g = joined(env)
    gh = {"X-Session-Guest": g}
    q = a.get(f"/api/v1/sessions/{sid}", headers=h[0]).json()["verification_questions"][
        0
    ]
    r = b.post(
        f"/api/v1/sessions/{sid}/questions/{q['id']}/answer",
        headers=gh,
        json={
            "client_message_id": str(uuid.uuid4()),
            "answer": "Câu trả lời ban đầu.",
            "expected_answer_revision": 0,
        },
    )
    assert r.status_code == 200

    def edit():
        return b.post(
            f"/api/v1/sessions/{sid}/questions/{q['id']}/answer",
            headers=gh,
            json={
                "client_message_id": str(uuid.uuid4()),
                "answer": "Câu trả lời mới.",
                "expected_answer_revision": 1,
            },
        ).status_code

    def review():
        return a.post(
            f"/api/v1/sessions/{sid}/questions/{q['id']}/review",
            headers=h[0],
            json={
                "client_message_id": str(uuid.uuid4()),
                "status": "accepted",
                "expected_answer_revision": 1,
            },
        ).status_code

    with ThreadPoolExecutor(2) as pool:
        changed = pool.submit(edit)
        checked = pool.submit(review)
        assert changed.result() == 200
        assert checked.result() in (200, 409)
    result = a.get(f"/api/v1/sessions/{sid}", headers=h[0]).json()[
        "verification_questions"
    ][0]
    assert (
        result["answer_revision"] == 2 and result["review_status"] == "awaiting_review"
    )


def test_question_racing_final_decision_has_one_winner(env):
    a, b, c, h = env
    sid, g = joined(env)
    gh = {"X-Session-Guest": g}
    version = a.get(f"/api/v1/sessions/{sid}", headers=h[0]).json()["version"]

    def ask():
        return b.post(
            f"/api/v1/sessions/{sid}/questions",
            headers=gh,
            json={
                "client_question_id": str(uuid.uuid4()),
                "question": "Tôi còn điều cần xác nhận?",
            },
        ).status_code

    def decide():
        return a.post(
            f"/api/v1/sessions/{sid}/decision",
            headers=h[0],
            json={
                "decision": "APPROVED",
                "expected_version": version,
                "human_confirmed": True,
                "acknowledge_incomplete": True,
            },
        ).status_code

    with ThreadPoolExecutor(2) as pool:
        one = pool.submit(ask)
        two = pool.submit(decide)
        results = [one.result(), two.result()]
    assert sorted(results) == [200, 409]
