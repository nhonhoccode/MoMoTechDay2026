from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.rate_limit import client_fingerprint, report_limit
from app.core.security import content_sha256, get_current_user_optional
from app.db.session import get_db
from app.models.community import AuditLog, UserReport
from app.schemas.common import ReportCreate
from app.services import phone_service
from app.services.normalize import mask_phone, normalize_phone, normalize_url

router = APIRouter(prefix="/reports", tags=["community"])

CATEGORIES = [
    "banking_phishing", "government_impersonation", "job_scam", "prize_scam",
    "investment_scam", "otp_scam", "fake_ecommerce", "spam_call", "other", "unknown",
]


@router.get("/categories")
def categories():
    return {"categories": CATEGORIES}


@router.post("", status_code=201, summary="Gửi báo cáo cộng đồng")
def create_report(
    payload: ReportCreate,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
):
    report_limit(request)
    fingerprint = client_fingerprint(request)
    value = payload.entity_value.strip()
    display = value

    if payload.entity_type == "phone":
        info, phone = phone_service.get_or_create_phone(db, value)
        if not info:
            raise HTTPException(status_code=400, detail="Số điện thoại không hợp lệ.")
        report, is_dup = phone_service.add_report(
            db, phone,
            scam_category=payload.scam_category,
            description=payload.description,
            reporter_id=user.id if user else None,
            reporter_fingerprint=fingerprint,
        )
        db.add(AuditLog(actor_id=user.id if user else None,
                        actor_role=user.role if user else "anonymous",
                        action="report.phone", entity_type="phone_report",
                        entity_id=str(report.id), ip_hash=fingerprint))
        db.commit()
        return {
            "id": str(report.id),
            "entity_type": "phone",
            "masked_number": phone.masked_number,
            "status": report.status,
            "duplicate_detected": is_dup,
            "message": "Đã ghi nhận báo cáo. Báo cáo sẽ được kiểm duyệt trước khi hiển thị công khai.",
            "caveat": phone_service.SPOOFING_CAVEAT,
        }

    if payload.entity_type == "url":
        info = normalize_url(value)
        if not info:
            raise HTTPException(status_code=400, detail="URL không hợp lệ.")
        value = info["normalized"]
        display = info["host"]

    entity_hash = content_sha256(f"{payload.entity_type}:{value}")
    existing = (
        db.query(UserReport)
        .filter(UserReport.entity_hash == entity_hash, UserReport.deleted_at.is_(None))
        .first()
    )
    report = UserReport(
        reporter_id=user.id if user else None,
        reporter_fingerprint=fingerprint,
        entity_type=payload.entity_type,
        entity_value=value[:4000],
        entity_hash=entity_hash,
        scam_category=payload.scam_category,
        description=payload.description[:4000],
        status="new_report",
        duplicate_count=(existing.duplicate_count + 1) if existing else 0,
    )
    db.add(report)
    if existing:
        existing.duplicate_count += 1
    db.commit()
    db.refresh(report)
    db.add(AuditLog(actor_id=user.id if user else None,
                    actor_role=user.role if user else "anonymous",
                    action="report.create", entity_type="user_report",
                    entity_id=str(report.id), ip_hash=fingerprint))
    db.commit()
    return {
        "id": str(report.id),
        "entity_type": report.entity_type,
        "display": display,
        "status": report.status,
        "duplicate_detected": existing is not None,
        "message": "Đã ghi nhận báo cáo. Báo cáo sẽ được kiểm duyệt trước khi hiển thị công khai.",
    }


@router.get("", summary="Danh sách báo cáo đã được kiểm duyệt")
def list_reports(
    limit: int = 20,
    offset: int = 0,
    entity_type: str | None = None,
    db: Session = Depends(get_db),
):
    limit = max(1, min(limit, 100))
    q = db.query(UserReport).filter(
        UserReport.deleted_at.is_(None),
        UserReport.is_public.is_(True),
        UserReport.status.in_(["suspicious", "verified_threat", "under_review"]),
    )
    if entity_type:
        q = q.filter(UserReport.entity_type == entity_type)
    total = q.count()
    rows = q.order_by(UserReport.created_at.desc()).offset(offset).limit(limit).all()
    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "items": [
            {
                "id": str(r.id),
                "entity_type": r.entity_type,
                "entity_display": _mask(r),
                "scam_category": r.scam_category,
                "description": r.description,
                "status": r.status,
                "duplicate_count": r.duplicate_count,
                "created_at": r.created_at.isoformat(),
                "is_demo": r.is_demo,
            }
            for r in rows
        ],
        "note": "Chỉ hiển thị báo cáo đã qua kiểm duyệt. Danh tính người báo cáo không được công khai.",
    }


def _mask(report: UserReport) -> str:
    """Never expose a full phone number or a clickable full URL publicly."""
    if report.entity_type == "url":
        info = normalize_url(report.entity_value)
        return info["host"] if info else report.entity_value[:80]
    if report.entity_type == "message":
        return report.entity_value[:140]
    if report.entity_type == "phone":
        info = normalize_phone(report.entity_value)
        return info["masked"] if info else mask_phone(report.entity_value)
    return report.entity_value[:80]
