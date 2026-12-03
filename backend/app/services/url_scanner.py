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
from urllib.parse import urlsplit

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
    # delivery & utilities: the "giao hàng thất bại" and "cắt điện" scripts
    "ghn": ["ghn", "giaohangnhanh"],
    "ghtk": ["ghtk", "giaohangtietkiem"],
    "viettelpost": ["viettelpost"],
    "vnpost": ["vnpost"],
    "jtexpress": ["jtexpress"],
    "evn": ["evn"],
}

OFFICIAL_DOMAINS = {
    "vietcombank": {"vietcombank.com.vn", "vietcombank.com"},
    "techcombank": {"techcombank.com.vn", "techcombank.com"},
    "bidv": {"bidv.com.vn", "bidv.vn"},
    "vietinbank": {"vietinbank.vn", "vietinbank.com.vn"},
    "agribank": {"agribank.com.vn"},
    "mbbank": {"mbbank.com.vn"},
    "acb": {"acb.com.vn"},
    "sacombank": {"sacombank.com.vn", "sacombank.com"},
    "tpbank": {"tpbank.vn", "tpbank.com.vn"},
    "vpbank": {"vpbank.com.vn"},
    "momo": {"momo.vn", "mservice.com.vn"},
    "zalopay": {"zalopay.vn"},
    "vnpay": {"vnpay.vn"},
    "shopee": {"shopee.vn", "shopee.com", "shp.ee", "shopeemobile.com"},
    "lazada": {"lazada.vn", "lazada.com", "slatic.net"},
    "tiki": {"tiki.vn", "tikicdn.com"},
    "facebook": {"facebook.com", "fb.com", "fb.me", "fbcdn.net", "messenger.com", "facebook.net"},
    "google": {"google.com", "google.com.vn", "googleapis.com", "googleusercontent.com",
               "gstatic.com", "youtube.com", "goo.gl", "g.co"},
    "viettel": {"viettel.vn", "viettel.com.vn", "viettelpost.com.vn", "viettelpay.vn"},
    "vneid": {"vneid.gov.vn"},
    "ghn": {"ghn.vn", "ghn.dev", "giaohangnhanh.vn"},
    "ghtk": {"ghtk.vn", "giaohangtietkiem.vn"},
    "viettelpost": {"viettelpost.com.vn", "viettelpost.vn"},
    "vnpost": {"vnpost.vn"},
    "jtexpress": {"jtexpress.vn"},
    "evn": {"evn.com.vn", "evnhcmc.vn", "evnhanoi.vn", "evncpc.vn", "evnspc.vn", "evnnpc.vn"},
}
ALL_OFFICIAL = set().union(*OFFICIAL_DOMAINS.values())

# Words that phishing hosts bolt onto a brand: "momo-xacthuc", "vcb-capnhat".
LURE_HOST_WORDS = (
    "dangnhap", "login", "signin", "xacthuc", "xacminh", "capnhat", "update", "verify",
    "secure", "account", "taikhoan", "hoantien", "khuyenmai", "nhanqua", "trungthuong",
    "mokhoa", "unlock", "hotro", "support", "baomat", "giaohang", "thanhtoan",
)

# Look-alike substitutions undone before comparing with brand names.
_CONFUSABLES = (("rn", "m"), ("vv", "w"), ("0", "o"), ("1", "l"), ("3", "e"), ("5", "s"), ("@", "a"))


def _deconfuse(label: str) -> str:
    for a, b in _CONFUSABLES:
        label = label.replace(a, b)
    return label


def _decode_idn(label: str) -> str:
    if not label.startswith("xn--"):
        return label
    try:
        return fold(label.encode("ascii").decode("idna"))
    except Exception:
        return label


def _edit_distance(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def brand_matches(host: str, registered: str) -> list[dict]:
    """Brands a non-official host impersonates, and how plainly.

    strong     the brand is a whole word of the host ("momo-xacthuc.vip"), or a
               long brand opens/closes a word ("vietcombank24h")
    lookalike  the host spells the brand with swapped characters
               ("vietcornbank", "faceb00k") or one typo ("vietcombnk")
    weak       the brand only hides inside a longer word ("momoko") — context only
    """
    if registered in ALL_OFFICIAL:
        return []
    segments = [s for s in re.split(r"[.\-]", fold(host)) if s]
    decoded = [_decode_idn(s) for s in segments]
    flat = fold(host).replace("-", "").replace(".", "")
    out: list[dict] = []
    for brand, tokens in BRAND_TOKENS.items():
        if registered in OFFICIAL_DOMAINS.get(brand, set()):
            continue
        kind = None
        for tok in tokens:
            for seg in decoded:
                if seg == tok or (len(tok) >= 6 and (seg.startswith(tok) or seg.endswith(tok))):
                    kind = "strong"
                    break
                if len(tok) >= 5 and seg != tok and (
                    _deconfuse(seg) == tok or (len(tok) >= 7 and _edit_distance(seg, tok) == 1)
                ):
                    kind = kind or "lookalike"
            if kind == "strong":
                break
            if not kind and tok in flat:
                kind = "weak"
        if kind:
            out.append({"brand": brand, "kind": kind})
    return out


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
        findings.append({"code": "SHORTENER", "weight": 30,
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
    lure_words = [w for w in LURE_HOST_WORDS if w in folded_host.replace("-", "").replace(".", "")]
    if lure_words and registered not in ALL_OFFICIAL:
        findings.append({"code": "LURE_WORD_IN_HOST", "weight": 15,
                         "text": "Tên miền chứa từ dẫn dụ (" + ", ".join(lure_words[:3]) + ")."})

    matches = brand_matches(host, registered)
    impersonated = [m["brand"] for m in matches]
    strong = [m["brand"] for m in matches if m["kind"] == "strong"]
    lookalike = [m["brand"] for m in matches if m["kind"] == "lookalike"]
    weak = [m["brand"] for m in matches if m["kind"] == "weak"]
    if strong:
        findings.append({
            "code": "BRAND_IMPERSONATION", "weight": 40, "family": "brand",
            "text": "Tên miền chứa tên thương hiệu (" + ", ".join(strong)
                    + ") nhưng KHÔNG phải tên miền chính thức.",
        })
    if lookalike:
        findings.append({
            "code": "LOOKALIKE_DOMAIN", "weight": 45, "family": "brand",
            "text": "Tên miền viết nhái thương hiệu (" + ", ".join(lookalike)
                    + ") bằng ký tự gần giống — kiểu giả mạo khó nhận ra bằng mắt.",
        })
    if weak and not (strong or lookalike):
        findings.append({
            "code": "BRAND_SUBSTRING", "weight": 20,
            "text": "Tên miền có chứa chuỗi giống tên thương hiệu (" + ", ".join(weak)
                    + "); có thể chỉ là trùng hợp.",
        })
    # A brand named in the PATH of a link that hides its real host (IP, shortener)
    # or lives on an unrelated domain: "103.45.67.89/momo/login.php".
    path = fold(url_info.get("path") or urlsplit(url_info.get("normalized", "")).path or "")
    if not matches and registered not in ALL_OFFICIAL and path:
        path_words = set(re.split(r"[^a-z0-9]+", path))
        named = [b for b, toks in BRAND_TOKENS.items() if any(t in path_words for t in toks)]
        if named:
            impersonated.extend(named)
            findings.append({
                "code": "BRAND_IN_PATH", "weight": 35, "family": "brand",
                "text": "Đường dẫn nhắc tên thương hiệu (" + ", ".join(named)
                        + ") nhưng nằm trên tên miền không chính thức.",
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

    # Two independent kinds of evidence, scored apart so the risk engine can tell
    # "this host pretends to be a bank" from "this host is merely odd-looking".
    brand_points = 0
    if lookalike:
        brand_points = 55
    elif strong:
        brand_points = 45
    elif any(f["code"] == "BRAND_IN_PATH" for f in findings):
        brand_points = 35
    structure = sum(f["weight"] for f in findings if f.get("family") != "brand")
    structure_points = min(60, 25 + structure) if structure >= 25 else (structure if structure >= 15 else 0)

    return IntelResult(
        source="trustlens_heuristics",
        source_name="An Tâm AI · phân tích tên miền",
        status="available",
        verdict=verdict,
        confidence=confidence,
        detail=(
            "Phân tích cấu trúc tên miền do An Tâm AI tự tính. Đây là tín hiệu rủi ro, "
            "không phải bằng chứng URL đã bị báo cáo."
        ),
        evidence={
            "findings": findings,
            "registered_domain": registered,
            "impersonated_brands": impersonated,
            "brand_points": brand_points,
            "structure_points": structure_points,
            "live_check": live or {},
            "checked_at": datetime.now(timezone.utc).isoformat(),
        },
    )
