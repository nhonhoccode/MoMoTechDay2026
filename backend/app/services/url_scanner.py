"""SSRF-hardened URL inspection + domain heuristics.

Safety rules implemented here:
  * DNS is resolved before any connect; private / loopback / link-local /
    metadata addresses are refused.
  * Redirects are followed manually, re-validating every hop, capped at N.
  * HEAD/GET only, hard timeout, response body truncated, no JS execution,
    no file download.
"""
from __future__ import annotations

import ipaddress
import logging
import re
import socket
from datetime import datetime, timezone
from typing import Optional

import httpx

from app.core.config import settings
from app.integrations.base import IntelResult
from app.services.normalize import fold, normalize_url

log = logging.getLogger(__name__)

BLOCKED_HOSTS = {"localhost", "metadata.google.internal", "metadata", "instance-data"}

SHORTENERS = {
    "bit.ly", "tinyurl.com", "goo.gl", "t.co", "ow.ly", "is.gd", "buff.ly",
    "rb.gy", "cutt.ly", "shorturl.at", "rebrand.ly", "s.id", "tiny.cc", "lnkd.in",
}

SUSPICIOUS_TLDS = {
    "top", "xyz", "icu", "cc", "tk", "ml", "ga", "cf", "gq", "buzz", "click",
    "work", "rest", "cyou", "sbs", "lol", "online", "site", "shop", "vip", "pro", "help",
}

# Brands most often impersonated in Vietnamese phishing campaigns.
BRAND_TOKENS = {
    "vietcombank": ["vietcombank", "vcb"],
    "techcombank": ["techcombank", "tcb", "techcom"],
    "bidv": ["bidv"],
    "vietinbank": ["vietinbank", "viettin"],
    "agribank": ["agribank"],
    "mbbank": ["mbbank"],
    "acb": ["acbbank"],
    "sacombank": ["sacombank", "sacom"],
    "tpbank": ["tpbank"],
    "vpbank": ["vpbank"],
    "momo": ["momo"],
    "zalopay": ["zalopay"],
    "vnpay": ["vnpay"],
    "shopee": ["shopee"],
    "lazada": ["lazada"],
    "tiki": ["tiki"],
    "facebook": ["facebook", "faceb00k"],
    "google": ["google"],
    "viettel": ["viettel"],
    "vneid": ["vneid", "dinhdanh"],
}

OFFICIAL_DOMAINS = {
    "vietcombank": {"vietcombank.com.vn"},
    "techcombank": {"techcombank.com.vn"},
    "bidv": {"bidv.com.vn"},
    "vietinbank": {"vietinbank.vn"},
    "agribank": {"agribank.com.vn"},
    "mbbank": {"mbbank.com.vn"},
    "acb": {"acb.com.vn"},
    "sacombank": {"sacombank.com.vn"},
    "tpbank": {"tpbank.vn"},
    "vpbank": {"vpbank.com.vn"},
    "momo": {"momo.vn"},
    "zalopay": {"zalopay.vn"},
    "vnpay": {"vnpay.vn"},
    "shopee": {"shopee.vn"},
    "lazada": {"lazada.vn"},
    "tiki": {"tiki.vn"},
    "facebook": {"facebook.com", "fb.com"},
    "google": {"google.com", "google.com.vn"},
    "viettel": {"viettel.vn", "viettel.com.vn"},
    "vneid": {"vneid.gov.vn"},
}


def is_public_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def resolve_safely(host: str) -> tuple[bool, str, list[str]]:
    """Return (allowed, reason, resolved_ips)."""
    if host.lower() in BLOCKED_HOSTS or host.lower().endswith(".localhost"):
        return False, "Hostname nằm trong danh sách chặn (localhost/metadata).", []
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror as exc:
        return False, f"Không phân giải được tên miền ({exc.strerror or exc}).", []
    ips = sorted({info[4][0] for info in infos})
    if not ips:
        return False, "Tên miền không có bản ghi địa chỉ.", []
    for ip in ips:
        if not is_public_ip(ip):
            return False, f"Tên miền trỏ tới địa chỉ nội bộ ({ip}) — từ chối để chống SSRF.", ips
    return True, "", ips


def inspect_live(url_info: dict) -> dict:
    """Safely follow redirects without rendering anything."""
    result = {
        "performed": False,
        "status": "skipped",
        "reason": "",
        "redirect_chain": [],
        "final_url": None,
        "http_status": None,
        "resolved_ips": [],
        "title": None,
        "has_password_field": None,
        "cross_host_redirect": False,
    }
    if not settings.url_fetch_enabled:
        result["reason"] = "URL_FETCH_ENABLED=false — bỏ qua kiểm tra trực tiếp."
        return result

    current = url_info["normalized"]
    chain: list[str] = []
    try:
        with httpx.Client(
            timeout=settings.url_fetch_timeout,
            follow_redirects=False,
            verify=True,
            headers={
                "User-Agent": "TrustLens-AI/1.0 (+safety-scanner; no-js)",
                "Accept": "text/html,application/xhtml+xml",
            },
        ) as client:
            for hop in range(settings.url_max_redirects + 1):
                info = normalize_url(current)
                if not info:
                    result["status"] = "error"
                    result["reason"] = "URL không hợp lệ sau chuyển hướng."
                    break
                allowed, reason, ips = resolve_safely(info["host"])
                result["resolved_ips"] = ips
                if not allowed:
                    result["status"] = "blocked"
                    result["reason"] = reason
                    break
                resp = client.get(current)
                result["performed"] = True
                result["http_status"] = resp.status_code
                result["final_url"] = current
                if resp.is_redirect and resp.headers.get("location") and hop < settings.url_max_redirects:
                    nxt = str(resp.next_request.url) if resp.next_request else resp.headers["location"]
                    chain.append(nxt)
                    nxt_info = normalize_url(nxt)
                    if nxt_info and nxt_info["host"] != url_info["host"]:
                        result["cross_host_redirect"] = True
                    current = nxt
                    continue
                body = resp.text[:200_000] if "text" in resp.headers.get("content-type", "") else ""
                if body:
                    m = re.search(r"(?is)<title[^>]*>(.*?)</title>", body)
                    if m:
                        result["title"] = re.sub(r"\s+", " ", m.group(1)).strip()[:200]
                    result["has_password_field"] = bool(
                        re.search(r"(?i)<input[^>]+type\s*=\s*[\"']?password", body)
                    )
                result["status"] = "ok"
                break
            else:
                result["status"] = "too_many_redirects"
                result["reason"] = "Vượt quá số lần chuyển hướng cho phép."
    except httpx.HTTPError as exc:
        result["status"] = "error"
        result["reason"] = f"{type(exc).__name__}: {exc}"
    result["redirect_chain"] = chain
    return result


def domain_heuristics(url_info: dict, live: Optional[dict] = None) -> IntelResult:
    """TrustLens' own structural signals. Clearly labelled as heuristics, not a feed."""
    findings: list[dict] = []
    host = url_info["host"]
    folded_host = fold(host)
    registered = url_info["registered_domain"]
    suffix = url_info["suffix"]

    if url_info["is_ip_host"]:
        findings.append({"code": "IP_HOST", "weight": 30, "text": "URL dùng địa chỉ IP thay vì tên miền."})
    if registered in SHORTENERS:
        findings.append({"code": "SHORTENER", "weight": 22,
                         "text": f"Dùng dịch vụ rút gọn link ({registered}) — che giấu tên miền đích."})
    if suffix and suffix.split(".")[-1] in SUSPICIOUS_TLDS:
        findings.append({"code": "RISKY_TLD", "weight": 18,
                         "text": f"Tên miền cấp cao .{suffix} thường bị lạm dụng trong chiến dịch lừa đảo."})
    sub = url_info["subdomain"]
    if sub and sub.count(".") >= 2:
        findings.append({"code": "DEEP_SUBDOMAIN", "weight": 14,
                         "text": f"Chuỗi subdomain dài bất thường ({sub})."})
    if len(host) > 40:
        findings.append({"code": "LONG_HOST", "weight": 10, "text": "Hostname dài bất thường."})
    if host.count("-") >= 3:
        findings.append({"code": "MANY_HYPHENS", "weight": 12, "text": "Hostname chứa nhiều dấu gạch nối."})
    if re.search(r"xn--", host):
        findings.append({"code": "PUNYCODE", "weight": 24,
                         "text": "Tên miền dùng punycode (xn--) — có thể giả mạo ký tự nhìn giống nhau."})
    if url_info["scheme"] == "http":
        findings.append({"code": "NO_TLS", "weight": 10, "text": "URL không dùng HTTPS."})

    impersonated: list[str] = []
    for brand, tokens in BRAND_TOKENS.items():
        if any(tok in folded_host.replace("-", "").replace(".", "") for tok in tokens):
            if registered not in OFFICIAL_DOMAINS.get(brand, set()):
                impersonated.append(brand)
    if impersonated:
        findings.append({
            "code": "BRAND_IMPERSONATION", "weight": 40,
            "text": "Tên miền chứa tên thương hiệu (" + ", ".join(impersonated)
                    + ") nhưng KHÔNG phải tên miền chính thức.",
        })

    if live:
        if live.get("cross_host_redirect"):
            findings.append({"code": "CROSS_HOST_REDIRECT", "weight": 18,
                             "text": "URL chuyển hướng sang hostname khác."})
        if live.get("has_password_field") and impersonated:
            findings.append({"code": "LOGIN_FORM_ON_LOOKALIKE", "weight": 30,
                             "text": "Trang có ô nhập mật khẩu trên tên miền giả mạo thương hiệu."})
        elif live.get("has_password_field"):
            findings.append({"code": "LOGIN_FORM", "weight": 12,
                             "text": "Trang có biểu mẫu đăng nhập — hãy kiểm tra kỹ tên miền."})

    weight = sum(f["weight"] for f in findings)
    if weight >= 55:
        verdict, confidence = "suspicious", min(80, 35 + weight // 2)
    elif weight >= 25:
        verdict, confidence = "suspicious", min(60, 25 + weight)
    elif findings:
        verdict, confidence = "unknown", 15
    else:
        verdict, confidence = "no_record", 0

    return IntelResult(
        source="trustlens_heuristics",
        source_name="TrustLens Domain Heuristics",
        status="available",
        verdict=verdict,
        confidence=confidence,
        detail=(
            "Phân tích cấu trúc tên miền do TrustLens tự tính. Đây là tín hiệu rủi ro, "
            "không phải bằng chứng URL đã bị báo cáo."
        ),
        evidence={
            "findings": findings,
            "registered_domain": registered,
            "impersonated_brands": impersonated,
            "live_check": live or {},
            "checked_at": datetime.now(timezone.utc).isoformat(),
        },
    )
