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
    confirmations = s.participant_confirmations or {}
    issues = []
    roles = {}
    labels = {"sender": "Người gửi", "recipient": "Người nhận"}
    next_actions = {}
    for role in labels:
        own = [q for q in items if q["asker_role"] == role]
        incoming = [q for q in items if q["asker_role"] != role]
        unanswered = [
            q
            for q in incoming
            if not q["answer"] or q["review_status"] == "needs_clarification"
        ]
        review = [q for q in own if q["review_status"] == "awaiting_review"]
        confirmed = bool(confirmations.get(role, {}).get("confirmed"))
        roles[role] = {
            "asked": len(own),
            "to_answer": len(unanswered),
            "to_review": len(review),
            "accepted": sum(q["review_status"] == "accepted" for q in own),
            "confirmed_transaction": confirmed,
        }
        if not own:
            issues.append(
                {
                    "code": role + "_no_question",
                    "label": labels[role] + " chưa đặt câu hỏi cho bên kia.",
                }
            )
        if not confirmed:
            issues.append(
                {
                    "code": role + "_unconfirmed",
                    "label": labels[role] + " chưa đối chiếu số tiền và mục đích.",
                }
            )
        if unanswered:
            next_actions[role] = {
                "kind": "answer",
                "question_id": unanswered[0]["id"],
                "title": "Trả lời câu hỏi dành cho bạn",
                "detail": "Bên kia đang chờ bạn trả lời hoặc làm rõ thông tin.",
            }
        elif not own:
            next_actions[role] = {
                "kind": "ask",
                "title": "Đặt một câu hỏi cho bên kia",
                "detail": "Hỏi về mục đích, thỏa thuận hoặc cách liên hệ độc lập.",
            }
        elif review:
            next_actions[role] = {
                "kind": "review",
                "question_id": review[0]["id"],
                "title": "Xem câu trả lời mới",
                "detail": "Đánh dấu khớp thông tin hoặc yêu cầu làm rõ.",
            }
        elif not confirmed:
            next_actions[role] = {
                "kind": "confirm",
                "title": "Đối chiếu thông tin chuyển khoản",
                "detail": "Kiểm tra người nhận, số tiền và mục đích hiển thị trong phiên.",
            }
        else:
            next_actions[role] = {
                "kind": "wait",
                "title": "Chờ bên kia hoàn tất",
                "detail": "Bạn có thể tiếp tục trao đổi trong phòng.",
            }
    for q in items:
        if q["review_status"] != "accepted":
            state = (
                "chưa được trả lời"
                if not q["answer"]
                else "cần làm rõ"
                if q["review_status"] == "needs_clarification"
                else "chưa được người hỏi xem xét"
            )
            issues.append(
                {
                    "code": "question_" + q["id"],
                    "label": f"Câu hỏi “{q['question'][:80]}” {state}.",
                }
            )
    ready = not issues
    if ready:
        next_actions["sender"] = {
            "kind": "decide",
            "title": "Xem lại và quyết định chuyển khoản",
            "detail": "Hai bên đã hoàn tất các mục đối chiếu. Quyết định cuối cùng vẫn là của bạn.",
        }
        next_actions["recipient"] = {
            "kind": "wait",
            "title": "Chờ người gửi quyết định",
            "detail": "Hai bên đã hoàn tất các mục đối chiếu. Người gửi sẽ chọn chuyển hay không.",
        }
    elif next_actions["sender"]["kind"] == "wait":
        next_actions["sender"]["detail"] = (
            "Bạn vẫn có thể quyết định sau khi tự xác minh qua kênh khác."
        )
    return {
        "roles": roles,
        "ready": ready,
        "issues": issues,
        "next_actions": next_actions,
        "total_questions": len(items),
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
