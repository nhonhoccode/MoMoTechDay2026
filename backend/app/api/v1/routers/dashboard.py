from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.integrations.feeds import feed_stats
from app.models.analysis import ScanHistory
from app.models.campaign import ScamCampaign
from app.models.community import UserReport
from app.models.intelligence import PhoneIntelligence, UrlIntelligence
from app.services.ml_classifier import LABEL_VI, classifier

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/stats", summary="Số liệu tổng quan cho Dashboard")
def stats(days: int = 14, db: Session = Depends(get_db)):
    days = max(1, min(days, 90))
    since = datetime.now(timezone.utc) - timedelta(days=days)

    total_scans = db.query(func.count(ScanHistory.id)).filter(ScanHistory.deleted_at.is_(None)).scalar() or 0
    threats = (
        db.query(func.count(ScanHistory.id))
        .filter(ScanHistory.deleted_at.is_(None), ScanHistory.risk_level.in_(["high", "critical"]))
        .scalar()
        or 0
    )
    suspicious_urls = (
        db.query(func.count(func.distinct(UrlIntelligence.url_sha256)))
        .filter(UrlIntelligence.deleted_at.is_(None), UrlIntelligence.verdict.in_(["phishing", "malware"]))
        .scalar()
        or 0
    )
    reported_phones = (
        db.query(func.count(PhoneIntelligence.id))
        .filter(PhoneIntelligence.deleted_at.is_(None), PhoneIntelligence.report_count > 0)
        .scalar()
        or 0
    )
    campaigns = db.query(func.count(ScamCampaign.id)).filter(ScamCampaign.deleted_at.is_(None)).scalar() or 0
    pending_reports = (
        db.query(func.count(UserReport.id))
        .filter(UserReport.deleted_at.is_(None), UserReport.status == "new_report")
        .scalar()
        or 0
    )

    trend_rows = (
        db.query(
            func.date_trunc("day", ScanHistory.created_at).label("day"),
            func.count(ScanHistory.id).label("scans"),
        )
        .filter(ScanHistory.created_at >= since, ScanHistory.deleted_at.is_(None))
        .group_by("day")
        .order_by("day")
        .all()
    )
    high_rows = dict(
        db.query(func.date_trunc("day", ScanHistory.created_at), func.count(ScanHistory.id))
        .filter(
            ScanHistory.created_at >= since,
            ScanHistory.deleted_at.is_(None),
            ScanHistory.risk_level.in_(["high", "critical"]),
        )
        .group_by(func.date_trunc("day", ScanHistory.created_at))
        .all()
    )
    trends = [
        {
            "date": day.date().isoformat(),
            "scans": int(scans),
            "high_risk": int(high_rows.get(day, 0)),
        }
        for day, scans in trend_rows
    ]

    by_category = [
        {"category": c, "category_vi": LABEL_VI.get(c, c), "count": int(n)}
        for c, n in db.query(ScanHistory.category, func.count(ScanHistory.id))
        .filter(ScanHistory.deleted_at.is_(None), ScanHistory.created_at >= since)
        .group_by(ScanHistory.category)
        .order_by(func.count(ScanHistory.id).desc())
        .limit(8)
        .all()
    ]
    by_level = [
        {"level": l, "count": int(n)}
        for l, n in db.query(ScanHistory.risk_level, func.count(ScanHistory.id))
        .filter(ScanHistory.deleted_at.is_(None))
        .group_by(ScanHistory.risk_level)
        .all()
    ]
    recent = (
        db.query(ScanHistory)
        .filter(ScanHistory.deleted_at.is_(None))
        .order_by(ScanHistory.created_at.desc())
        .limit(10)
        .all()
    )
    avg_ms = (
        db.query(func.avg(ScanHistory.duration_ms))
        .filter(ScanHistory.deleted_at.is_(None), ScanHistory.created_at >= since)
        .scalar()
    )

    return {
        "totals": {
            "total_scans": total_scans,
            "threats_detected": threats,
            "known_malicious_urls_indexed": suspicious_urls,
            "reported_phone_numbers": reported_phones,
            "campaigns": campaigns,
            "pending_moderation": pending_reports,
            "avg_scan_ms": int(avg_ms or 0),
        },
        "trends": trends,
        "by_category": by_category,
        "by_risk_level": by_level,
        "recent_activity": [
            {
                "scan_id": str(r.id) if r.is_demo else None,
                "scan_type": r.scan_type,
                "preview": r.input_preview if r.is_demo else "Nội dung riêng tư",
                "risk_score": r.risk_score,
                "risk_level": r.risk_level,
                "category": r.category,
                "created_at": r.created_at.isoformat(),
            }
            for r in recent
        ],
        "sources": feed_stats(db),
        "model": {
            "status": classifier.metrics.get("status"),
            "macro_f1": classifier.metrics.get("macro_f1"),
            "binary": classifier.metrics.get("binary_scam_detection"),
            "sample_count": classifier.metrics.get("sample_count"),
        },
        "window_days": days,
    }
