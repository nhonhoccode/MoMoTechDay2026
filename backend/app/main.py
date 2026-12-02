from __future__ import annotations

import logging
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api.v1.routers import admin, assistant, auth, campaigns, dashboard, health, intelligence, reports, scan, verification, memory, learning, room
from app.core.config import settings
from app.core.logging import configure_logging
from app.db.session import SessionLocal, engine
from app.services.ml_classifier import classifier

configure_logging()
log = logging.getLogger("trustlens")

DESCRIPTION = """
**TrustLens AI — Verify Before You Trust.**

Nền tảng AI phát hiện và giải thích dấu hiệu lừa đảo trực tuyến cho người dùng Việt Nam.

Kiến trúc phân tích 4 tầng:
1. **Rule-based** — phát hiện mẫu ngôn ngữ thao túng (OTP, giả danh, giục chuyển tiền…).
2. **Machine Learning** — phân loại nội dung tiếng Việt (TF-IDF + Logistic Regression).
3. **Threat Intelligence** — đối chiếu URLhaus / OpenPhish / PhishTank / Google Safe Browsing / dữ liệu cộng đồng.
4. **LLM Explanation** — diễn giải bằng chứng, không được phép bịa bằng chứng mới.

**Nguyên tắc:** không đủ dữ liệu ≠ an toàn. Mọi điểm rủi ro đều kèm nguồn bằng chứng và mức độ bất định.
"""


def _bootstrap() -> None:
    """Runs once in a background thread: extensions, seed data, model, feeds."""
    from app.integrations.feeds import ensure_sources, refresh_all
    from app.seeds.seed import load_training_pairs, run_seed

    for attempt in range(30):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            break
        except Exception:
            time.sleep(2)
    else:
        log.error("Database never became reachable; bootstrap aborted.")
        return

    db = SessionLocal()
    try:
        ensure_sources(db)
        if settings.seed_on_startup:
            run_seed(db)
        samples = load_training_pairs(db)
        classifier.load_or_train(samples if len(samples) >= 30 else None)
    except Exception as exc:
        log.exception("Bootstrap step failed: %s", exc)
    finally:
        db.close()

    if settings.feeds_enabled:
        db = SessionLocal()
        try:
            log.info("Refreshing threat intelligence feeds…")
            log.info("Feed refresh result: %s", refresh_all(db))
        except Exception as exc:
            log.warning("Feed refresh failed: %s", exc)
        finally:
            db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    threading.Thread(target=_bootstrap, daemon=True, name="trustlens-bootstrap").start()
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description=DESCRIPTION,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Session-Guest"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    import secrets
    request.state.browser_token = request.cookies.get("antam_browser") or secrets.token_urlsafe(32)
    response = await call_next(request)
    if not request.cookies.get("antam_browser"):
        response.set_cookie("antam_browser", request.state.browser_token, httponly=True, secure=settings.app_env == "production", samesite="lax", max_age=86400*7)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(self), camera=()"
    if settings.app_env == "production":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


@app.exception_handler(ValueError)
async def value_error_handler(request: Request, exc: ValueError):
    return JSONResponse(status_code=400, content={"detail": str(exc)})


for r in (health, auth, scan, reports, intelligence, campaigns, dashboard, admin, verification, memory, learning, room, assistant):
    app.include_router(r.router, prefix=settings.api_v1_prefix)


@app.get("/", include_in_schema=False)
def root():
    return {
        "name": settings.app_name,
        "tagline": "Verify Before You Trust.",
        "docs": "/docs",
        "health": f"{settings.api_v1_prefix}/health",
    }
