from __future__ import annotations
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException
from sqlalchemy import select, func
from app.models.verification import VerificationSession, Invitation, VerificationEvent
from app.models.user import User
from app.services.verification_ai import analyze_session
from app.core.config import settings

FINAL = {"APPROVED", "REJECTED", "CANCELLED", "EXPIRED"}


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def utc(value):
    return (
        value.replace(tzinfo=timezone.utc) if value and value.tzinfo is None else value
    )


def now(db):
    # PostgreSQL statement time, not transaction-start time, after acquiring locks.
    if db.bind.dialect.name == "postgresql":
        return db.scalar(select(func.clock_timestamp()))
    return datetime.now(timezone.utc)


def event(db, s, actor, role, action):
    from app.services import room_broker  # noqa: F401 - registers commit hooks

    db.info.setdefault("room_changes", set()).add(str(s.id))
    db.add(
        VerificationEvent(
            session_id=s.id,
            actor_id=actor.id if actor else None,
            actor_role=role,
            action=action,
            detail={"version": s.version},
        )
    )


def get_locked(db, sid):
    s = db.scalar(
        select(VerificationSession)
        .where(VerificationSession.id == sid, VerificationSession.deleted_at.is_(None))
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if not s:
        raise HTTPException(404, "Không tìm thấy phiên.")
    return s


def access(db, s, user, guest):
    if user and s.sender_id == user.id:
        return "sender"
    if user and s.recipient_id == user.id:
        return "recipient"
    if guest and s.recipient_id is None:
        inv = db.scalar(
            select(Invitation).where(
                Invitation.session_id == s.id,
                Invitation.guest_hash == digest(guest),
                Invitation.revoked_at.is_(None),
            )
        )
        if inv and inv.redeemed_at and utc(inv.expires_at) > now(db):
            return "recipient"
    raise HTTPException(404, "Không tìm thấy phiên hoặc bạn không có quyền truy cập.")


def fresh(db, s):
    if s.status not in FINAL and s.expires_at and now(db) >= utc(s.expires_at):
        s.status = "EXPIRED"
        s.version += 1
        s.analysis_running = False
        event(db, s, None, "system", "expired")
        db.commit()
    if s.status == "EXPIRED":
        raise HTTPException(409, "Phiên đã hết hạn. Hãy tạo phiên mới.")


def snapshot(db, s, role):
    # Expiry is also materialized on reads; final records remain readable to accounts.
    if s.status not in FINAL and s.expires_at and now(db) >= utc(s.expires_at):
        s.status = "EXPIRED"
        s.version += 1
        s.analysis_running = False
        event(db, s, None, "system", "expired")
        db.commit()
    rows = db.scalars(
        select(VerificationEvent)
        .where(
            VerificationEvent.session_id == s.id,
            VerificationEvent.action != "message_sent",
        )
        .order_by(VerificationEvent.created_at, VerificationEvent.id)
    ).all()
    from app.services.chat import recent

    messages = recent(db, s.id)
    from app.services import verification_flow as flow

    verification_questions = flow.questions(db, s.id)
    return {
        "verification_questions": verification_questions,
        "verification_progress": flow.summary(s, verification_questions),
        "participant_confirmations": s.participant_confirmations or {},
        "decision_context": s.decision_context or {},
        "transfer_decision": "will_transfer"
        if s.status == "APPROVED"
        else "will_not_transfer"
        if s.status == "REJECTED"
        else None,
        "messages": messages,
        "chat_sequence": s.chat_sequence,
        "has_more_messages": bool(messages and messages[0]["sequence"] > 1),
        "id": str(s.id),
        "role": role,
        "recipient_email": db.get(User, s.recipient_id).email
        if role == "sender" and s.recipient_id
        else None,
        "recipient_joined": bool(
            db.scalar(
                select(Invitation.id)
                .where(
                    Invitation.session_id == s.id,
                    Invitation.redeemed_at.is_not(None),
                    Invitation.revoked_at.is_(None),
                )
                .limit(1)
            )
        ),
        "duration_minutes": s.duration_minutes,
        "recipient_label": s.recipient_label,
        "amount_vnd": s.amount_vnd,
        "purpose": s.purpose,
        "status": s.status,
        "version": s.version,
        "expires_at": utc(s.expires_at).isoformat() if s.expires_at else None,
        "server_now": now(db).isoformat(),
        "created_at": utc(s.created_at).isoformat(),
        "questions": s.questions,
        "counter_questions": s.counter_questions,
        "responses": s.responses,
        "two_way": s.two_way,
        "analysis": s.analysis,
        "analysis_error": s.analysis_error,
        "analysis_running": s.analysis_running,
        "remember_related": s.remember_related,
        "identity_status": "linked_account" if s.recipient_id else "unverified_guest",
        "identity_note": "Tài khoản đã liên kết; cần đối chiếu qua kênh độc lập."
        if s.recipient_id
        else "Chưa xác minh danh tính người tham gia qua link.",
        "decided_at": utc(s.decided_at).isoformat() if s.decided_at else None,
        "decided_by": str(s.decided_by) if s.decided_by else None,
        "timeline": [
            {
                "action": e.action,
                "role": e.actor_role,
                "at": utc(e.created_at).isoformat(),
            }
            for e in rows
        ],
        "notice": "Người gửi tự quyết định có chuyển khoản hay không. Ứng dụng ghi nhận lựa chọn; tiền được chuyển tại ngân hàng/ví do người gửi sử dụng.",
    }


def create(db, p, user):
    recipient = None
    if p.recipient_email:
        recipient = db.scalar(
            select(User).where(
                User.email == p.recipient_email.strip().lower(),
                User.deleted_at.is_(None),
                User.is_active.is_(True),
            )
        )
        if not recipient:
            raise HTTPException(
                400,
                "Không liên kết được tài khoản người nhận. Kiểm tra email hoặc chọn mời khách.",
            )
        if recipient.id == user.id:
            raise HTTPException(400, "Người nhận phải khác người gửi.")
    s = VerificationSession(
        sender_id=user.id,
        recipient_id=recipient.id if recipient else None,
        **p.model_dump(exclude={"recipient_email"}),
    )
    db.add(s)
    db.flush()
    event(db, s, user, "sender", "created")
    db.commit()
    return snapshot(db, s, "sender")


def publish(db, sid, user):
    s = get_locked(db, sid)
    role = access(db, s, user, None)
    if role != "sender":
        raise HTTPException(403, "Chỉ người gửi được phát hành.")
    fresh(db, s)
    if s.status not in ("DRAFT", "OPEN"):
        raise HTTPException(409, "Không thể phát hành lại phiên này.")
    redeemed = db.scalar(
        select(Invitation).where(
            Invitation.session_id == s.id,
            Invitation.redeemed_at.is_not(None),
            Invitation.revoked_at.is_(None),
        )
    )
    if redeemed:
        raise HTTPException(409, "Người nhận đã tham gia; không cấp link mới.")
    stamp = now(db)
    if s.status == "DRAFT":
        from app.services.chat import add_openers

        add_openers(db, s)
        s.expires_at = stamp + timedelta(minutes=s.duration_minutes)
        s.status = "OPEN"
    for inv in db.scalars(
        select(Invitation).where(
            Invitation.session_id == s.id, Invitation.revoked_at.is_(None)
        )
    ):
        inv.revoked_at = stamp
    token = secrets.token_urlsafe(32)
    db.add(
        Invitation(
            session_id=s.id,
            token_hash=digest(token),
            expires_at=s.expires_at,
            intended_recipient_id=s.recipient_id,
        )
    )
    s.version += 1
    event(db, s, user, "sender", "published")
    db.commit()
    return {
        **snapshot(db, s, role),
        "invitation_url": settings.public_web_url.rstrip("/") + "/join#" + token,
    }


def redeem(db, token, user):
    # Find session first, then lock in the same order as all other operations.
    inv = db.scalar(select(Invitation).where(Invitation.token_hash == digest(token)))
    if not inv:
        raise HTTPException(404, "Link mời không hợp lệ.")
    s = get_locked(db, inv.session_id)
    inv = db.scalar(
        select(Invitation)
        .where(Invitation.id == inv.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    fresh(db, s)
    stamp = now(db)
    if (
        inv.revoked_at
        or inv.redeemed_at
        or utc(inv.expires_at) <= stamp
        or s.status != "OPEN"
    ):
        raise HTTPException(409, "Link đã dùng, đã hủy hoặc hết hạn.")
    if user and user.id == s.sender_id:
        raise HTTPException(403, "Người gửi không thể trả lời thay người nhận.")
    if inv.intended_recipient_id and (not user or user.id != inv.intended_recipient_id):
        raise HTTPException(403, "Đăng nhập đúng tài khoản được mời để tham gia.")
    guest = secrets.token_urlsafe(32) if not inv.intended_recipient_id else None
    inv.guest_hash = digest(guest) if guest else None
    inv.redeemed_at = stamp
    s.version += 1
    event(db, s, user, "recipient", "joined")
    db.commit()
    return {
        "session_id": str(s.id),
        "guest_credential": guest,
        "identity_status": "unverified_guest" if guest else "linked_account",
    }


def respond(db, sid, p, user, guest):
    s = get_locked(db, sid)
    role = access(db, s, user, guest)
    fresh(db, s)
    existing = s.responses.get(role)
    if existing:
        if existing == p.answers and (
            role == "sender" or s.counter_questions == p.counter_questions
        ):
            return snapshot(db, s, role)
        raise HTTPException(409, "Phản hồi đã gửi và đã khóa.")
    if s.status != "OPEN":
        raise HTTPException(409, "Phiên không nhận phản hồi ở trạng thái này.")
    expected = s.questions if role == "recipient" else s.counter_questions
    if role == "sender" and (not s.two_way or not s.responses.get("recipient")):
        raise HTTPException(409, "Chưa có câu hỏi hai chiều để trả lời.")
    if len(p.answers) != len(expected):
        raise HTTPException(422, "Cần trả lời đủ các câu hỏi.")
    if role == "recipient":
        if s.two_way and not p.counter_questions:
            raise HTTPException(
                422, "Phiên hai chiều cần ít nhất một câu hỏi cho người gửi."
            )
        if not s.two_way and p.counter_questions:
            raise HTTPException(422, "Phiên này không bật xác minh hai chiều.")
        s.counter_questions = p.counter_questions
    s.responses = {**s.responses, role: p.answers}
    if not s.two_way or set(s.responses) == {"recipient", "sender"}:
        s.status = "SUBMITTED"
    s.version += 1
    event(db, s, user, role, "responses_submitted")
    db.commit()
    return snapshot(db, s, role)


def analyze(db, sid, user):
    s = get_locked(db, sid)
    role = access(db, s, user, None)
    fresh(db, s)
    if role != "sender":
        raise HTTPException(403, "Chỉ người gửi yêu cầu phân tích.")
    if s.status == "REVIEW_READY":
        return snapshot(db, s, role)
    if s.status != "SUBMITTED":
        raise HTTPException(409, "Chưa có đủ phản hồi để phân tích.")
    if (
        s.analysis_running
        and s.analysis_started_at
        and now(db) - utc(s.analysis_started_at)
        < timedelta(seconds=settings.llm_timeout_seconds + 15)
    ):
        raise HTTPException(409, "Phân tích đang chạy. Vui lòng chờ.")
    s.analysis_running = True
    s.analysis_started_at = now(db)
    s.analysis_attempts += 1
    s.analysis_error = ""
    s.version += 1
    version = s.version
    event(db, s, user, role, "analysis_started")
    db.commit()
    from app.services.chat import recent

    s.chat_messages = recent(db, s.id, limit=100)
    from app.services.verification_flow import questions

    s.verification_questions = questions(db, s.id)
    try:
        result = analyze_session(s)
        result["chat_sequence"] = s.chat_sequence
    except Exception:
        s = get_locked(db, sid)
        fresh(db, s)
        if s.version == version and s.status == "SUBMITTED":
            s.analysis_running = False
            s.analysis_error = (
                "Phân tích thất bại. Có thể thử lại trước hạn hoặc từ chối/hủy phiên."
            )
            event(db, s, user, role, "analysis_failed")
            db.commit()
        raise HTTPException(
            503, "Phân tích thất bại; phiên chưa được duyệt. Vui lòng thử lại."
        )
    s = get_locked(db, sid)
    fresh(db, s)
    if s.status != "SUBMITTED" or s.version != version:
        raise HTTPException(409, "Phiên đã thay đổi; kết quả phân tích bị loại bỏ.")
    s.analysis = result
    s.analysis_running = False
    s.status = "REVIEW_READY"
    s.version += 1
    event(db, s, user, role, "analysis_completed")
    db.commit()
    return snapshot(db, s, role)


def decide(
    db,
    sid,
    decision,
    user,
    *,
    expected_version=None,
    acknowledge_incomplete=False,
    human_confirmed=False,
    note="",
):
    s = get_locked(db, sid)
    role = access(db, s, user, None)
    if role != "sender":
        raise HTTPException(403, "Chỉ người gửi được quyết định.")
    fresh(db, s)
    if s.status == decision:
        return snapshot(db, s, role)
    if s.status not in {"OPEN", "SUBMITTED", "REVIEW_READY"}:
        raise HTTPException(409, "Không thể quyết định ở trạng thái hiện tại.")
    if expected_version is not None and expected_version != s.version:
        raise HTTPException(
            409,
            "Phiên vừa có cập nhật. Hãy xem lại câu trả lời và xác nhận quyết định một lần nữa.",
        )
    from app.services import verification_flow as flow

    progress = flow.summary(s, flow.questions(db, s.id))
    if decision == "APPROVED":
        if not human_confirmed or expected_version is None:
            raise HTTPException(
                409, "Người gửi cần xem lại và tự xác nhận quyết định chuyển khoản."
            )
        if not progress["ready"] and not acknowledge_incomplete:
            raise HTTPException(
                409,
                "Còn mục chưa xác minh. Hãy xem lại hoặc xác nhận đã biết các mục chưa hoàn tất.",
            )
    s.decision_context = {
        "human_confirmed": bool(human_confirmed),
        "verification_version": s.version,
        "acknowledged_incomplete": bool(
            acknowledge_incomplete and not progress["ready"]
        ),
        "unresolved_issues": progress["issues"],
        "note": note.strip(),
        "ai_used": bool(s.analysis),
    }
    s.status = decision
    s.decided_at = now(db)
    s.decided_by = user.id
    s.analysis_running = False
    s.version += 1
    event(db, s, user, role, decision.lower())
    db.commit()
    return snapshot(db, s, role)


def cancel(db, sid, user):
    s = get_locked(db, sid)
    role = access(db, s, user, None)
    if role != "sender":
        raise HTTPException(403, "Chỉ người gửi được hủy phiên.")
    fresh(db, s)
    if s.status == "CANCELLED":
        return snapshot(db, s, role)
    if s.status in FINAL:
        raise HTTPException(409, "Phiên đã kết thúc.")
    s.status = "CANCELLED"
    s.version += 1
    s.analysis_running = False
    for inv in db.scalars(select(Invitation).where(Invitation.session_id == s.id)):
        inv.revoked_at = now(db)
    event(db, s, user, role, "cancelled")
    db.commit()
    return snapshot(db, s, role)


def edit_draft(db, sid, p, user):
    s = get_locked(db, sid)
    if access(db, s, user, None) != "sender":
        raise HTTPException(403, "Chỉ người gửi được sửa bản nháp.")
    if s.status != "DRAFT":
        raise HTTPException(409, "Thông tin đã phát hành được khóa; hãy tạo phiên mới.")
    recipient = None
    if p.recipient_email:
        recipient = db.scalar(
            select(User).where(
                User.email == p.recipient_email.strip().lower(),
                User.is_active.is_(True),
                User.deleted_at.is_(None),
            )
        )
        if not recipient or recipient.id == user.id:
            raise HTTPException(400, "Không liên kết được tài khoản người nhận.")
    for key, value in p.model_dump(exclude={"recipient_email"}).items():
        setattr(s, key, value)
    s.recipient_id = recipient.id if recipient else None
    s.version += 1
    event(db, s, user, "sender", "draft_updated")
    db.commit()
    return snapshot(db, s, "sender")
