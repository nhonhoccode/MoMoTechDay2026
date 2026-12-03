"""Redis-backed fixed-window rate limiter with an in-process fallback."""
from __future__ import annotations

import hashlib
import logging
import re
import threading
import time
from collections import defaultdict
from contextlib import contextmanager
from typing import Optional

from fastapi import HTTPException, Request, status

from app.core.config import settings

log = logging.getLogger(__name__)
_memory: dict[str, list[float]] = defaultdict(list)
_redis = None


def _client():
    global _redis
    if _redis is None:
        try:
            import redis

            _redis = redis.Redis.from_url(settings.redis_url, socket_timeout=1)
            _redis.ping()
        except Exception as exc:  # pragma: no cover
            log.warning("Redis unavailable (%s) — using in-process rate limiting.", exc)
            _redis = False
    return _redis or None


def parse_rule(rule: str) -> tuple[int, int]:
    m = re.match(r"^(\d+)/(second|minute|hour|day)$", rule)
    if not m:
        return 60, 60
    n, unit = int(m.group(1)), m.group(2)
    return n, {"second": 1, "minute": 60, "hour": 3600, "day": 86400}[unit]


def client_fingerprint(request: Request) -> str:
    token = request.cookies.get('antam_browser', '')
    if not token:
        token = getattr(request.state, 'browser_token', '')
    if token:
        return hashlib.sha256(token.encode()).hexdigest()
    ip = request.client.host if request.client else 'unknown'
    ua = request.headers.get('user-agent', '')[:120]
    return hashlib.sha256(f"{ip}|{ua}".encode()).hexdigest()


def enforce(request: Request, rule: str, bucket: str, *, include_ip: bool = True) -> None:
    limit, window = parse_rule(rule)
    if include_ip:
        ip = request.headers.get("x-real-ip") or (request.client.host if request.client else "unknown")
        scope = hashlib.sha256(ip.encode()).hexdigest()
    else:
        # The bucket already names the authenticated account. Keying on the
        # address as well would hand one account a fresh quota from every
        # address it connects from — the amplification that matters most on
        # paid LLM calls, where the cost lands on our API key.
        scope = "account"
    key = f"rl:{bucket}:{scope}:{int(time.time() // window)}"
    client = _client()
    if client:
        try:
            count = client.incr(key)
            if count == 1:
                client.expire(key, window)
            if count > limit:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Vượt quá giới hạn {rule}. Vui lòng thử lại sau.",
                )
            return
        except HTTPException:
            raise
        except Exception as exc:  # pragma: no cover
            log.warning("Redis rate limit failed (%s), falling back.", exc)
    now = time.time()
    hits = [t for t in _memory[key] if now - t < window]
    hits.append(now)
    _memory[key] = hits
    if len(hits) > limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Vượt quá giới hạn {rule}. Vui lòng thử lại sau.",
        )


_active: dict[str, int] = defaultdict(int)
_active_lock = threading.Lock()


@contextmanager
def concurrent_slot(key: str, limit: int):
    """Cap simultaneous long-lived operations (an SSE stream) per identity.

    A per-minute rule does not bound these on its own: each stream holds a
    provider connection for up to llm_timeout_seconds, so a burst inside one
    window can run in parallel and multiply token spend.

    In-process by design: production runs a single uvicorn worker, so this is
    the complete picture there. Behind several workers it caps per worker.
    """
    with _active_lock:
        if _active[key] >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Bạn đang có câu hỏi khác chưa trả lời xong. Vui lòng đợi hoặc bấm Dừng.",
            )
        _active[key] += 1
    try:
        yield
    finally:
        with _active_lock:
            _active[key] -= 1
            if _active[key] <= 0:
                _active.pop(key, None)


def scan_limit(request: Request) -> None:
    enforce(request, settings.rate_limit_scan, "scan")


def report_limit(request: Request) -> None:
    enforce(request, settings.rate_limit_report, "report")


def auth_limit(request: Request) -> None:
    enforce(request, settings.rate_limit_auth, "auth")
