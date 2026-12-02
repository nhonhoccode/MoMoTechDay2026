"""A fixed request and exactly one atomic response; sender alone decides."""

import uuid
from datetime import datetime, timedelta, timezone
from sqlalchemy import select, func
from tests import test_verification as fixtures
from app.models.verification import (
    VerificationSession,
    VerificationQuestion,
    VerificationEvent,
    ChatMessage,
)

env = fixtures.env


def joined(env, **extra):
    sid, t = fixtures.make(env, **extra)
    return sid, fixtures.join(env, t)


def read(env, sid, h=None):
    return env[0].get(f"/api/v1/sessions/{sid}", headers=h or env[3][0]).json()


def post(env, sid, h, answers):
    return env[0].post(
        f"/api/v1/sessions/{sid}/responses", headers=h, json={"answers": answers}
    )


def test_suggestions_precede_request_and_match_purpose(env):
    r = env[0].post(
        "/api/v1/sessions/questions",
        headers=env[3][0],
        json={"purpose": "Tiền chữa bệnh và viện phí"},
    )
    assert r.status_code == 200 and len(r.json()["questions"]) >= 2
    assert "bệnh viện" in r.json()["questions"][0]
    assert env[1].scalar(select(func.count()).select_from(VerificationSession)) == 0


def test_publish_requires_a_question(env):
    c, db, u, h = env
    r = c.post(
        "/api/v1/sessions",
        headers=h[0],
        json={
            "recipient_label": "Demo",
            "amount_vnd": 1,
            "purpose": "Mua sách",
            "questions": [],
        },
    )
    sid = r.json()["id"]
    assert c.post(f"/api/v1/sessions/{sid}/publish", headers=h[0]).status_code == 422
    assert read(env, sid)["status"] == "DRAFT"


def test_all_answers_are_sent_and_locked_together(env):
    sid, g = joined(env, questions=["Mục đích là gì?", "Thời điểm đã thống nhất?"])
    assert read(env, sid, g)["verification_exchange"]["can_respond"]
    r = post(env, sid, g, ["Mua sách.", "Chiều nay."])
    assert r.status_code == 200, r.text
    state = r.json()
    assert (
        state["status"] == "SUBMITTED" and state["verification_exchange"]["submitted"]
    )
    assert not state["verification_exchange"]["can_respond"]
    assert state["verification_exchange"]["answers"] == ["Mua sách.", "Chiều nay."]
    assert len(state["messages"]) == 4
    assert all(q["answer_revision"] == 1 for q in state["verification_questions"])


def test_identical_retry_does_not_send_twice(env):
    sid, g = joined(env)
    a = post(env, sid, g, ["Mua sách."]).json()
    b = post(env, sid, g, ["Mua sách."]).json()
    assert a["version"] == b["version"] and a["messages"] == b["messages"]
    events = (
        env[1]
        .scalars(
            select(VerificationEvent).where(
                VerificationEvent.session_id == uuid.UUID(sid),
                VerificationEvent.action == "responses_submitted",
            )
        )
        .all()
    )
    assert len(events) == 1


def test_second_or_edited_response_is_rejected(env):
    sid, g = joined(env)
    assert post(env, sid, g, ["Mua sách."]).status_code == 200
    assert post(env, sid, g, ["Sửa câu trả lời."]).status_code == 409
    assert read(env, sid)["verification_exchange"]["answers"] == ["Mua sách."]


def test_sender_and_outsider_cannot_respond(env):
    sid, g = joined(env)
    assert post(env, sid, env[3][0], ["Tự trả lời"]).status_code == 403
    assert post(env, sid, env[3][2], ["Người ngoài"]).status_code == 404


def test_missing_and_blank_answers_do_not_partially_commit(env):
    sid, g = joined(env, questions=["Câu đầu?", "Câu sau?"])
    assert post(env, sid, g, ["Chỉ có một"]).status_code == 422
    assert post(env, sid, g, ["Câu đầu", " "]).status_code == 422
    state = read(env, sid, g)
    assert not state["verification_exchange"]["submitted"]
    assert all(q["answer"] is None for q in state["verification_questions"])
    assert len(state["messages"]) == 2


def test_questions_cannot_change_after_sending(env):
    sid, g = joined(env)
    r = env[0].post(
        f"/api/v1/sessions/{sid}/questions",
        headers=env[3][0],
        json={"client_question_id": str(uuid.uuid4()), "question": "Hỏi thêm?"},
    )
    assert r.status_code == 409
    r = env[0].patch(
        f"/api/v1/sessions/{sid}",
        headers=env[3][0],
        json={
            "recipient_label": "Demo",
            "amount_vnd": 1,
            "purpose": "Khác",
            "questions": ["Đổi câu?"],
        },
    )
    assert r.status_code == 409
    assert len(read(env, sid)["verification_exchange"]["questions"]) == 1


def test_old_individual_answer_endpoint_cannot_bypass_one_response(env):
    sid, g = joined(env)
    q = read(env, sid)["verification_questions"][0]
    body = {
        "client_message_id": str(uuid.uuid4()),
        "answer": "Nội dung",
        "expected_answer_revision": 0,
    }
    url = f"/api/v1/sessions/{sid}/questions/{q['id']}/answer"
    assert env[0].post(url, headers=g, json=body).status_code == 409
    assert env[0].post(url, headers=env[3][0], json=body).status_code == 403
    post(env, sid, g, ["Một lần"])
    assert env[0].post(url, headers=g, json=body).status_code == 409


def test_counter_questions_reviews_and_confirmations_are_blocked(env):
    sid, g = joined(env)
    assert (
        env[0]
        .post(
            f"/api/v1/sessions/{sid}/responses",
            headers=g,
            json={"answers": ["Đáp"], "counter_questions": ["Hỏi lại?"]},
        )
        .status_code
        == 422
    )
    post(env, sid, g, ["Đáp"])
    q = read(env, sid)["verification_questions"][0]
    assert (
        env[0]
        .post(
            f"/api/v1/sessions/{sid}/questions/{q['id']}/review",
            headers=env[3][0],
            json={
                "client_message_id": str(uuid.uuid4()),
                "status": "accepted",
                "expected_answer_revision": 1,
            },
        )
        .status_code
        == 409
    )
    assert (
        env[0]
        .post(
            f"/api/v1/sessions/{sid}/confirm-transaction",
            headers=g,
            json={"client_message_id": str(uuid.uuid4()), "confirmed": True},
        )
        .status_code
        == 409
    )


def test_sender_can_decide_after_one_response_without_ai(env):
    sid, g = joined(env)
    state = post(env, sid, g, ["Đã thống nhất."]).json()
    r = env[0].post(
        f"/api/v1/sessions/{sid}/decision",
        headers=env[3][0],
        json={
            "decision": "APPROVED",
            "expected_version": state["version"],
            "human_confirmed": True,
        },
    )
    assert r.status_code == 200 and r.json()["transfer_decision"] == "will_transfer"
    assert not r.json()["decision_context"]["ai_used"]


def test_reply_invalidates_old_decision_version(env):
    sid, g = joined(env)
    old = read(env, sid)
    post(env, sid, g, ["Đã phản hồi."])
    r = env[0].post(
        f"/api/v1/sessions/{sid}/decision",
        headers=env[3][0],
        json={
            "decision": "APPROVED",
            "expected_version": old["version"],
            "human_confirmed": True,
        },
    )
    assert r.status_code == 409


def test_recipient_cannot_choose_transfer(env):
    sid, g = joined(env)
    post(env, sid, g, ["Đáp"])
    r = env[0].post(
        f"/api/v1/sessions/{sid}/decision",
        headers=g,
        json={"decision": "APPROVED", "human_confirmed": True},
    )
    assert r.status_code == 401


def test_sender_may_decline_before_response(env):
    sid, g = joined(env)
    r = env[0].post(
        f"/api/v1/sessions/{sid}/decision",
        headers=env[3][0],
        json={"decision": "REJECTED"},
    )
    assert r.status_code == 200
    assert post(env, sid, g, ["Quá muộn"]).status_code == 409


def test_expired_exchange_rejects_reply(env):
    sid, g = joined(env)
    row = env[1].get(VerificationSession, uuid.UUID(sid))
    row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    env[1].commit()
    assert post(env, sid, g, ["Hết hạn"]).status_code in (404, 409)


def test_old_partial_answer_also_counts_as_already_submitted(env):
    sid, g = joined(env)
    q = env[1].scalar(
        select(VerificationQuestion).where(
            VerificationQuestion.session_id == uuid.UUID(sid)
        )
    )
    q.answer = "Phản hồi bản cũ"
    q.answer_revision = 1
    env[1].commit()
    assert read(env, sid, g)["verification_exchange"]["submitted"]
    assert post(env, sid, g, ["Sửa lại"]).status_code == 409


def test_response_content_erasure_removes_question_answer_and_context(env):
    sid, g = joined(env)
    assert post(env, sid, g, ["Nội dung riêng"]).status_code == 200
    env[0].post(
        f"/api/v1/sessions/{sid}/decision",
        headers=env[3][0],
        json={"decision": "REJECTED"},
    )
    assert (
        env[0].delete(f"/api/v1/history/session/{sid}", headers=env[3][0]).status_code
        == 204
    )
    env[1].expire_all()
    row = env[1].get(VerificationSession, uuid.UUID(sid))
    assert row.deleted_at and not row.responses and not row.decision_context
    assert (
        env[1].scalar(
            select(func.count())
            .select_from(ChatMessage)
            .where(ChatMessage.session_id == row.id)
        )
        == 0
    )
    assert (
        env[1].scalar(
            select(func.count())
            .select_from(VerificationQuestion)
            .where(VerificationQuestion.session_id == row.id)
        )
        == 0
    )
