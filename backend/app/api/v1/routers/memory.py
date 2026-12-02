"""Account scoped history, consent based related cases, and content erasure."""

import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import literal, select, or_, union_all
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.security import get_current_user
from app.models.verification import (
    VerificationSession,
    Invitation,
    ChatMessage,
    VerificationQuestion,
)
from app.models.analysis import ScanHistory, AiAnalysis, ImageAnalysis
from app.models.campaign import CampaignEntity, ScamCampaign
from app.services import verification as svc

router = APIRouter(tags=["memory"])


@router.get("/history")
def history(
    limit: int = 30,
    offset: int = 0,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    limit = max(1, min(limit, 100))
    offset = max(0, offset)
    combined = union_all(
        select(
            VerificationSession.id.label("id"),
            literal("session").label("kind"),
            VerificationSession.created_at.label("created_at"),
        ).where(
            VerificationSession.deleted_at.is_(None),
            or_(
                VerificationSession.sender_id == user.id,
                VerificationSession.recipient_id == user.id,
            ),
        ),
        select(
            ScanHistory.id.label("id"),
            literal("scan").label("kind"),
            ScanHistory.created_at.label("created_at"),
        ).where(ScanHistory.user_id == user.id, ScanHistory.deleted_at.is_(None)),
    ).subquery()
    page = db.execute(
        select(combined)
        .order_by(combined.c.created_at.desc(), combined.c.kind, combined.c.id)
        .offset(offset)
        .limit(limit + 1)
    ).all()
    items = []
    for record in page[:limit]:
        if record.kind == "session":
            row = svc.get_locked(db, record.id)
            role = "sender" if row.sender_id == user.id else "recipient"
            data = svc.snapshot(db, row, role)
            items.append(
                {
                    "id": str(row.id),
                    "kind": "session",
                    "title": row.recipient_label,
                    "preview": row.purpose,
                    "status": data["status"],
                    "created_at": data["created_at"],
                    "role": role,
                }
            )
        else:
            scan = db.get(ScanHistory, record.id)
            items.append(
                {
                    "id": str(scan.id),
                    "kind": "scan",
                    "title": scan.scan_type,
                    "preview": scan.input_preview,
                    "status": scan.risk_level,
                    "created_at": scan.created_at.isoformat(),
                }
            )
    return {
        "items": items,
        "limit": limit,
        "offset": offset,
        "has_more": len(page) > limit,
        "note": "Chỉ dữ liệu thuộc tài khoản. Xóa nội dung là xóa tại nguồn; bản backup được luân chuyển theo chính sách vận hành.",
    }


@router.get("/sessions/{sid}/related")
def related(
    sid: uuid.UUID, db: Session = Depends(get_db), user=Depends(get_current_user)
):
    s = svc.get_locked(db, sid)
    if s.sender_id != user.id:
        raise HTTPException(404, "Không tìm thấy phiên.")
    if not s.remember_related:
        return {"items": [], "note": "Bạn chưa bật lưu để liên kết tình huống."}
    rows = db.scalars(
        select(VerificationSession)
        .where(
            VerificationSession.sender_id == user.id,
            VerificationSession.remember_related.is_(True),
            VerificationSession.deleted_at.is_(None),
            VerificationSession.id != s.id,
        )
        .order_by(VerificationSession.created_at.desc())
        .limit(100)
    ).all()
    from app.services.normalize import fold

    tokens = set(fold(s.purpose).split())
    result = []
    for row in rows:
        words = set(fold(row.purpose).split())
        overlap = len(tokens & words) / max(1, len(tokens | words))
        if overlap >= 0.35:
            result.append(
                {
                    "id": str(row.id),
                    "purpose": row.purpose,
                    "created_at": row.created_at.isoformat(),
                    "reason": "Có nội dung mục đích tương tự trong các phiên bạn cho phép lưu; không suy ra cùng danh tính.",
                }
            )
    return {"items": result[:5]}


@router.delete("/history/{kind}/{sid}", status_code=204)
def erase(
    kind: str,
    sid: uuid.UUID,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    stamp = datetime.now(timezone.utc)
    if kind == "session":
        row = svc.get_locked(db, sid)
        if row.sender_id != user.id:
            raise HTTPException(404, "Không tìm thấy phiên.")
        if row.status not in svc.FINAL and row.status != "DRAFT":
            raise HTTPException(409, "Hủy phiên trước khi xóa nội dung.")
        for message in db.scalars(
            select(ChatMessage).where(ChatMessage.session_id == sid)
        ):
            db.delete(message)
        for question in db.scalars(
            select(VerificationQuestion).where(VerificationQuestion.session_id == sid)
        ):
            db.delete(question)
        row.participant_confirmations = {}
        row.decision_context = {}
        row.purpose = "[đã xóa]"
        row.recipient_label = "[đã xóa]"
        row.questions = []
        row.counter_questions = []
        row.responses = {}
        row.analysis = {}
        row.analysis_error = ""
        row.deleted_at = stamp
        row.remember_related = False
        row.version += 1
        for inv in db.scalars(select(Invitation).where(Invitation.session_id == sid)):
            db.delete(inv)
        svc.event(db, row, user, "sender", "content_erased")
    elif kind == "scan":
        row = db.scalar(
            select(ScanHistory)
            .where(
                ScanHistory.id == sid,
                ScanHistory.user_id == user.id,
                ScanHistory.deleted_at.is_(None),
            )
            .with_for_update()
        )
        if not row:
            raise HTTPException(404, "Không tìm thấy lượt quét.")
        row.input_preview = "[đã xóa]"
        row.input_sha256 = ""
        row.deleted_at = stamp
        for analysis in db.scalars(select(AiAnalysis).where(AiAnalysis.scan_id == sid)):
            analysis.normalized_input = ""
            analysis.rule_signals = []
            analysis.ml_result = {}
            analysis.intel_results = []
            analysis.score_breakdown = []
            analysis.llm_explanation = {}
            analysis.embedding = None
            analysis.deleted_at = stamp
            cid = analysis.campaign_id
            analysis.campaign_id = None
            if cid:
                campaign = db.get(ScamCampaign, cid)
                if campaign:
                    campaign.centroid = None
                    campaign.member_count = max(0, campaign.member_count - 1)
        for image in db.scalars(
            select(ImageAnalysis).where(ImageAnalysis.scan_id == sid)
        ):
            db.delete(image)
        for entity in db.scalars(
            select(CampaignEntity).where(CampaignEntity.linked_scan_id == sid)
        ):
            db.delete(entity)
    else:
        raise HTTPException(404, "Loại lịch sử không hợp lệ.")
    db.commit()
