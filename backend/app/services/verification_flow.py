"""Bilateral questions and human checks within a live verification room."""

import uuid
from datetime import timedelta
from fastapi import HTTPException
from sqlalchemy import select, func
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


def duplicate(db, s, role, mid, kind, content, qid=None):
    row = db.scalar(
        select(ChatMessage).where(
            ChatMessage.session_id == s.id,
            ChatMessage.sender_role == role,
            ChatMessage.client_message_id == mid,
        )
    )
    if row and (row.kind != kind or row.content != content or row.question_id != qid):
        raise HTTPException(409, "Mã thao tác đã được dùng cho nội dung khác.")
    return bool(row)


def record(db, s, role, user, mid, kind, content, qid=None, details=None):
    stamp = svc.now(db)
    count = db.scalar(
        select(func.count())
        .select_from(ChatMessage)
        .where(
            ChatMessage.session_id == s.id,
            ChatMessage.sender_role == role,
            ChatMessage.created_at >= stamp - timedelta(minutes=1),
        )
    )
    if count >= 60 or s.chat_sequence >= 2000:
        raise HTTPException(
            429, "Quá nhiều thao tác trong phiên. Vui lòng chờ một lát."
        )
    s.chat_sequence += 1
    db.add(
        ChatMessage(
            session_id=s.id,
            sequence=s.chat_sequence,
            sender_role=role,
            sender_id=user.id if user else None,
            client_message_id=mid,
            kind=kind,
            content=content,
            question_id=qid,
            details=details or {},
            created_at=stamp,
        )
    )
    has_peer = (
        role == "recipient"
        or bool(s.responses.get("recipient"))
        or bool(
            db.scalar(
                select(ChatMessage.id)
                .where(
                    ChatMessage.session_id == s.id,
                    ChatMessage.sender_role == "recipient",
                )
                .limit(1)
            )
        )
    )
    s.status = "SUBMITTED" if has_peer else "OPEN"
    s.analysis = {}
    s.analysis_error = ""
    s.analysis_running = False
    s.analysis_started_at = None
    s.version += 1
    svc.event(db, s, user, role, kind + "_sent")
    db.commit()
    return svc.snapshot(db, s, role)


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


def ask(db, sid, p, user, guest):
    s, role = context(db, sid, user, guest)
    old = db.scalar(
        select(VerificationQuestion).where(
            VerificationQuestion.session_id == sid,
            VerificationQuestion.asker_role == role,
            VerificationQuestion.client_question_id == p.client_question_id,
        )
    )
    if old:
        if old.question != p.question:
            raise HTTPException(409, "Mã câu hỏi đã được dùng cho nội dung khác.")
        return svc.snapshot(db, s, role)
    if (
        db.scalar(
            select(func.count())
            .select_from(VerificationQuestion)
            .where(
                VerificationQuestion.session_id == sid,
                VerificationQuestion.asker_role == role,
            )
        )
        >= 5
    ):
        raise HTTPException(409, "Mỗi bên đặt tối đa 5 câu hỏi trong phiên.")
    if duplicate(db, s, role, p.client_question_id, "question", p.question):
        raise HTTPException(409, "Mã thao tác đã được dùng.")
    q = VerificationQuestion(
        session_id=sid,
        asker_role=role,
        client_question_id=p.client_question_id,
        question=p.question,
    )
    db.add(q)
    db.flush()
    return record(db, s, role, user, p.client_question_id, "question", p.question, q.id)


def answer(db, sid, qid, p, user, guest):
    s, role = context(db, sid, user, guest)
    q = get_question(db, s, qid)
    if q.asker_role == role:
        raise HTTPException(403, "Chỉ bên được hỏi mới trả lời câu này.")
    if duplicate(db, s, role, p.client_message_id, "answer", p.answer, q.id):
        return svc.snapshot(db, s, role)
    if q.answer_revision != p.expected_answer_revision:
        raise HTTPException(
            409, "Câu trả lời đã thay đổi ở một cửa sổ khác. Vui lòng xem lại."
        )
    q.answer = p.answer
    q.answer_revision += 1
    q.answered_at = svc.now(db)
    q.review_status = "awaiting_review"
    q.review_note = ""
    q.reviewed_at = None
    return record(
        db,
        s,
        role,
        user,
        p.client_message_id,
        "answer",
        p.answer,
        q.id,
        {"answer_revision": q.answer_revision},
    )


def review(db, sid, qid, p, user, guest):
    s, role = context(db, sid, user, guest)
    q = get_question(db, s, qid)
    if q.asker_role != role:
        raise HTTPException(403, "Chỉ người đặt câu hỏi được đánh giá câu trả lời.")
    content = ("Khớp thông tin" if p.status == "accepted" else "Cần làm rõ") + (
        ": " + p.note.strip() if p.note.strip() else ""
    )
    if duplicate(db, s, role, p.client_message_id, "review", content, q.id):
        return svc.snapshot(db, s, role)
    if not q.answer or q.answer_revision != p.expected_answer_revision:
        raise HTTPException(
            409,
            "Câu trả lời đã thay đổi hoặc chưa có. Vui lòng xem lại trước khi đánh giá.",
        )
    q.review_status = p.status
    q.review_note = p.note.strip()
    q.reviewed_at = svc.now(db)
    return record(
        db,
        s,
        role,
        user,
        p.client_message_id,
        "review",
        content,
        q.id,
        {"status": p.status, "answer_revision": q.answer_revision},
    )


def confirm(db, sid, p, user, guest):
    s, role = context(db, sid, user, guest)
    content = (
        "Đã đối chiếu người nhận, số tiền và mục đích."
        if p.confirmed
        else "Cần kiểm tra lại thông tin chuyển khoản."
    )
    if duplicate(db, s, role, p.client_message_id, "confirmation", content):
        return svc.snapshot(db, s, role)
    s.participant_confirmations = {
        **(s.participant_confirmations or {}),
        role: {"confirmed": p.confirmed, "at": svc.now(db).isoformat()},
    }
    return record(
        db,
        s,
        role,
        user,
        p.client_message_id,
        "confirmation",
        content,
        details={"confirmed": p.confirmed},
    )
