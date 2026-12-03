from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.rate_limit import client_fingerprint, scan_limit
from app.core.security import get_current_user_optional
from app.db.session import get_db
from app.models.analysis import AiAnalysis, ScanHistory
from app.models.community import AuditLog
from app.schemas.common import MessageScanRequest, PhoneScanRequest, UrlScanRequest
from app.services import scanner

router = APIRouter(prefix="/scan", tags=["scan"])


def _audit(db: Session, request: Request, user, action: str, entity_id: str) -> None:
    db.add(
        AuditLog(
            actor_id=user.id if user else None,
            actor_role=user.role if user else "anonymous",
            action=action,
            entity_type="scan",
            entity_id=entity_id,
            ip_hash=client_fingerprint(request),
        )
    )
    db.commit()


@router.post("/message", summary="Phân tích tin nhắn / email / nội dung văn bản")
def scan_message(
    payload: MessageScanRequest,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
):
    scan_limit(request)
    result = scanner.scan_message(
        db,
        payload.content,
        user_id=user.id if user else None,
        fingerprint=client_fingerprint(request),
        deep_url_check=payload.deep_url_check,
    )
    _audit(db, request, user, "scan.message", result["scan_id"])
    return result


@router.post("/url", summary="Kiểm tra URL / website")
def scan_url(
    payload: UrlScanRequest,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
):
    scan_limit(request)
    try:
        result = scanner.scan_url(
            db,
            payload.url,
            user_id=user.id if user else None,
            fingerprint=client_fingerprint(request),
            deep=payload.deep,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    _audit(db, request, user, "scan.url", result["scan_id"])
    return result


@router.post("/phone", summary="Tra cứu số điện thoại trong dữ liệu cộng đồng")
def scan_phone(
    payload: PhoneScanRequest,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
):
    scan_limit(request)
    try:
        result = scanner.scan_phone(
            db,
            payload.phone,
            user_id=user.id if user else None,
            fingerprint=client_fingerprint(request),
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    _audit(db, request, user, "scan.phone", result["scan_id"])
    return result


def _ensure_real_image(data: bytes) -> None:
    """The browser-declared type is just a label; check the file's own signature."""
    is_png = data.startswith(b"\x89PNG\r\n\x1a\n")
    is_jpeg = data.startswith(b"\xff\xd8\xff")
    is_webp = data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if not (is_png or is_jpeg or is_webp):
        raise HTTPException(status_code=415, detail="Tệp không phải ảnh PNG/JPEG/WebP hợp lệ.")


@router.post("/image", summary="OCR ảnh chụp màn hình rồi phân tích nội dung")
async def scan_image(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
):
    scan_limit(request)
    if file.content_type not in settings.allowed_image_types:
        raise HTTPException(
            status_code=415,
            detail=f"Chỉ hỗ trợ: {', '.join(settings.allowed_image_types)}.",
        )
    data = await file.read(settings.max_upload_bytes + 1)
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"Ảnh vượt quá {settings.max_upload_bytes // (1024 * 1024)}MB.",
        )
    if not data:
        raise HTTPException(status_code=400, detail="Tệp rỗng.")
    _ensure_real_image(data)
    result = scanner.scan_image(
        db,
        data,
        file_name=file.filename or "upload",
        mime_type=file.content_type,
        user_id=user.id if user else None,
        fingerprint=client_fingerprint(request),
    )
    _audit(db, request, user, "scan.image", result["scan_id"])
    return result


@router.get("/history", summary="Lịch sử quét")
def history(
    request: Request,
    limit: int = 20,
    offset: int = 0,
    scan_type: str | None = None,
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
):
    limit = max(1, min(limit, 100))
    q = db.query(ScanHistory).filter(ScanHistory.deleted_at.is_(None))
    if user:
        q = q.filter(ScanHistory.user_id == user.id)
    else:
        q = q.filter(ScanHistory.session_fingerprint == client_fingerprint(request))
    if scan_type:
        q = q.filter(ScanHistory.scan_type == scan_type)
    total = q.count()
    rows = q.order_by(ScanHistory.created_at.desc()).offset(offset).limit(limit).all()
    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "items": [
            {
                "scan_id": str(r.id),
                "scan_type": r.scan_type,
                "preview": r.input_preview,
                "risk_score": r.risk_score,
                "risk_level": r.risk_level,
                "category": r.category,
                "evidence_count": r.evidence_count,
                "duration_ms": r.duration_ms,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ],
    }


@router.get("/{scan_id}", summary="Chi tiết một lần quét")
def scan_detail(
    scan_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
):
    analysis = db.query(AiAnalysis).filter(AiAnalysis.scan_id == scan_id).first()
    scan = db.query(ScanHistory).filter(ScanHistory.id == scan_id).first()
    if not analysis or not scan or scan.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Không tìm thấy kết quả quét.")
    owns_scan = (
        scan.user_id == user.id
        if user
        else (
            scan.user_id is None
            and scan.session_fingerprint == client_fingerprint(request)
        )
    )
    if not owns_scan:
        raise HTTPException(status_code=404, detail="Không tìm thấy kết quả quét.")
    return {
        "scan_id": str(scan.id),
        "scan_type": scan.scan_type,
        "created_at": scan.created_at.isoformat(),
        "input_preview": scan.input_preview,
        "risk_score": analysis.risk_score,
        "risk_level": analysis.risk_level,
        "category": scan.category,
        "evidence_sufficiency": analysis.evidence_sufficiency,
        "model_confidence": analysis.model_confidence,
        "score_is_calibrated_probability": False,
        "rule_signals": analysis.rule_signals,
        "ml_result": analysis.ml_result,
        "threat_intelligence": analysis.intel_results,
        "score_breakdown": analysis.score_breakdown,
        "explanation": analysis.llm_explanation,
        "campaign_id": str(analysis.campaign_id) if analysis.campaign_id else None,
    }


@router.post("/qr", summary="Đọc QR, hiển thị nội dung và phân tích thụ động")
async def scan_qr(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
):
    from app.services.document import decode_qr

    scan_limit(request)
    if file.content_type not in settings.allowed_image_types:
        raise HTTPException(415, "Chỉ hỗ trợ PNG/JPEG/WebP.")
    data = await file.read(settings.max_upload_bytes + 1)
    if not data or len(data) > settings.max_upload_bytes:
        raise HTTPException(413, "Ảnh rỗng hoặc vượt quá 5MB.")
    _ensure_real_image(data)
    text = decode_qr(data)
    result = scanner.scan_message(
        db,
        text,
        user_id=user.id if user else None,
        fingerprint=client_fingerprint(request),
        deep_url_check=False,
    )
    result["decoded_qr"] = {
        "text": text,
        "destination_opened": False,
        "note": "Nội dung QR chỉ được giải mã; không tự mở đích.",
    }
    _audit(db, request, user, "scan.qr", result["scan_id"])
    return result


@router.post("/document", summary="Đọc văn bản từ PDF/TXT; không mở URL")
async def scan_document(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
):
    from app.services.document import extract_document

    scan_limit(request)
    if file.content_type not in ("application/pdf", "text/plain"):
        raise HTTPException(415, "Chỉ hỗ trợ PDF có lớp chữ hoặc TXT UTF-8.")
    data = await file.read(settings.max_upload_bytes + 1)
    if not data or len(data) > settings.max_upload_bytes:
        raise HTTPException(413, "Tệp rỗng hoặc vượt quá 5MB.")
    content = extract_document(data, file.content_type)
    if not content.strip():
        raise HTTPException(422, "Tài liệu không có chữ để phân tích.")
    result = scanner.scan_message(
        db,
        content,
        user_id=user.id if user else None,
        fingerprint=client_fingerprint(request),
        deep_url_check=False,
    )
    result["document"] = {
        "file_name": file.filename,
        "text": content,
        "note": "Chỉ phân tích lớp chữ; không xác minh tính xác thực của tài liệu.",
    }
    _audit(db, request, user, "scan.document", result["scan_id"])
    return result
