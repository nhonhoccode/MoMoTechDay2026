"""Room messages are ordered and deduplicated while holding the session lock."""

import uuid
from datetime import timedelta
from fastapi import HTTPException
from sqlalchemy import select, func
from app.models.verification import ChatMessage
from app.services import verification as svc


def serialize(row):
    return {
        "id": str(row.id),
        "sequence": row.sequence,
        "client_message_id": str(row.client_message_id),
        "sender_role": row.sender_role,
        "content": row.content,
        "created_at": svc.utc(row.created_at).isoformat(),
    }


def recent(db, sid, limit=100, before=None):
    q = select(ChatMessage).where(ChatMessage.session_id == sid)
    if before is not None:
        q = q.where(ChatMessage.sequence < before)
    rows = db.scalars(q.order_by(ChatMessage.sequence.desc()).limit(limit)).all()
    return [serialize(row) for row in reversed(rows)]


def add_openers(db, s):
    for i, question in enumerate(s.questions):
        s.chat_sequence += 1
        db.add(
            ChatMessage(
                session_id=s.id,
                sequence=s.chat_sequence,
                sender_role="sender",
                sender_id=s.sender_id,
                client_message_id=uuid.uuid5(uuid.NAMESPACE_URL, f"{s.id}:opener:{i}"),
                content=question,
            )
        )


def send(db, sid, p, user, guest):
    s = svc.get_locked(db, sid)
    role = svc.access(db, s, user, guest)
    duplicate = db.scalar(
        select(ChatMessage).where(
            ChatMessage.session_id == s.id,
            ChatMessage.sender_role == role,
            ChatMessage.client_message_id == p.client_message_id,
        )
    )
    if duplicate:
        if duplicate.content != p.content:
            raise HTTPException(409, "Mã tin nhắn đã được dùng cho nội dung khác.")
        return serialize(duplicate)
    svc.fresh(db, s)
    if s.status == "DRAFT" or s.status in svc.FINAL:
        raise HTTPException(409, "Phòng chat đã đóng hoặc chưa được mở.")
    if s.chat_sequence >= 2000:
        raise HTTPException(409, "Phiên đạt giới hạn 2000 tin nhắn. Hãy tạo phiên mới.")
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
    if count >= 60:
        raise HTTPException(429, "Anh/chị gửi quá nhanh. Vui lòng chờ một lát.")
    s.chat_sequence += 1
    row = ChatMessage(
        session_id=s.id,
        sequence=s.chat_sequence,
        sender_role=role,
        sender_id=user.id if user else None,
        client_message_id=p.client_message_id,
        content=p.content,
        created_at=stamp,
    )
    db.add(row)
    has_recipient = (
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
    s.status = "SUBMITTED" if has_recipient else "OPEN"
    s.analysis = {}
    s.analysis_error = ""
    s.analysis_running = False
    s.analysis_started_at = None
    s.version += 1
    svc.event(db, s, user, role, "message_sent")
    db.commit()
    db.refresh(row)
    return serialize(row)
