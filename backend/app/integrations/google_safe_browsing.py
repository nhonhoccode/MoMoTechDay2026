"""Google Safe Browsing v4 Lookup API adapter.

Without GOOGLE_SAFE_BROWSING_API_KEY the adapter reports `unconfigured`.
It never guesses a verdict.
"""
from __future__ import annotations

import logging

import httpx

from app.core.config import settings
from app.integrations.base import IntelResult

log = logging.getLogger(__name__)

ENDPOINT = "https://safebrowsing.googleapis.com/v4/threatMatches:find"
SOURCE = "google_safe_browsing"
NAME = "Google Safe Browsing v4"
HOMEPAGE = "https://developers.google.com/safe-browsing"

THREAT_VERDICT = {
    "MALWARE": "malware",
    "SOCIAL_ENGINEERING": "phishing",
    "UNWANTED_SOFTWARE": "suspicious",
    "POTENTIALLY_HARMFUL_APPLICATION": "suspicious",
}


def lookup(url: str) -> IntelResult:
    if not settings.google_safe_browsing_api_key:
        return IntelResult(
            source=SOURCE, source_name=NAME, status="unconfigured", verdict="unknown",
            detail="Chưa cấu hình GOOGLE_SAFE_BROWSING_API_KEY nên bước kiểm tra này không chạy.",
            reference_url=HOMEPAGE,
        )
    payload = {
        "client": {"clientId": "trustlens-ai", "clientVersion": "1.0.0"},
        "threatInfo": {
            "threatTypes": list(THREAT_VERDICT.keys()),
            "platformTypes": ["ANY_PLATFORM"],
            "threatEntryTypes": ["URL"],
            "threatEntries": [{"url": url}],
        },
    }
    try:
        with httpx.Client(timeout=settings.url_fetch_timeout) as client:
            resp = client.post(
                ENDPOINT, params={"key": settings.google_safe_browsing_api_key}, json=payload
            )
            resp.raise_for_status()
            data = resp.json()
    except Exception as exc:
        log.warning("Safe Browsing lookup failed: %s", exc)
        return IntelResult(
            source=SOURCE, source_name=NAME, status="unavailable", verdict="unknown",
            detail=f"Không gọi được Safe Browsing API: {type(exc).__name__}.",
            reference_url=HOMEPAGE,
        )

    matches = data.get("matches") or []
    if not matches:
        return IntelResult(
            source=SOURCE, source_name=NAME, status="available", verdict="no_record", confidence=0,
            detail="Safe Browsing không có cảnh báo cho URL này. Không đồng nghĩa URL an toàn tuyệt đối.",
            reference_url=HOMEPAGE,
        )
    first = matches[0]
    ttype = first.get("threatType", "")
    return IntelResult(
        source=SOURCE, source_name=NAME, status="available",
        verdict=THREAT_VERDICT.get(ttype, "suspicious"), confidence=92,
        detail=f"Google Safe Browsing gắn cờ URL này: {ttype}.",
        evidence={"threat_type": ttype, "platform": first.get("platformType"), "matches": len(matches)},
        reference_url=HOMEPAGE,
    )
