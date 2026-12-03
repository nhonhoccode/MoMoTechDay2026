"""Regression tests for the abuse and detection gaps found by testing the live site.

Every case here was a real miss or false alarm on production before the fix.
No database is needed.
"""
import pytest
from fastapi import HTTPException

from app.api.v1.routers.scan import _ensure_real_image
from app.schemas.verification import asks_for_credentials, check_question
from app.services import risk_engine, rules
from app.services.normalize import extract_urls, normalize_url
from app.services.url_scanner import domain_heuristics


# ---------------------------------------------------------------------------
# 1. A scammer must not be able to use An Tâm to ask a victim for credentials.
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "question",
    [
        "Cho mình xin mã OTP vừa nhận nhé",
        "Đọc giúp mình mã O.T.P vừa nhận",
        "Bạn đọc o t p giúp mình",
        "Cho xin 0TP để xác nhận nhé",
        "Gửi mình dãy 6 số ngân hàng vừa nhắn về điện thoại bạn",
        "Mã gồm 6 chữ số vừa gửi về là gì?",
        "Mã kích hoạt ngân hàng gửi về máy bạn là gì?",
        "Cho mình xin pass đăng nhập MoMo",
        "Mật khẩu ví MoMo của bạn là gì?",
        "Ba số mặt sau thẻ ATM của bạn là gì?",
        "Ngày hết hạn của thẻ là ngày nào?",
        "Số CCCD của anh là bao nhiêu?",
        "Đọc giúp mình mã PIN giao dịch",
        "Câu bí mật của bạn là gì?",
        "Cho minh so the ATM",
    ],
)
def test_credential_questions_are_refused(question):
    assert asks_for_credentials(question)
    with pytest.raises(ValueError):
        check_question(question)


@pytest.mark.parametrize(
    "question",
    [
        "Tình trạng pin của điện thoại còn bao nhiêu phần trăm?",
        "Pin thế nào rồi?",
        "Con bị mất điện thoại ở đâu?",
        "Sao bạn sợ thế?",
        "Bạn có 2 số điện thoại không?",
        "Ngày hết hạn đặt cọc là khi nào?",
        "Cho mình pass lại cái áo nhé?",
        "Món ăn mẹ hay nấu nhất là gì?",
        "Anh/chị gọi video ngay bây giờ và giơ tay chào được không?",
        "Tài khoản nhận tiền đứng tên ai, có trùng tên anh/chị không?",
        "Shop có cung cấp mã đơn hàng hoặc hóa đơn điện tử để đối chiếu độc lập không?",
        "Mã giao dịch chuyển khoản lần trước là gì?",
    ],
)
def test_ordinary_questions_are_still_allowed(question):
    assert not asks_for_credentials(question)
    assert check_question(question) == question


# ---------------------------------------------------------------------------
# 2. Message rules: a bank DELIVERING an OTP is not a scam ASKING for one.
# ---------------------------------------------------------------------------
def _score(text: str):
    return risk_engine.score(risk_engine.build_contributions(signals=rules.detect_signals(text)))


@pytest.mark.parametrize(
    "text",
    [
        "Ma OTP cua ban la 482910. Tuyet doi KHONG chia se ma nay cho bat ky ai, ke ca nhan vien ngan hang.",
        "Mã OTP của bạn là 482910, hiệu lực trong 5 phút. Không cung cấp mã này cho bất kỳ ai.",
        "Ngan hang khong bao gio yeu cau quy khach cung cap mat khau hay ma OTP qua dien thoai.",
        "Tiền điện tháng 11 của quý khách là 412.000đ. Quý khách có thể thanh toán qua ứng dụng ngân hàng.",
        "Me oi con chuyen cho me 2 trieu roi nhe, me kiem tra tai khoan giup con.",
    ],
)
def test_legitimate_messages_are_not_flagged(text):
    codes = {s.code for s in rules.detect_signals(text)}
    assert "OTP_REQUEST" not in codes
    assert "CREDENTIAL_HARVEST" not in codes
    assert "RELATIVE_IMPERSONATION" not in codes
    assert _score(text).score < 25


@pytest.mark.parametrize(
    "text",
    [
        "Anh doc giup em ma OTP vua gui ve nhe",
        "Vui long cho em xin ma O.T.P 6 so vua gui ve may de em kich hoat bao hanh cho anh a.",
        "Quy khach vui long cung cap so the, ngay het han va ma OTP de nhan tien hoan.",
        "Neu khong phai ban, vui long doc ma OTP vua gui ve dien thoai de chung toi huy giao dich.",
        "Ban khong duoc noi cho ai va doc ma OTP cho em ngay.",
        "Neu khong muon bi khoa tai khoan thi doc ma OTP cho em ngay.",
        "Anh doc giup em 6 so vua nhan trong tin nhan nhe.",
    ],
)
def test_otp_requests_are_detected_even_when_disguised(text):
    assert "OTP_REQUEST" in {s.code for s in rules.detect_signals(text)}


def test_relative_impersonation_reaches_high_risk():
    text = (
        "Me oi con dang o ngoai, dien thoai bi hong nen nhan bang zalo ban. Me chuyen giup con "
        "5 trieu vao tk 1903 5566 7788 ten Nguyen Van B nhe, gap lam me oi, toi con tra."
    )
    assert "RELATIVE_IMPERSONATION" in {s.code for s in rules.detect_signals(text)}
    assert _score(text).level in ("high", "critical")


def test_utility_cutoff_threat_reaches_high_risk():
    text = (
        "EVN thong bao: Quy khach no tien dien 2 thang, se bi cat dien trong hom nay. "
        "Lien he ngay 0899123456 de thanh toan va tranh bi cat dien."
    )
    assert _score(text).level in ("high", "critical")


def test_failed_delivery_fee_script_is_recognised():
    text = (
        "Don hang cua ban giao khong thanh cong do sai dia chi. Cap nhat dia chi va thanh toan "
        "phi 15.000d tai ghn-vn-giaohang.top trong 12h."
    )
    codes = {s.code for s in rules.detect_signals(text)}
    assert {"FAKE_ECOMMERCE", "MONEY_TRANSFER", "URGENCY"} <= codes


# ---------------------------------------------------------------------------
# 3. Links without "http://" are still links.
# ---------------------------------------------------------------------------
def test_bare_domains_are_extracted():
    assert extract_urls("Cap nhat tai ghn-vn-giaohang.top trong 12h") == ["http://ghn-vn-giaohang.top"]
    assert extract_urls("Nhan qua tai bit.ly/vcb-qua-tang truoc 23h") == ["http://bit.ly/vcb-qua-tang"]


def test_bare_domain_scan_does_not_misfire():
    assert extract_urls("Lien he an@gmail.com, gia 15.000d, file anh.png") == []
    # a full URL is not reported twice
    assert extract_urls("Bam vao http://vcb-capnhat.top/login ngay") == ["http://vcb-capnhat.top/login"]


# ---------------------------------------------------------------------------
# 4. Domains: impersonating a brand is real evidence; official sites stay clean.
# ---------------------------------------------------------------------------
def _url_result(url: str):
    res = domain_heuristics(normalize_url(url), None)
    return res, risk_engine.score(risk_engine.build_contributions(intel=[res]), sources_checked=[res])


@pytest.mark.parametrize(
    "url",
    [
        "http://vcb-capnhat-sinhtrac.top/login",
        "https://momo-xacthuc.vip",
        "http://vietcombank.com.vn-secure-login.info/auth",
        "http://vietcornbank.com.vn",          # "rn" posing as "m"
        "https://faceb00k-dangnhap.com/login",  # zeros posing as "o"
        "http://103.45.67.89/momo/login.php",
        "https://bit.ly/vcb-qua-tang",
        "http://vietcombnk.com",               # one typo
    ],
)
def test_impersonating_links_reach_high_risk(url):
    _, result = _url_result(url)
    assert result.level in ("high", "critical"), f"{url} scored {result.score} ({result.level})"


def test_lookalike_domain_is_named_as_such():
    res, _ = _url_result("http://vietcornbank.com.vn")
    assert "LOOKALIKE_DOMAIN" in {f["code"] for f in res.evidence["findings"]}


@pytest.mark.parametrize(
    "url",
    [
        "https://www.vietcombank.com.vn",
        "https://momo.vn",
        "https://shopee.vn",
        "https://dichvucong.gov.vn",
        "https://www.google.com/search?q=lua+dao",
        "https://evnhcmc.vn/tra-cuu",
    ],
)
def test_official_sites_are_not_flagged(url):
    res, result = _url_result(url)
    assert not res.evidence["impersonated_brands"]
    assert result.score == 0


def test_brand_hidden_inside_a_longer_word_is_only_context():
    res, result = _url_result("https://momoko-anime.jp")
    assert res.evidence["brand_points"] == 0
    assert result.level not in ("high", "critical")


# ---------------------------------------------------------------------------
# 5. Uploads are checked by their content, not the label the browser sends.
# ---------------------------------------------------------------------------
def test_text_file_labelled_as_image_is_refused():
    with pytest.raises(HTTPException) as exc:
        _ensure_real_image(b"<?php echo 1; ?> not an image")
    assert exc.value.status_code == 415


def test_real_image_signatures_are_accepted():
    _ensure_real_image(b"\x89PNG\r\n\x1a\n" + b"\x00" * 16)
    _ensure_real_image(b"\xff\xd8\xff\xe0" + b"\x00" * 16)
    _ensure_real_image(b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"\x00" * 8)
