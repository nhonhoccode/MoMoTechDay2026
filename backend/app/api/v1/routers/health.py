from __future__ import annotations

import os
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.integrations.feeds import feed_stats
from app.services.ml_classifier import classifier

router = APIRouter(tags=["system"])


@router.get("/health", summary="Health check")
def health(db: Session = Depends(get_db)) -> dict:
    db_ok, db_detail = True, "ok"
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        db_ok, db_detail = False, str(exc)[:200]

    redis_ok, redis_detail = True, "ok"
    try:
        import redis

        redis.Redis.from_url(settings.redis_url, socket_timeout=1).ping()
    except Exception as exc:
        redis_ok, redis_detail = False, str(exc)[:200]

    ocr_ok, ocr_detail = True, "ok"
    try:
        import pytesseract

        ocr_detail = f"tesseract {pytesseract.get_tesseract_version()}"
    except Exception as exc:
        ocr_ok, ocr_detail = False, str(exc)[:200]

    return {
        "status": "ok" if db_ok else "degraded",
        "app": settings.app_name,
        "env": settings.app_env,
        "time": datetime.now(timezone.utc).isoformat(),
        "components": {
            "database": {"ok": db_ok, "detail": db_detail},
            "redis": {"ok": redis_ok, "detail": redis_detail},
            "ocr": {"ok": ocr_ok, "detail": ocr_detail},
            "classifier": {"ok": classifier.is_ready, "detail": classifier.metrics.get("status")},
            "llm_provider": {
                "provider": settings.llm_provider,
                "configured": bool(settings.llm_api_key) or settings.llm_provider == "template",
            },
        },
    }


@router.get("/system/model", summary="Classifier metrics measured on a held-out split")
def model_metrics() -> dict:
    return classifier.metrics


@router.get("/system/sources", summary="Status of every evidence source")
def sources(db: Session = Depends(get_db)) -> dict:
    return {
        "sources": feed_stats(db),
        "note": (
            "status=unconfigured nghĩa là nguồn cần API key chưa được cấu hình; "
            "status=unavailable nghĩa là không tải được dữ liệu. Trong cả hai trường hợp, "
            "TrustLens KHÔNG tạo dữ liệu thay thế."
        ),
    }
