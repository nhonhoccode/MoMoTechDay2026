"""Threat-intel feed ingestion + local lookup.

Feeds are downloaded on a schedule into `url_intelligence`, so a user scan is a
single indexed DB lookup rather than an outbound call per request.

Honesty rules enforced here:
  * A URL missing from every feed is reported as `no_record`, never as "safe".
  * If a feed could not be fetched, its source status is `unavailable` and the
    UI must show that the check did not run.
"""
from __future__ import annotations

import gzip
import hashlib
import io
import json
import logging
from datetime import datetime, timezone
from typing import Iterable

import httpx
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.config import settings
from app.integrations.base import IntelResult
from app.models.intelligence import ThreatSource, UrlIntelligence
from app.services.normalize import normalize_url

log = logging.getLogger(__name__)

FEED_SOURCES = {
    "urlhaus": {
        "name": "URLhaus (abuse.ch)",
        "kind": "url",
        "verdict": "malware",
        "threat_type": "malware_distribution",
        "confidence": 90,
        "homepage": "https://urlhaus.abuse.ch/",
        "license_note": (
            "abuse.ch URLhaus — miễn phí cho mục đích nghiên cứu/phi thương mại, nhưng từ 2025 "
            "abuse.ch yêu cầu Auth-Key cho mọi truy cập API. Đăng ký miễn phí tại auth.abuse.ch."
        ),
        "requires_api_key": True,
    },
    "openphish": {
        "name": "OpenPhish Community Feed",
        "kind": "url",
        "verdict": "phishing",
        "threat_type": "phishing",
        "confidence": 85,
        "homepage": "https://openphish.com/",
        "license_note": "OpenPhish community feed — free tier, non-commercial use only.",
        "requires_api_key": False,
    },
    "phishtank": {
        "name": "PhishTank",
        "kind": "url",
        "verdict": "phishing",
        "threat_type": "phishing",
        "confidence": 88,
        "homepage": "https://phishtank.org/",
        "license_note": "PhishTank data download usually requires a registered application key.",
        "requires_api_key": True,
    },
}


def url_hash(normalized: str) -> str:
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def ensure_sources(db: Session) -> None:
    for slug, meta in FEED_SOURCES.items():
        src = db.query(ThreatSource).filter(ThreatSource.slug == slug).first()
        if src is None:
            src = ThreatSource(slug=slug, name=meta["name"], kind=meta["kind"])
            db.add(src)
        src.homepage = meta["homepage"]
        src.license_note = meta["license_note"]
        src.requires_api_key = meta["requires_api_key"]
        if src.status == "unconfigured" and not meta["requires_api_key"]:
            src.status = "unconfigured"
    for slug, name, kind, home, note, needs_key in [
        ("google_safe_browsing", "Google Safe Browsing v4", "url",
         "https://developers.google.com/safe-browsing",
         "Google Safe Browsing Lookup API — requires an API key; usage governed by Google's terms.", True),
        ("trustlens_community", "TrustLens Community Reports", "mixed",
         "", "Dữ liệu do người dùng TrustLens báo cáo, đã qua kiểm duyệt.", False),
        ("trustlens_heuristics", "TrustLens Domain Heuristics", "url",
         "", "Phân tích đặc điểm tên miền do TrustLens tự tính, không phải nguồn bên ngoài.", False),
    ]:
        src = db.query(ThreatSource).filter(ThreatSource.slug == slug).first()
        if src is None:
            src = ThreatSource(slug=slug, name=name, kind=kind)
            db.add(src)
        src.homepage = home
        src.license_note = note
        src.requires_api_key = needs_key
        if slug in ("trustlens_community", "trustlens_heuristics"):
            # Internal sources: always reachable, no external dependency.
            src.status = "available"
            src.status_detail = "Nguồn nội bộ của TrustLens, luôn sẵn sàng."
            src.last_sync_at = datetime.now(timezone.utc)
        elif slug == "google_safe_browsing" and not settings.google_safe_browsing_api_key:
            src.status = "unconfigured"
            src.status_detail = (
                "Chưa cấu hình GOOGLE_SAFE_BROWSING_API_KEY — bước kiểm tra này không chạy."
            )
    db.commit()


def _set_status(db: Session, slug: str, status: str, detail: str = "", count: int | None = None) -> None:
    src = db.query(ThreatSource).filter(ThreatSource.slug == slug).first()
    if src is None:
        return
    src.status = status
    src.status_detail = detail[:500]
    if status == "available":
        src.last_sync_at = datetime.now(timezone.utc)
    if count is not None:
        src.record_count = count
    db.commit()


def _upsert_urls(db: Session, slug: str, urls: Iterable[str], meta: dict) -> int:
    now = datetime.now(timezone.utc)
    rows = []
    seen: set[str] = set()
    for raw in urls:
        info = normalize_url(raw)
        if not info:
            continue
        h = url_hash(info["normalized"])
        if h in seen:
            continue
        seen.add(h)
        rows.append(
            {
                "url": info["normalized"][:2000],
                "url_sha256": h,
                "host": info["host"][:255],
                "registered_domain": info["registered_domain"][:255],
                "source_slug": slug,
                "verdict": meta["verdict"],
                "threat_type": meta["threat_type"],
                "confidence": meta["confidence"],
                "evidence": {"feed": slug, "ingested_at": now.isoformat()},
                "first_seen": now,
                "last_seen": now,
                "is_demo": False,
            }
        )
        if len(rows) >= settings.feed_max_records:
            break
    if not rows:
        return 0
    chunk = 1000
    for i in range(0, len(rows), chunk):
        stmt = pg_insert(UrlIntelligence).values(rows[i : i + chunk])
        stmt = stmt.on_conflict_do_update(
            index_elements=["url_sha256", "source_slug"],
            set_={"last_seen": stmt.excluded.last_seen, "verdict": stmt.excluded.verdict},
        )
        db.execute(stmt)
    db.commit()
    return len(rows)


def refresh_urlhaus(db: Session) -> dict:
    """URLhaus v1 API.

    abuse.ch retired the anonymous plain-text feeds (they now return HTTP 410)
    and requires a free Auth-Key on every API call. Without the key we report
    `unconfigured` rather than pretending the source was checked.
    """
    slug = "urlhaus"
    if not settings.urlhaus_auth_key:
        _set_status(
            db, slug, "unconfigured",
            "Chưa cấu hình URLHAUS_AUTH_KEY. Từ 2025 abuse.ch yêu cầu Auth-Key cho mọi truy cập "
            "(đăng ký miễn phí tại https://auth.abuse.ch/). Các feed ẩn danh cũ đã trả về HTTP 410.",
        )
        return {"source": slug, "status": "unconfigured"}
    try:
        with httpx.Client(timeout=60, follow_redirects=True) as client:
            resp = client.post(
                settings.urlhaus_feed_url,
                headers={
                    "Auth-Key": settings.urlhaus_auth_key,
                    "User-Agent": "TrustLens-AI/1.0 (threat-intel-client)",
                },
                data={"limit": str(min(1000, settings.feed_max_records))},
            )
            resp.raise_for_status()
            payload = resp.json()
        if payload.get("query_status") != "ok":
            raise RuntimeError(f"query_status={payload.get('query_status')}")
        urls = [row.get("url", "") for row in payload.get("urls", []) if row.get("url")]
        count = _upsert_urls(db, slug, urls, FEED_SOURCES[slug])
        _set_status(db, slug, "available", f"Đã nạp {count} URL.", count)
        return {"source": slug, "status": "available", "records": count}
    except Exception as exc:
        _set_status(db, slug, "unavailable", f"{type(exc).__name__}: {exc}")
        log.warning("URLhaus refresh failed: %s", exc)
        return {"source": slug, "status": "unavailable", "error": str(exc)}


def refresh_openphish(db: Session) -> dict:
    slug = "openphish"
    try:
        with httpx.Client(timeout=45, follow_redirects=True) as client:
            resp = client.get(
                settings.openphish_feed_url,
                headers={"User-Agent": "TrustLens-AI/1.0 (threat-intel-client)"},
            )
            resp.raise_for_status()
            urls = [l.strip() for l in resp.text.splitlines() if l.strip()]
        count = _upsert_urls(db, slug, urls, FEED_SOURCES[slug])
        _set_status(db, slug, "available", f"Đã nạp {count} URL.", count)
        return {"source": slug, "status": "available", "records": count}
    except Exception as exc:
        _set_status(db, slug, "unavailable", f"{type(exc).__name__}: {exc}")
        log.warning("OpenPhish refresh failed: %s", exc)
        return {"source": slug, "status": "unavailable", "error": str(exc)}


def refresh_phishtank(db: Session) -> dict:
    slug = "phishtank"
    if not settings.phishtank_app_key:
        _set_status(
            db, slug, "unconfigured",
            "Chưa cấu hình PHISHTANK_APP_KEY. PhishTank yêu cầu application key để tải dữ liệu.",
        )
        return {"source": slug, "status": "unconfigured"}
    url = f"http://data.phishtank.com/data/{settings.phishtank_app_key}/online-valid.json.gz"
    try:
        with httpx.Client(timeout=120, follow_redirects=True) as client:
            resp = client.get(url, headers={"User-Agent": "phishtank/TrustLens-AI"})
            resp.raise_for_status()
            raw = resp.content
        if raw[:2] == b"\x1f\x8b":
            raw = gzip.decompress(raw)
        entries = json.loads(raw.decode("utf-8", errors="replace"))
        urls = [e.get("url", "") for e in entries if e.get("url")]
        count = _upsert_urls(db, slug, urls, FEED_SOURCES[slug])
        _set_status(db, slug, "available", f"Đã nạp {count} URL.", count)
        return {"source": slug, "status": "available", "records": count}
    except Exception as exc:
        _set_status(db, slug, "unavailable", f"{type(exc).__name__}: {exc}")
        log.warning("PhishTank refresh failed: %s", exc)
        return {"source": slug, "status": "unavailable", "error": str(exc)}


def refresh_all(db: Session) -> list[dict]:
    ensure_sources(db)
    if not settings.feeds_enabled:
        for slug in FEED_SOURCES:
            _set_status(db, slug, "unavailable", "FEEDS_ENABLED=false — bỏ qua đồng bộ.")
        return [{"source": s, "status": "disabled"} for s in FEED_SOURCES]
    return [refresh_urlhaus(db), refresh_openphish(db), refresh_phishtank(db)]


def lookup_local(db: Session, url_info: dict) -> list[IntelResult]:
    """Match the exact URL, then the host, then the registered domain."""
    results: list[IntelResult] = []
    sources = {s.slug: s for s in db.query(ThreatSource).all()}
    h = url_hash(url_info["normalized"])

    for slug, meta in FEED_SOURCES.items():
        src = sources.get(slug)
        src_status = src.status if src else "unconfigured"
        if src_status in ("unconfigured", "unavailable"):
            results.append(
                IntelResult(
                    source=slug,
                    source_name=meta["name"],
                    status=src_status,
                    verdict="unknown",
                    detail=(src.status_detail if src else "Nguồn chưa được đồng bộ."),
                    reference_url=meta["homepage"],
                )
            )
            continue

        exact = (
            db.query(UrlIntelligence)
            .filter(
                UrlIntelligence.source_slug == slug,
                UrlIntelligence.url_sha256 == h,
                UrlIntelligence.deleted_at.is_(None),
            )
            .first()
        )
        match_kind, row = ("exact_url", exact) if exact else (None, None)
        if row is None:
            host_row = (
                db.query(UrlIntelligence)
                .filter(
                    UrlIntelligence.source_slug == slug,
                    UrlIntelligence.host == url_info["host"],
                    UrlIntelligence.deleted_at.is_(None),
                )
                .first()
            )
            if host_row:
                match_kind, row = "same_host", host_row
        if row is None and url_info.get("registered_domain"):
            dom_row = (
                db.query(UrlIntelligence)
                .filter(
                    UrlIntelligence.source_slug == slug,
                    UrlIntelligence.registered_domain == url_info["registered_domain"],
                    UrlIntelligence.deleted_at.is_(None),
                )
                .first()
            )
            if dom_row:
                match_kind, row = "same_registered_domain", dom_row

        if row is None:
            results.append(
                IntelResult(
                    source=slug,
                    source_name=meta["name"],
                    status="available",
                    verdict="no_record",
                    confidence=0,
                    detail="Không tìm thấy URL này trong dữ liệu đã đồng bộ. Điều này KHÔNG có nghĩa URL an toàn.",
                    reference_url=meta["homepage"],
                    evidence={"records_indexed": src.record_count if src else 0},
                )
            )
            continue

        confidence = row.confidence if match_kind == "exact_url" else max(40, row.confidence - 25)
        results.append(
            IntelResult(
                source=slug,
                source_name=meta["name"],
                status="available",
                verdict=row.verdict,
                confidence=confidence,
                detail={
                    "exact_url": "URL khớp chính xác với bản ghi trong feed.",
                    "same_host": "Một URL khác trên cùng hostname đã bị báo cáo.",
                    "same_registered_domain": "Một URL khác trên cùng tên miền gốc đã bị báo cáo.",
                }[match_kind],
                evidence={
                    "match_type": match_kind,
                    "matched_url": row.url,
                    "threat_type": row.threat_type,
                    "feed_first_seen": row.first_seen.isoformat() if row.first_seen else None,
                },
                reference_url=meta["homepage"],
                first_seen=row.first_seen.isoformat() if row.first_seen else None,
                last_seen=row.last_seen.isoformat() if row.last_seen else None,
            )
        )
    return results


def feed_stats(db: Session) -> list[dict]:
    rows = (
        db.execute(
            select(UrlIntelligence.source_slug, func.count())
            .where(UrlIntelligence.deleted_at.is_(None))
            .group_by(UrlIntelligence.source_slug)
        ).all()
    )
    counts = {slug: n for slug, n in rows}
    out = []
    for src in db.query(ThreatSource).order_by(ThreatSource.slug).all():
        out.append(
            {
                "slug": src.slug,
                "name": src.name,
                "kind": src.kind,
                "status": src.status,
                "status_detail": src.status_detail,
                "requires_api_key": src.requires_api_key,
                "homepage": src.homepage,
                "license_note": src.license_note,
                "indexed_records": counts.get(src.slug, 0),
                "last_sync_at": src.last_sync_at.isoformat() if src.last_sync_at else None,
            }
        )
    return out
