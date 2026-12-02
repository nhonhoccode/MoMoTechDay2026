"""Human bilateral verification: ownership, revisions, live state and final intent."""

import uuid
from datetime import datetime, timedelta, timezone
from tests import test_verification as fixtures
from app.models.verification import (
    VerificationSession,
    VerificationQuestion,
    ChatMessage,
)
from sqlalchemy import select, func

env = fixtures.env


def joined(env):
    sid, token = fixtures.make(env)
    guest = fixtures.join(env, token)
    return sid, guest


def read(env, sid, headers):
    return env[0].get(f"/api/v1/sessions/{sid}", headers=headers).json()


def question(env, sid, h, text="Bạn muốn đối chiếu điều gì?"):
    r = env[0].post(
        f"/api/v1/sessions/{sid}/questions",
        headers=h,
        json={"client_question_id": str(uuid.uuid4()), "question": text},
    )
    assert r.status_code == 200, r.text
    return next(q for q in r.json()["verification_questions"] if q["question"] == text)


def answer(env, sid, q, h, text="Mua sách theo thỏa thuận."):
    r = env[0].post(
        f"/api/v1/sessions/{sid}/questions/{q['id']}/answer",
        headers=h,
        json={
            "client_message_id": str(uuid.uuid4()),
            "answer": text,
            "expected_answer_revision": q["answer_revision"],
        },
    )
    assert r.status_code == 200, r.text
    return next(v for v in r.json()["verification_questions"] if v["id"] == q["id"])


def review(env, sid, q, h, status="accepted", note=""):
    r = env[0].post(
        f"/api/v1/sessions/{sid}/questions/{q['id']}/review",
        headers=h,
        json={
            "client_message_id": str(uuid.uuid4()),
            "status": status,
            "note": note,
            "expected_answer_revision": q["answer_revision"],
        },
    )
    assert r.status_code == 200, r.text
    return r.json()


def confirm(env, sid, h, value=True):
    r = env[0].post(
        f"/api/v1/sessions/{sid}/confirm-transaction",
        headers=h,
        json={"client_message_id": str(uuid.uuid4()), "confirmed": value},
    )
    assert r.status_code == 200, r.text
    return r.json()


def complete(env):
    sid, g = joined(env)
    h = env[3]
    sq = read(env, sid, h[0])["verification_questions"][0]
    sq = answer(env, sid, sq, g)
    review(env, sid, sq, h[0])
    rq = question(env, sid, g, "Chúng ta đã thống nhất điều gì?")
    rq = answer(env, sid, rq, h[0])
    review(env, sid, rq, g)
    confirm(env, sid, h[0])
    state = confirm(env, sid, g)
    return sid, g, state


def test_both_sides_verify_and_sender_can_choose_without_ai(env):
    sid, g, state = complete(env)
    assert state["verification_progress"]["ready"]
    assert state["analysis"] == {} and state["status"] != "REVIEW_READY"
    r = env[0].post(
        f"/api/v1/sessions/{sid}/decision",
        headers=env[3][0],
        json={
            "decision": "APPROVED",
            "human_confirmed": True,
            "expected_version": state["version"],
            "note": "Tôi đã gọi lại để xác nhận.",
        },
    )
    assert r.status_code == 200, r.text
    result = r.json()
    assert result["transfer_decision"] == "will_transfer"
    assert not result["decision_context"]["ai_used"]
    assert result["decided_by"] == str(env[2][0].id)


def test_reply_is_enough_to_choose_without_reviews_or_two_confirmations(env):
    sid, g = joined(env)
    q = read(env, sid, g)["verification_questions"][0]
    answer(env, sid, q, g)
    state = read(env, sid, env[3][0])
    assert state["verification_progress"]["ready"]
    assert state["verification_progress"]["sender_answers_received"] == 1
    assert not state["participant_confirmations"]
    assert not any(
        q["asker_role"] == "recipient" for q in state["verification_questions"]
    )
    assert state["verification_questions"][0]["review_status"] == "awaiting_review"
    assert state["verification_progress"]["next_actions"]["sender"]["kind"] == "decide"
    r = env[0].post(
        f"/api/v1/sessions/{sid}/decision",
        headers=env[3][0],
        json={
            "decision": "APPROVED",
            "human_confirmed": True,
            "expected_version": state["version"],
        },
    )
    assert r.status_code == 200, r.text
    assert r.json()["decision_context"]["response_count_at_decision"] == 1
    assert not r.json()["decision_context"]["acknowledged_incomplete"]


def test_sender_controls_choice_even_with_unanswered_questions(env):
    sid, g = joined(env)
    state = read(env, sid, env[3][0])
    body = {"decision": "APPROVED", "expected_version": state["version"]}
    r = env[0].post(f"/api/v1/sessions/{sid}/decision", headers=env[3][0], json=body)
    assert r.status_code == 409  # Still needs a deliberate choice by the sender.
    r = env[0].post(
        f"/api/v1/sessions/{sid}/decision",
        headers=env[3][0],
        json={**body, "human_confirmed": True},
    )
    assert r.status_code == 200, r.text
    assert r.json()["decision_context"]["unresolved_issues"]
    assert not r.json()["decision_context"]["acknowledged_incomplete"]


def test_sender_may_decline_at_any_time_without_ai(env):
    sid, g = joined(env)
    r = env[0].post(
        f"/api/v1/sessions/{sid}/decision",
        headers=env[3][0],
        json={"decision": "REJECTED"},
    )
    assert r.status_code == 200 and r.json()["transfer_decision"] == "will_not_transfer"


def test_recipient_cannot_choose_transfer_even_if_all_checks_done(env):
    sid, g, state = complete(env)
    r = env[0].post(
        f"/api/v1/sessions/{sid}/decision",
        headers=g,
        json={
            "decision": "APPROVED",
            "expected_version": state["version"],
            "human_confirmed": True,
        },
    )
    assert r.status_code == 401


def test_cannot_answer_own_question_or_review_the_other_persons_question(env):
    sid, g = joined(env)
    sq = read(env, sid, g)["verification_questions"][0]
    payload = {
        "client_message_id": str(uuid.uuid4()),
        "answer": "self",
        "expected_answer_revision": 0,
    }
    assert (
        env[0]
        .post(
            f"/api/v1/sessions/{sid}/questions/{sq['id']}/answer",
            headers=env[3][0],
            json=payload,
        )
        .status_code
        == 403
    )
    sq = answer(env, sid, sq, g)
    assert (
        env[0]
        .post(
            f"/api/v1/sessions/{sid}/questions/{sq['id']}/review",
            headers=g,
            json={
                "client_message_id": str(uuid.uuid4()),
                "status": "accepted",
                "expected_answer_revision": 1,
            },
        )
        .status_code
        == 403
    )


def test_legacy_review_is_preserved_but_does_not_gate_sender(env):
    sid, g = joined(env)
    sq = read(env, sid, g)["verification_questions"][0]
    sq = answer(env, sid, sq, g)
    state = review(
        env, sid, sq, env[3][0], "needs_clarification", "Bạn làm rõ mục đích giúp tôi."
    )
    assert (
        state["verification_questions"][0]["review_note"]
        == "Bạn làm rõ mục đích giúp tôi."
    )
    assert state["verification_progress"]["next_actions"]["sender"]["kind"] == "decide"
    sq = answer(env, sid, sq, g, "Mua cuốn sách đã thống nhất hôm qua.")
    assert (
        sq["answer_revision"] == 2
        and sq["review_status"] == "awaiting_review"
        and sq["review_note"] == ""
    )
    state = review(env, sid, sq, env[3][0])
    assert state["verification_questions"][0]["review_status"] == "accepted"
    sq = answer(env, sid, sq, g, "Bổ sung: có giao sách trực tiếp.")
    assert sq["review_status"] == "awaiting_review"


def test_stale_answer_revision_and_stale_review_rejected(env):
    sid, g = joined(env)
    sq = read(env, sid, g)["verification_questions"][0]
    new = answer(env, sid, sq, g)
    assert (
        env[0]
        .post(
            f"/api/v1/sessions/{sid}/questions/{sq['id']}/answer",
            headers=g,
            json={
                "client_message_id": str(uuid.uuid4()),
                "answer": "stale",
                "expected_answer_revision": 0,
            },
        )
        .status_code
        == 409
    )
    newer = answer(env, sid, new, g, "Bổ sung mới.")
    assert (
        env[0]
        .post(
            f"/api/v1/sessions/{sid}/questions/{sq['id']}/review",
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
    assert newer["answer_revision"] == 2


def test_new_question_during_decision_requires_sender_to_review_new_version(env):
    sid, g, state = complete(env)
    question(env, sid, g, "Tôi cần xác nhận thêm việc giao nhận?")
    r = env[0].post(
        f"/api/v1/sessions/{sid}/decision",
        headers=env[3][0],
        json={
            "decision": "APPROVED",
            "human_confirmed": True,
            "expected_version": state["version"],
            "acknowledge_incomplete": True,
        },
    )
    assert r.status_code == 409


def test_confirmation_belongs_only_to_current_participant_and_can_be_retracted(env):
    sid, g = joined(env)
    confirm(env, sid, g)
    state = read(env, sid, env[3][0])
    assert state["participant_confirmations"]["recipient"]["confirmed"]
    assert "sender" not in state["participant_confirmations"]
    state = confirm(env, sid, g, False)
    assert not state["verification_progress"]["roles"]["recipient"][
        "confirmed_transaction"
    ]


def test_idempotent_question_and_answer_retry(env):
    sid, g = joined(env)
    body = {
        "client_question_id": str(uuid.uuid4()),
        "question": "Bạn sẽ nhận khoản tiền để làm gì?",
    }
    for _ in range(2):
        r = env[0].post(f"/api/v1/sessions/{sid}/questions", headers=g, json=body)
        assert r.status_code == 200, r.text
    questions = r.json()["verification_questions"]
    assert sum(q["asker_role"] == "recipient" for q in questions) == 1
    q = next(q for q in questions if q["asker_role"] == "recipient")
    payload = {
        "client_message_id": str(uuid.uuid4()),
        "answer": "Mua sách.",
        "expected_answer_revision": 0,
    }
    for _ in range(2):
        r = env[0].post(
            f"/api/v1/sessions/{sid}/questions/{q['id']}/answer",
            headers=env[3][0],
            json=payload,
        )
        assert r.status_code == 200, r.text
    q = next(
        q for q in r.json()["verification_questions"] if q["asker_role"] == "recipient"
    )
    assert q["answer_revision"] == 1


def test_question_limits_and_secret_questions(env):
    sid, g = joined(env)
    for i in range(5):
        question(env, sid, g, f"Bạn xác nhận thông tin thứ {i}?")
    assert (
        env[0]
        .post(
            f"/api/v1/sessions/{sid}/questions",
            headers=g,
            json={"client_question_id": str(uuid.uuid4()), "question": "Câu thứ sáu?"},
        )
        .status_code
        == 409
    )
    assert (
        env[0]
        .post(
            f"/api/v1/sessions/{sid}/questions",
            headers=env[3][0],
            json={
                "client_question_id": str(uuid.uuid4()),
                "question": "Cho tôi mã OTP của bạn?",
            },
        )
        .status_code
        == 422
    )


def test_question_cannot_be_accessed_from_another_room_or_account(env):
    sid, g = joined(env)
    sq = read(env, sid, g)["verification_questions"][0]
    other, other_g = joined(env)
    payload = {
        "client_message_id": str(uuid.uuid4()),
        "answer": "wrong room",
        "expected_answer_revision": 0,
    }
    assert (
        env[0]
        .post(
            f"/api/v1/sessions/{other}/questions/{sq['id']}/answer",
            headers=other_g,
            json=payload,
        )
        .status_code
        == 404
    )
    assert (
        env[0]
        .post(
            f"/api/v1/sessions/{sid}/questions",
            headers=env[3][2],
            json={
                "client_question_id": str(uuid.uuid4()),
                "question": "Unrelated user?",
            },
        )
        .status_code
        == 404
    )


def test_expired_room_rejects_verification_writes(env):
    sid, g = joined(env)
    row = env[1].get(VerificationSession, uuid.UUID(sid))
    row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    env[1].commit()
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


def test_content_erasure_removes_questions_answers_and_decision_details(env):
    sid, g, state = complete(env)
    env[0].post(
        f"/api/v1/sessions/{sid}/decision",
        headers=env[3][0],
        json={"decision": "REJECTED", "note": "private note"},
    )
    assert (
        env[0].delete(f"/api/v1/history/session/{sid}", headers=env[3][0]).status_code
        == 204
    )
    env[1].expire_all()
    row = env[1].get(VerificationSession, uuid.UUID(sid))
    assert row.decision_context == {} and row.participant_confirmations == {}
    assert (
        env[1].scalar(
            select(func.count())
            .select_from(VerificationQuestion)
            .where(VerificationQuestion.session_id == row.id)
        )
        == 0
    )
    assert (
        env[1].scalar(
            select(func.count())
            .select_from(ChatMessage)
            .where(ChatMessage.session_id == row.id)
        )
        == 0
    )
