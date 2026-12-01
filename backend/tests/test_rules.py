"""Unit tests that need no database."""
from app.services import rules
from app.services.normalize import extract_phones, extract_urls, mask_phone, normalize_url
from app.services.url_scanner import domain_heuristics, is_public_ip


def test_bank_phishing_signals():
    text = ("TB: Tai khoan Vietcombank cua Quy khach se bi khoa trong 24h. "
            "Vui long dang nhap tai http://vcb-capnhat.top de xac thuc ngay.")
    codes = {s.code for s in rules.detect_signals(text)}
    assert "BANK_BRAND_MENTION" in codes
    assert "ACCOUNT_LOCK_THREAT" in codes
    assert "CREDENTIAL_HARVEST" in codes


def test_otp_signal():
    codes = {s.code for s in rules.detect_signals("Anh doc giup em ma OTP vua gui ve nhe")}
    assert "OTP_REQUEST" in codes


def test_legitimate_bank_sms_only_triggers_the_weak_context_signal():
    """A real balance-notification SMS must not be scored as a scam."""
    text = "Vietcombank: TK 0071 +2,500,000VND luc 09:12. So du 8,420,000VND. Noi dung: LUONG THANG 11."
    signals = rules.detect_signals(text)
    codes = {s.code for s in signals}
    assert "OTP_REQUEST" not in codes
    assert "MONEY_TRANSFER" not in codes
    assert "CREDENTIAL_HARVEST" not in codes
    # Naming the bank is context only, and must stay cheap.
    assert codes <= {"BANK_BRAND_MENTION"}
    assert all(s.severity <= 10 for s in signals)


def test_url_extraction_and_normalisation():
    urls = extract_urls("Bam vao http://vcb-capnhat.top/login ngay hom nay")
    assert urls == ["http://vcb-capnhat.top/login"]
    info = normalize_url(urls[0])
    assert info["host"] == "vcb-capnhat.top"
    assert info["registered_domain"] == "vcb-capnhat.top"


def test_phone_extraction_and_masking():
    phones = extract_phones("Lien he 0905123456 de duoc ho tro")
    assert phones and phones[0].startswith("+84")
    assert mask_phone("+84901234567") == "+8490***4567"


def test_ssrf_guard_rejects_private_ranges():
    assert not is_public_ip("127.0.0.1")
    assert not is_public_ip("169.254.169.254")   # cloud metadata
    assert not is_public_ip("10.0.0.5")
    assert not is_public_ip("192.168.1.1")
    assert is_public_ip("8.8.8.8")


def test_brand_impersonation_heuristic():
    info = normalize_url("http://vietcombank-capnhat.top/login")
    res = domain_heuristics(info, None)
    codes = {f["code"] for f in res.evidence["findings"]}
    assert "BRAND_IMPERSONATION" in codes
    assert res.verdict == "suspicious"


def test_official_domain_is_not_flagged_as_impersonation():
    info = normalize_url("https://www.vietcombank.com.vn/")
    res = domain_heuristics(info, None)
    codes = {f["code"] for f in res.evidence["findings"]}
    assert "BRAND_IMPERSONATION" not in codes


def test_bare_word_is_not_accepted_as_a_url():
    assert normalize_url("khong-phai-url") is None
    assert normalize_url("ftp://example.com") is None     # chỉ http/https
    assert normalize_url("http://192.168.1.1/x") is not None   # IP vẫn hợp lệ về cú pháp
