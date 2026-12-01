from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.rate_limit import client_fingerprint
from app.core.security import require_admin
from app.db.session import SessionLocal, get_db
from app.integrations.feeds import refresh_all
from app.models.analysis import MessageSample
from app.models.community import AuditLog, UserReport
from app.models.intelligence import PhoneReport
from app.models.user import User
from app.schemas.common import ReportModeration
from app.services import phone_service
from app.services.ml_classifier import classifier

router = APIRouter(prefix="/admin", tags=["admin"])


# NOTE: moderators intentionally see the raw entity value (they need it to judge the
# report); every read-side public endpoint masks it instead. Access is role-gated
# and each moderation action is written to audit_logs.
@router.get("/reports", summary="Hàng đợi kiểm duyệt")
def moderation_queue(
    status: str | None = None,
    limit: int = 50,
    offset: int = 0,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
):
    limit = max(1, min(limit, 200))
    q = db.query(UserReport).filter(UserReport.deleted_at.is_(None))
    if status:
        q = q.filter(UserReport.status == status)
    total = q.count()
    rows = q.order_by(UserReport.created_at.desc()).offset(offset).limit(limit).all()
    return {
        "total": total,
        "items": [
            {
                "id": str(r.id),
                "entity_type": r.entity_type,
                "entity_value": r.entity_value[:300],
                "scam_category": r.scam_category,
                "description": r.description,
                "status": r.status,
                "duplicate_count": r.duplicate_count,
                "is_public": r.is_public,
                "created_at": r.created_at.isoformat(),
                "is_demo": r.is_demo,
            }
            for r in rows
        ],
    }


@router.patch("/reports/{report_id}", summary="Duyệt / từ chối một báo cáo")
def moderate(
    report_id: str,
    payload: ReportModeration,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
):
    report = db.query(UserReport).filter(UserReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Không tìm thấy báo cáo.")
    report.status = payload.status
    report.moderation_note = payload.moderation_note
    report.moderated_by = actor.id
    report.moderated_at = datetime.now(timezone.utc)
    if payload.is_public is not None:
        report.is_public = payload.is_public
    elif payload.status in ("suspicious", "verified_threat"):
        report.is_public = True
    db.add(AuditLog(actor_id=actor.id, actor_role=actor.role, action="moderate.report",
                    entity_type="user_report", entity_id=str(report.id),
                    ip_hash=client_fingerprint(request),
                    detail={"status": payload.status}))
    db.commit()
    return {"id": str(report.id), "status": report.status, "is_public": report.is_public}


@router.get("/phone-reports", summary="Hàng đợi kiểm duyệt báo cáo số điện thoại")
def phone_queue(
    status: str | None = None,
    limit: int = 50,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
):
    q = db.query(PhoneReport).filter(PhoneReport.deleted_at.is_(None))
    if status:
        q = q.filter(PhoneReport.status == status)
    rows = q.order_by(PhoneReport.created_at.desc()).limit(max(1, min(limit, 200))).all()
    return {
        "items": [
            {
                "id": str(r.id),
                "masked_number": r.phone.masked_number if r.phone else "",
                "scam_category": r.scam_category,
                "description": r.description,
                "status": r.status,
                "is_duplicate": r.is_duplicate_of is not None,
                "created_at": r.created_at.isoformat(),
                "is_demo": r.is_demo,
            }
            for r in rows
        ]
    }


@router.patch("/phone-reports/{report_id}", summary="Cập nhật trạng thái báo cáo số điện thoại")
def moderate_phone(
    report_id: str,
    payload: ReportModeration,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
):
    report = db.query(PhoneReport).filter(PhoneReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Không tìm thấy báo cáo.")
    report.status = payload.status
    report.moderation_note = payload.moderation_note
    report.moderated_by = actor.id
    report.moderated_at = datetime.now(timezone.utc)
    db.commit()
    phone_service.recompute(db, report.phone)
    db.add(AuditLog(actor_id=actor.id, actor_role=actor.role, action="moderate.phone_report",
                    entity_type="phone_report", entity_id=str(report.id),
                    ip_hash=client_fingerprint(request), detail={"status": payload.status}))
    db.commit()
    return {"id": str(report.id), "status": report.status,
            "phone_status": report.phone.status if report.phone else None}


@router.post("/sources/refresh", summary="Đồng bộ lại toàn bộ threat intelligence feed")
def refresh_sources(
    background: BackgroundTasks,
    actor: User = Depends(require_admin),
):
    def _job():
        db = SessionLocal()
        try:
            refresh_all(db)
        finally:
            db.close()

    background.add_task(_job)
    return {"status": "scheduled", "message": "Đang đồng bộ nền. Xem /api/v1/system/sources để theo dõi."}


@router.post("/model/retrain", summary="Huấn luyện lại classifier từ message_samples")
def retrain(db: Session = Depends(get_db), actor: User = Depends(require_admin)):
    rows = (
        db.query(MessageSample)
        .filter(MessageSample.deleted_at.is_(None))
        .all()
    )
    data = [(r.content, r.label) for r in rows]
    if len(data) < 30:
        raise HTTPException(status_code=400, detail="Cần ít nhất 30 mẫu để huấn luyện.")
    metrics = classifier.retrain(data)
    db.add(AuditLog(actor_id=actor.id, actor_role=actor.role, action="model.retrain",
                    entity_type="model", entity_id=metrics.get("model_version", ""),
                    detail={"sample_count": len(data)}))
    db.commit()
    return metrics


@router.get("/users", summary="Danh sách người dùng")
def users(limit: int = 50, db: Session = Depends(get_db), actor: User = Depends(require_admin)):
    rows = db.query(User).filter(User.deleted_at.is_(None)).order_by(User.created_at.desc()) \
             .limit(max(1, min(limit, 200))).all()
    return {
        "items": [
            {
                "id": str(u.id),
                "email": u.email,
                "display_name": u.display_name,
                "role": u.role,
                "is_active": u.is_active,
                "is_demo": u.is_demo,
                "created_at": u.created_at.isoformat(),
            }
            for u in rows
        ]
    }


@router.get("/audit-logs", summary="Nhật ký hoạt động hệ thống")
def audit_logs(limit: int = 100, db: Session = Depends(get_db), actor: User = Depends(require_admin)):
    rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(max(1, min(limit, 500))).all()
    return {
        "items": [
            {
                "id": str(a.id),
                "action": a.action,
                "actor_role": a.actor_role,
                "entity_type": a.entity_type,
                "entity_id": a.entity_id,
                "detail": a.detail,
                "created_at": a.created_at.isoformat(),
            }
            for a in rows
        ]
    }
