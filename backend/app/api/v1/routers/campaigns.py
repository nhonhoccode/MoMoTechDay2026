from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import select

from app.db.session import get_db
from app.models.analysis import AiAnalysis, ScanHistory
from app.models.campaign import CampaignEntity, ScamCampaign

router = APIRouter(prefix="/campaigns", tags=["campaigns"])

CAVEAT = (
    "Chiến dịch được suy ra từ mức độ tương đồng nội dung và thực thể dùng chung. "
    "Đây là giả thuyết phục vụ điều tra, KHÔNG phải kết luận về danh tính hay trách nhiệm pháp lý."
)


@router.get("", summary="Danh sách chiến dịch lừa đảo được phát hiện")
def list_campaigns(limit: int = 20, offset: int = 0, db: Session = Depends(get_db)):
    limit = max(1, min(limit, 100))
    q = db.query(ScamCampaign).filter(
        ScamCampaign.deleted_at.is_(None), ScamCampaign.is_demo.is_(True)
    )
    total = q.count()
    rows = (
        q.order_by(
            ScamCampaign.member_count.desc(), ScamCampaign.last_seen.desc().nullslast()
        )
        .offset(offset)
        .limit(limit)
        .all()
    )
    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "items": [
            {
                "id": str(c.id),
                "code": c.code,
                "name": c.name,
                "scam_category": c.scam_category,
                "summary": c.summary,
                "member_count": c.member_count,
                "confidence_level": c.confidence_level,
                "first_seen": c.first_seen.isoformat() if c.first_seen else None,
                "last_seen": c.last_seen.isoformat() if c.last_seen else None,
                "is_demo": c.is_demo,
            }
            for c in rows
        ],
        "caveat": CAVEAT,
    }


@router.get("/{campaign_id}", summary="Chi tiết chiến dịch kèm bằng chứng liên kết")
def campaign_detail(campaign_id: str, db: Session = Depends(get_db)):
    c = (
        db.query(ScamCampaign)
        .filter(ScamCampaign.id == campaign_id, ScamCampaign.is_demo.is_(True))
        .first()
    )
    if not c:
        raise HTTPException(status_code=404, detail="Không tìm thấy chiến dịch.")
    entities = (
        db.query(CampaignEntity)
        .filter(
            CampaignEntity.campaign_id == c.id,
            CampaignEntity.deleted_at.is_(None),
            CampaignEntity.is_demo.is_(True),
        )
        .order_by(CampaignEntity.created_at.asc())
        .all()
    )
    members = (
        db.query(AiAnalysis)
        .filter(
            AiAnalysis.campaign_id == c.id,
            AiAnalysis.deleted_at.is_(None),
            AiAnalysis.scan_id.in_(
                select(ScanHistory.id).where(ScanHistory.is_demo.is_(True))
            ),
        )
        .order_by(AiAnalysis.created_at.desc())
        .limit(50)
        .all()
    )
    return {
        "id": str(c.id),
        "code": c.code,
        "name": c.name,
        "scam_category": c.scam_category,
        "summary": c.summary,
        "member_count": c.member_count,
        "confidence_level": c.confidence_level,
        "evidence": c.evidence,
        "first_seen": c.first_seen.isoformat() if c.first_seen else None,
        "last_seen": c.last_seen.isoformat() if c.last_seen else None,
        "entities": [
            {
                "type": e.entity_type,
                "display": e.display_value,
                "evidence": e.evidence,
                "linked_scan_id": str(e.linked_scan_id) if e.linked_scan_id else None,
                "created_at": e.created_at.isoformat(),
            }
            for e in entities
        ],
        "related_reports": [
            {
                "analysis_id": str(m.id),
                "scan_id": str(m.scan_id),
                "preview": (m.normalized_input or "")[:160],
                "risk_score": m.risk_score,
                "risk_level": m.risk_level,
                "created_at": m.created_at.isoformat(),
            }
            for m in members
        ],
        "caveat": CAVEAT,
    }
