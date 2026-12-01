"""Community phone intelligence.

Privacy posture:
  * The raw number is never persisted — only an HMAC index and a masked form.
  * A report is an allegation, not proof: every response carries the caller-ID
    spoofing caveat and the moderation status of each report.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.security import content_sha256, phone_hmac
from app.models.intelligence import PhoneIntelligence, PhoneReport
from app.services.normalize import normalize_phone

SPOOFING_CAVEAT = (
    "Số điện thoại hiển thị có thể bị giả mạo (caller ID spoofing). Việc một số bị báo cáo "
    "KHÔNG đồng nghĩa chủ thuê bao là kẻ lừa đảo — họ có thể chính là nạn nhân bị mạo danh."
)

STATUS_ORDER = ["unreported", "new_report", "under_review", "unverified", "suspicious", "verified_threat", "rejected"]

STATUS_VI = {
    "unreported": "Chưa có báo cáo",
    "new_report": "Báo cáo mới",
    "under_review": "Đang xem xét",
    "suspicious": "Đáng ngờ",
    "verified_threat": "Đã xác minh là mối đe dọa",
    "unverified": "Chưa kiểm chứng",
    "rejected": "Đã bị từ chối",
}


def get_or_create_phone(db: Session, raw: str) -> tuple[Optional[dict], Optional[PhoneIntelligence]]:
    info = normalize_phone(raw)
    if not info:
        return None, None
    h = phone_hmac(info["e164"])
    row = db.query(PhoneIntelligence).filter(PhoneIntelligence.phone_hmac == h).first()
    if row is None:
        row = PhoneIntelligence(
            phone_hmac=h,
            masked_number=info["masked"],
            country_code=info["country_code"],
            carrier_hint=info["carrier_hint"],
            line_type=info["line_type"],
            status="unreported",
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    return info, row


def recompute(db: Session, phone: PhoneIntelligence) -> PhoneIntelligence:
    reports = (
        db.query(PhoneReport)
        .filter(PhoneReport.phone_id == phone.id, PhoneReport.deleted_at.is_(None))
        .all()
    )
    counted = [r for r in reports if r.status not in ("rejected",) and r.is_duplicate_of is None]
    verified = [r for r in counted if r.status == "verified_threat"]
    reporters = {r.reporter_fingerprint or str(r.reporter_id) for r in counted}
    phone.report_count = len(counted)
    phone.verified_report_count = len(verified)
    phone.distinct_reporters = len([x for x in reporters if x])

    if verified:
        phone.status = "verified_threat"
    elif any(r.status == "suspicious" for r in counted):
        phone.status = "suspicious"
    elif any(r.status == "under_review" for r in counted):
        phone.status = "under_review"
    elif counted:
        phone.status = "new_report"
    else:
        phone.status = "unreported"

    # Confidence grows with independent reporters and moderation, never from
    # one person spamming the same number.
    confidence = 0
    confidence += min(40, phone.distinct_reporters * 12)
    confidence += min(30, phone.report_count * 5)
    confidence += min(30, phone.verified_report_count * 15)
    phone.community_confidence = min(100, confidence)

    dates = [r.created_at for r in counted if r.created_at]
    phone.first_reported_at = min(dates) if dates else None
    phone.last_reported_at = max(dates) if dates else None
    db.commit()
    db.refresh(phone)
    return phone


def add_report(
    db: Session,
    phone: PhoneIntelligence,
    *,
    scam_category: str,
    description: str,
    reporter_id=None,
    reporter_fingerprint: str = "",
    is_demo: bool = False,
) -> tuple[PhoneReport, bool]:
    desc_hash = content_sha256(description or "")
    duplicate = None
    if description:
        duplicate = (
            db.query(PhoneReport)
            .filter(
                PhoneReport.phone_id == phone.id,
                PhoneReport.description_sha256 == desc_hash,
                PhoneReport.deleted_at.is_(None),
            )
            .first()
        )
    if duplicate is None and reporter_fingerprint:
        duplicate = (
            db.query(PhoneReport)
            .filter(
                PhoneReport.phone_id == phone.id,
                PhoneReport.reporter_fingerprint == reporter_fingerprint,
                PhoneReport.scam_category == scam_category,
                PhoneReport.deleted_at.is_(None),
            )
            .first()
        )
    report = PhoneReport(
        phone_id=phone.id,
        reporter_id=reporter_id,
        reporter_fingerprint=reporter_fingerprint,
        scam_category=scam_category,
        description=(description or "")[:4000],
        description_sha256=desc_hash,
        status="new_report",
        is_duplicate_of=duplicate.id if duplicate else None,
        trust_weight=30 if duplicate else 50,
        is_demo=is_demo,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    recompute(db, phone)
    return report, duplicate is not None


def summarize(db: Session, phone: PhoneIntelligence) -> dict:
    rows = (
        db.query(PhoneReport.scam_category, func.count())
        .filter(
            PhoneReport.phone_id == phone.id,
            PhoneReport.deleted_at.is_(None),
            PhoneReport.status != "rejected",
        )
        .group_by(PhoneReport.scam_category)
        .all()
    )
    return {
        "report_count": phone.report_count,
        "verified_report_count": phone.verified_report_count,
        "distinct_reporters": phone.distinct_reporters,
        "status": phone.status,
        "status_vi": STATUS_VI.get(phone.status, phone.status),
        "community_confidence": phone.community_confidence,
        "categories": [{"category": c, "count": n} for c, n in rows],
        "first_reported_at": phone.first_reported_at.isoformat() if phone.first_reported_at else None,
        "last_reported_at": phone.last_reported_at.isoformat() if phone.last_reported_at else None,
        "caveat": SPOOFING_CAVEAT,
    }
