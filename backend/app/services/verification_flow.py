"""Bilateral questions and human checks within a live verification room."""

import uuid
from fastapi import HTTPException
from sqlalchemy import select
from app.models.verification import VerificationQuestion, ChatMessage
from app.services import verification as svc


def serialize(q):
    return {
        "id": str(q.id),
        "asker_role": q.asker_role,
        "question": q.question,
        "answer": q.answer,
        "answer_revision": q.answer_revision,
        "answered_at": svc.utc(q.answered_at).isoformat() if q.answered_at else None,
        "review_status": q.review_status,
        "review_note": q.review_note,
        "reviewed_at": svc.utc(q.reviewed_at).isoformat() if q.reviewed_at else None,
        "created_at": svc.utc(q.created_at).isoformat(),
    }


def questions(db, sid):
    return [
        serialize(q)
        for q in db.scalars(
            select(VerificationQuestion)
            .where(VerificationQuestion.session_id == sid)
            .order_by(VerificationQuestion.created_at, VerificationQuestion.id)
        )
    ]


def summary(s, items):
    """Progress describes replies, never permission to make a transfer decision."""
    confirmations = s.participant_confirmations or {}
    sender_questions = [q for q in items if q["asker_role"] == "sender"]
    sender_replies = [q for q in sender_questions if q["answer"]]
    issues = [
        {
            "code": "question_" + q["id"],
            "label": f"Câu hỏi “{q['question'][:80]}” chưa được trả lời.",
        }
        for q in sender_questions
        if not q["answer"]
    ]
    roles, next_actions = {}, {}
    for role in ("sender", "recipient"):
        own = [q for q in items if q["asker_role"] == role]
        incoming = [q for q in items if q["asker_role"] != role]
        unanswered = [q for q in incoming if not q["answer"]]
        roles[role] = {
            "asked": len(own),
            "to_answer": len(unanswered),
            "answers_received": sum(bool(q["answer"]) for q in own),
            # Retained for older clients; these are no longer required steps.
            "to_review": 0,
            "accepted": sum(q["review_status"] == "accepted" for q in own),
            "confirmed_transaction": bool(confirmations.get(role, {}).get("confirmed")),
        }
        if unanswered:
            next_actions[role] = {
                "kind": "answer",
                "question_id": unanswered[0]["id"],
                "title": "Trả lời câu hỏi của bên kia",
                "detail": "Nhập câu trả lời rồi bấm Gửi phản hồi. Bên kia sẽ nhận được ngay.",
            }
        elif role == "sender" and sender_replies:
            next_actions[role] = {
                "kind": "decide",
                "title": "Đã nhận được phản hồi",
                "detail": "Đọc câu trả lời bên dưới. Nếu thấy ổn, bạn chọn chuyển khoản; quyết định là của bạn.",
            }
        elif role == "sender" and not own:
            next_actions[role] = {
                "kind": "ask",
                "title": "Gửi câu hỏi cho người nhận",
                "detail": "Hỏi điều bạn muốn biết trước khi quyết định chuyển khoản.",
            }
        else:
            waiting_for_question = role == "recipient" and not incoming
            next_actions[role] = {
                "kind": "wait",
                "title": "Chờ câu hỏi từ người gửi"
                if waiting_for_question
                else "Chờ phản hồi"
                if role == "sender"
                else "Đã gửi phản hồi",
                "detail": "Câu trả lời sẽ hiện ngay tại đây."
                if role == "sender"
                else "Khi người gửi đặt câu hỏi, bạn có thể trả lời ngay tại đây."
                if waiting_for_question
                else "Người gửi sẽ đọc và tự quyết định chuyển hay không. Bạn có thể bổ sung nếu cần.",
            }
    return {
        "roles": roles,
        "ready": bool(sender_questions)
        and len(sender_replies) == len(sender_questions),
        "issues": issues,
        "next_actions": next_actions,
        "total_questions": len(items),
        "answered_questions": sum(bool(q["answer"]) for q in items),
        "sender_answers_received": len(sender_replies),
        "accepted_questions": sum(q["review_status"] == "accepted" for q in items),
    }


def context(db, sid, user, guest):
    s = svc.get_locked(db, sid)
    role = svc.access(db, s, user, guest)
    svc.fresh(db, s)
    if s.status == "DRAFT" or s.status in svc.FINAL:
        raise HTTPException(409, "Phiên chưa mở hoặc đã kết thúc.")
    return s, role


def get_question(db, s, qid):
    q = db.scalar(
        select(VerificationQuestion).where(
            VerificationQuestion.id == qid, VerificationQuestion.session_id == s.id
        )
    )
    if not q:
        raise HTTPException(404, "Không tìm thấy câu hỏi trong phiên này.")
    return q


def add_openers(db, s):
    for i, text in enumerate(s.questions):
        mid = uuid.uuid5(uuid.NAMESPACE_URL, f"{s.id}:opener:{i}")
        q = VerificationQuestion(
            id=uuid.uuid5(uuid.NAMESPACE_URL, f"{s.id}:question:opener:{i}"),
            session_id=s.id,
            asker_role="sender",
            client_question_id=mid,
            question=text,
        )
        db.add(q)
        db.flush()
        s.chat_sequence += 1
        db.add(
            ChatMessage(
                session_id=s.id,
                sequence=s.chat_sequence,
                sender_role="sender",
                sender_id=s.sender_id,
                client_message_id=mid,
                content=text,
                kind="question",
                question_id=q.id,
            )
        )


def response_submitted(db, s):
    return (
        bool(s.responses.get("recipient"))
        or bool(
            db.scalar(
                select(ChatMessage.id)
                .where(
                    ChatMessage.session_id == s.id,
                    ChatMessage.sender_role == "recipient",
                    ChatMessage.kind.in_(["answer", "text"]),
                )
                .limit(1)
            )
        )
        or bool(
            db.scalar(
                select(VerificationQuestion.id)
                .where(
                    VerificationQuestion.session_id == s.id,
                    VerificationQuestion.asker_role == "sender",
                    VerificationQuestion.answer.is_not(None),
                )
                .limit(1)
            )
        )
    )


def exchange(db, s, role, items):
    submitted = response_submitted(db, s)
    by_id = {q["id"]: q for q in items}
    old_answers = s.responses.get("recipient", [])
    answers = []
    for i, text in enumerate(s.questions):
        qid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"{s.id}:question:opener:{i}"))
        answers.append(
            old_answers[i] if i < len(old_answers) else by_id.get(qid, {}).get("answer")
        )
    return {
        "questions": s.questions,
        "answers": answers,
        "submitted": submitted,
        "can_respond": role == "recipient"
        and s.status == "OPEN"
        and not submitted
        and bool(s.questions),
    }


def submit_response(db, sid, p, user, guest):
    s = svc.get_locked(db, sid)
    role = svc.access(db, s, user, guest)
    svc.fresh(db, s)
    if role != "recipient":
        raise HTTPException(403, "Chỉ người nhận được gửi câu trả lời.")
    if p.counter_questions:
        raise HTTPException(422, "Phiên xác thực không có câu hỏi bổ sung.")
    if s.responses.get("recipient") == p.answers:
        return svc.snapshot(db, s, role)
    if response_submitted(db, s):
        raise HTTPException(409, "Câu trả lời đã gửi một lần và được khóa.")
    if s.status != "OPEN":
        raise HTTPException(409, "Phiên không nhận câu trả lời ở trạng thái này.")
    if not s.questions or len(p.answers) != len(s.questions):
        raise HTTPException(422, "Cần trả lời đủ các câu hỏi trước khi gửi một lần.")
    stamp = svc.now(db)
    for i, text in enumerate(p.answers):
        qid = uuid.uuid5(uuid.NAMESPACE_URL, f"{s.id}:question:opener:{i}")
        q = db.get(VerificationQuestion, qid)
        if q:
            q.answer = text
            q.answer_revision = 1
            q.answered_at = stamp
            q.review_status = "awaiting_review"
            q.review_note = ""
        s.chat_sequence += 1
        db.add(
            ChatMessage(
                session_id=s.id,
                sequence=s.chat_sequence,
                sender_role="recipient",
                sender_id=user.id if user else None,
                client_message_id=uuid.uuid5(
                    uuid.NAMESPACE_URL, f"{s.id}:response:{i}"
                ),
                content=text,
                kind="answer",
                question_id=q.id if q else None,
                details={"answer_revision": 1},
                created_at=stamp,
            )
        )
    s.responses = {**s.responses, "recipient": p.answers}
    s.status = "SUBMITTED"
    s.analysis = {}
    s.analysis_error = ""
    s.analysis_running = False
    s.version += 1
    svc.event(db, s, user, role, "responses_submitted")
    db.commit()
    return svc.snapshot(db, s, role)


def ask(db, sid, p, user, guest):
    context(db, sid, user, guest)
    raise HTTPException(
        409, "Câu hỏi đã được chốt trước khi gửi. Không hỏi thêm trong phiên."
    )


def answer(db, sid, qid, p, user, guest):
    s, role = context(db, sid, user, guest)
    q = get_question(db, s, qid)
    if q.asker_role == role:
        raise HTTPException(403, "Không trả lời thay bên nhận yêu cầu.")
    raise HTTPException(409, "Hãy gửi toàn bộ câu trả lời một lần tại /responses.")


def review(db, sid, qid, p, user, guest):
    s, role = context(db, sid, user, guest)
    get_question(db, s, qid)
    raise HTTPException(
        409, "Người gửi đọc phản hồi và tự quyết định; không có bước đánh giá riêng."
    )


def confirm(db, sid, p, user, guest):
    context(db, sid, user, guest)
    raise HTTPException(409, "Phiên chỉ gồm một yêu cầu và một phản hồi xác thực.")
