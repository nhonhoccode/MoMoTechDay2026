from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.integrations.feeds import lookup_local
from app.models.intelligence import PhoneIntelligence, PhoneReport, UrlIntelligence
from app.services import phone_service
from app.services.normalize import normalize_url
from app.services.url_scanner import domain_heuristics

router = APIRouter(prefix="/intelligence", tags=["intelligence"])


@router.get("/url", summary="Tra cứu URL trong dữ liệu đã đồng bộ (không gọi ra ngoài)")
def url_intel(url: str = Query(..., min_length=4), db: Session = Depends(get_db)):
    info = normalize_url(url)
    if not info:
        raise HTTPException(status_code=400, detail="URL không hợp lệ.")
    results = lookup_local(db, info)
    results.append(domain_heuristics(info, None))
    return {
        "url": info["normalized"],
        "host": info["host"],
        "registered_domain": info["registered_domain"],
        "results": [r.dict() for r in results],
        "note": "Không có bản ghi KHÔNG đồng nghĩa với an toàn.",
    }


@router.get("/url/feed", summary="Mẫu dữ liệu URL đang được lưu trong hệ thống")
def url_feed(
    limit: int = 25,
    offset: int = 0,
    source: str | None = None,
    verdict: str | None = None,
    db: Session = Depends(get_db),
):
    limit = max(1, min(limit, 100))
    q = db.query(UrlIntelligence).filter(UrlIntelligence.deleted_at.is_(None))
    if source:
        q = q.filter(UrlIntelligence.source_slug == source)
    if verdict:
        q = q.filter(UrlIntelligence.verdict == verdict)
    total = q.count()
    rows = q.order_by(UrlIntelligence.last_seen.desc().nullslast()).offset(offset).limit(limit).all()
    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "items": [
            {
                "id": str(r.id),
                "url": r.url,
                "host": r.host,
                "registered_domain": r.registered_domain,
                "source": r.source_slug,
                "verdict": r.verdict,
                "threat_type": r.threat_type,
                "confidence": r.confidence,
                "last_seen": r.last_seen.isoformat() if r.last_seen else None,
                "is_demo": r.is_demo,
            }
            for r in rows
        ],
    }


@router.get("/phone", summary="Tra cứu số điện thoại trong dữ liệu cộng đồng")
def phone_intel(phone: str = Query(..., min_length=6), db: Session = Depends(get_db)):
    info, row = phone_service.get_or_create_phone(db, phone)
    if not info or not row:
        raise HTTPException(status_code=400, detail="Số điện thoại không hợp lệ.")
    summary = phone_service.summarize(db, row)
    summary["masked_number"] = row.masked_number
    return summary


@router.get("/phone/top", summary="Các số bị báo cáo nhiều nhất (đã ẩn danh)")
def phone_top(limit: int = 20, db: Session = Depends(get_db)):
    limit = max(1, min(limit, 100))
    rows = (
        db.query(PhoneIntelligence)
        .filter(PhoneIntelligence.deleted_at.is_(None), PhoneIntelligence.report_count > 0)
        .order_by(PhoneIntelligence.report_count.desc())
        .limit(limit)
        .all()
    )
    return {
        "items": [
            {
                "masked_number": r.masked_number,
                "status": r.status,
                "status_vi": phone_service.STATUS_VI.get(r.status, r.status),
                "report_count": r.report_count,
                "verified_report_count": r.verified_report_count,
                "distinct_reporters": r.distinct_reporters,
                "community_confidence": r.community_confidence,
                "last_reported_at": r.last_reported_at.isoformat() if r.last_reported_at else None,
                "is_demo": r.is_demo,
            }
            for r in rows
        ],
        "caveat": phone_service.SPOOFING_CAVEAT,
    }
