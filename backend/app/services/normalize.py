"""Normalisation + extraction helpers shared by every scanner."""
from __future__ import annotations

import ipaddress
import re
import unicodedata
from typing import List, Optional
from urllib.parse import urlsplit, urlunsplit

import phonenumbers
import tldextract

# tldextract without live PSL fetch (deterministic + offline-safe inside Docker)
_EXTRACT = tldextract.TLDExtract(suffix_list_urls=())

URL_RE = re.compile(
    r"""(?i)\b((?:https?://|www\.)[^\s<>"'()\[\]{}]+[^\s<>"'()\[\]{}.,;:!?])""",
)
PHONE_RE = re.compile(r"(?:(?:\+?84|0)\s?(?:\d[\s.\-]?){8,10}\d)")
BANK_ACCOUNT_RE = re.compile(r"\b\d{8,16}\b")


def strip_accents(text: str) -> str:
    nfkd = unicodedata.normalize("NFD", text)
    return "".join(c for c in nfkd if not unicodedata.combining(c)).replace("đ", "d").replace("Đ", "D")


def normalize_text(text: str) -> str:
    text = unicodedata.normalize("NFC", text or "")
    text = text.replace("​", " ")
    return re.sub(r"[ \t]+", " ", text).strip()


def fold(text: str) -> str:
    """Lowercase + accent-free form, used for keyword matching."""
    return strip_accents(normalize_text(text).lower())


def extract_urls(text: str) -> List[str]:
    out, seen = [], set()
    for match in URL_RE.finditer(text or ""):
        raw = match.group(1)
        if raw.lower().startswith("www."):
            raw = "http://" + raw
        if raw not in seen:
            seen.add(raw)
            out.append(raw)
    return out


def extract_phones(text: str, region: str = "VN") -> List[str]:
    out, seen = [], set()
    for match in phonenumbers.PhoneNumberMatcher(text or "", region):
        e164 = phonenumbers.format_number(match.number, phonenumbers.PhoneNumberFormat.E164)
        if e164 not in seen:
            seen.add(e164)
            out.append(e164)
    if out:
        return out
    # Fallback for numbers glued to punctuation that libphonenumber skips.
    for raw in PHONE_RE.findall(text or ""):
        digits = re.sub(r"\D", "", raw)
        if digits.startswith("0"):
            digits = "84" + digits[1:]
        candidate = "+" + digits
        if 10 <= len(digits) <= 13 and candidate not in seen:
            seen.add(candidate)
            out.append(candidate)
    return out


def normalize_phone(raw: str, region: str = "VN") -> Optional[dict]:
    try:
        parsed = phonenumbers.parse(raw, region)
    except phonenumbers.NumberParseException:
        return None
    if not phonenumbers.is_possible_number(parsed):
        return None
    e164 = phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164)
    national = phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.NATIONAL)
    try:
        from phonenumbers import carrier, geocoder, number_type, PhoneNumberType

        type_map = {
            PhoneNumberType.MOBILE: "mobile",
            PhoneNumberType.FIXED_LINE: "fixed_line",
            PhoneNumberType.FIXED_LINE_OR_MOBILE: "fixed_or_mobile",
            PhoneNumberType.VOIP: "voip",
            PhoneNumberType.TOLL_FREE: "toll_free",
        }
        line_type = type_map.get(number_type(parsed), "unknown")
        carrier_hint = carrier.name_for_number(parsed, "en") or ""
        region_hint = geocoder.description_for_number(parsed, "en") or ""
    except Exception:  # pragma: no cover - metadata is best-effort only
        line_type, carrier_hint, region_hint = "unknown", "", ""

    return {
        "e164": e164,
        "national": national,
        "masked": mask_phone(e164),
        "country_code": f"+{parsed.country_code}",
        "valid": phonenumbers.is_valid_number(parsed),
        "line_type": line_type,
        "carrier_hint": carrier_hint,
        "region_hint": region_hint,
    }


def mask_phone(e164: str) -> str:
    """+84901234567 -> +8490***4567 (never expose a full number publicly)."""
    if len(e164) < 8:
        return "***"
    return f"{e164[:5]}***{e164[-4:]}"


def normalize_url(raw: str) -> Optional[dict]:
    raw = (raw or "").strip()
    if not raw:
        return None
    if not re.match(r"(?i)^[a-z][a-z0-9+.\-]*://", raw):
        raw = "http://" + raw
    parts = urlsplit(raw)
    if parts.scheme not in ("http", "https"):
        return None
    host = (parts.hostname or "").lower().rstrip(".")
    if not host:
        return None
    port = f":{parts.port}" if parts.port and parts.port not in (80, 443) else ""
    path = parts.path or "/"
    normalized = urlunsplit((parts.scheme, host + port, path, parts.query, ""))
    ext = _EXTRACT(host)
    is_ip = False
    try:
        ipaddress.ip_address(host)
        is_ip = True
    except ValueError:
        pass
    # A bare word with no public suffix is not a URL ("khong-phai-url").
    if not is_ip and not ext.suffix:
        return None
    return {
        "input": raw,
        "normalized": normalized,
        "scheme": parts.scheme,
        "host": host,
        "port": parts.port,
        "path": path,
        "query": parts.query,
        "subdomain": ext.subdomain,
        "domain": ext.domain,
        "suffix": ext.suffix,
        "registered_domain": ext.registered_domain or host,
        "is_ip_host": is_ip,
    }
