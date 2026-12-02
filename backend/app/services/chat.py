"""Room messages are ordered and deduplicated while holding the session lock."""

from fastapi import HTTPException
from sqlalchemy import select
from app.models.verification import ChatMessage
from app.services import verification as svc


def serialize(row):
    return {
        "id": str(row.id),
        "sequence": row.sequence,
        "client_message_id": str(row.client_message_id),
        "sender_role": row.sender_role,
        "content": row.content,
        "kind": row.kind,
        "question_id": str(row.question_id) if row.question_id else None,
        "details": row.details,
        "created_at": svc.utc(row.created_at).isoformat(),
    }


def recent(db, sid, limit=100, before=None):
    q = select(ChatMessage).where(ChatMessage.session_id == sid)
    if before is not None:
        q = q.where(ChatMessage.sequence < before)
    rows = db.scalars(q.order_by(ChatMessage.sequence.desc()).limit(limit)).all()
    return [serialize(row) for row in reversed(rows)]


def add_openers(db, s):
    from app.services.verification_flow import add_openers as add_questions

    add_questions(db, s)


def send(db, sid, p, user, guest):
    s = svc.get_locked(db, sid)
    svc.access(db, s, user, guest)
    svc.fresh(db, s)
    raise HTTPException(
        409, "Đây là yêu cầu xác thực một lượt. Không gửi tin nhắn tự do trong phiên."
    )
