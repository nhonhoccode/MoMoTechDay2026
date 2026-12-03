"""Layer 1 - Rule-based signal detection (Vietnamese + English).

Rules NEVER conclude on their own; they emit weighted signals with the exact
span of text that triggered them, so the UI can highlight real evidence.
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from typing import List

from app.services.normalize import fold, normalize_text


@dataclass
class Signal:
    code: str
    label: str
    category: str
    severity: int  # 0-100 contribution weight before aggregation
    matches: List[str] = field(default_factory=list)
    explanation: str = ""

    def dict(self) -> dict:
        return asdict(self)


# An OTP mentioned is not an OTP requested: every bank SMS that DELIVERS a code
# says "OTP". The rule fires only on a request verb near the code, and the code
# itself is matched in its usual disguises ("O.T.P", "o t p", "0TP").
_OTP = r"(?:o[\s.\-_*]*t[\s.\-_*]*p|0tp|ma\s+xac\s+(?:thuc|minh)|ma\s+kich\s+hoat|ma\s+bao\s+mat)"
_ASK = (
    r"(?:doc|gui|cung\s+cap|cho\s+(?:xin|minh|em|toi|anh|chi|chau|ben)|xin|nhap|bao\s+lai"
    r"|dua|chup|chia\s+se|nhan\s+lai|forward|dien|soan)"
)

# code, label(vi), category, severity, patterns (accent-folded, lowercase)
RULES: list[tuple[str, str, str, int, list[str], str]] = [
    (
        "OTP_REQUEST", "Yêu cầu cung cấp mã OTP", "otp_scam", 40,
        [
            rf"\b{_ASK}\b\W+(?:\w+\W+){{0,8}}?{_OTP}",
            rf"{_OTP}\W+(?:\w+\W+){{0,6}}?(?:cho\s+(?:em|anh|chi|minh|toi|nhan\s+vien|ben\s+(?:em|minh|toi))"
            r"|de\s+(?:huy|xac\s+nhan|kich\s+hoat|nhan|hoan|rut))",
            rf"\b{_ASK}\b\W+(?:\w+\W+){{0,4}}?(?:ma\s+)?(?:gom\s+)?\d\s*(?:chu\s+)?so\s+(?:vua|ma|gui|nhan)",
        ],
        "Không tổ chức hợp pháp nào yêu cầu bạn đọc/gửi mã OTP. Đây là dấu hiệu chiếm đoạt tài khoản.",
    ),
    (
        # The script behind most "Mẹ ơi…" messages: a hacked or cloned account of
        # someone you know, a broken phone as the excuse, a new account number.
        "RELATIVE_IMPERSONATION", "Mạo danh người thân / người quen nhờ chuyển tiền",
        "relative_impersonation", 38,
        [
            r"(dien thoai|\bdt\b|\bmay\b|\bsim\b)\s+(cua\s+\w+\s+)?(bi\s+|dang\s+)?(hong|mat|roi|vo|het pin|bi khoa|bi hack)",
            r"(nhan|nhan tin|goi|lien lac)\s+(bang|qua|tu)\s+(zalo|so|may|nick|facebook|fb|tai khoan)\s+(cua\s+)?(ban|nguoi khac|moi|nay)",
            r"\b(so|nick|zalo|facebook)\s+moi\b",
            r"\b(me|bo|ba|ma|anh|chi|em|con|chau|co|chu|bac|di|cau|ong)\s+oi\b[^.?!]{0,80}\b(chuyen|gui)\s+(giup|ho|dum|gium|cho)\s+(con|em|chau|minh|tao|to)\b",
            r"\bcho\s+(con|em|anh|chi|minh|chau)\s+muon\b",
            r"\b(chuyen|gui)\s+(tien\s+)?(vao|qua|sang)\s+(tk|stk|so tai khoan|tai khoan)\s+(nay|ban|nguoi khac|cua ban|moi)\b",
        ],
        "Kẻ gian chiếm hoặc giả tài khoản người quen, viện cớ hỏng điện thoại và đưa số tài khoản lạ. "
        "Hãy gọi lại vào số bạn đã lưu từ trước để xác nhận.",
    ),
    (
        "CREDENTIAL_HARVEST", "Yêu cầu đăng nhập / cung cấp mật khẩu", "banking_phishing", 35,
        [r"dang nhap (ngay|tai|de)", r"mat khau", r"password", r"xac thuc tai khoan",
         r"cap nhat (thong tin|sinh trac)", r"verify your account"],
        "Nội dung dẫn dụ bạn nhập thông tin đăng nhập — kỹ thuật phishing phổ biến nhất.",
    ),
    (
        "ACCOUNT_LOCK_THREAT", "Đe dọa khóa tài khoản", "fear_pressure", 28,
        [r"(se |sap )?(bi )?khoa (tai khoan|the|thue bao)",
         r"(tai khoan|the|thue bao|dich vu)[^.]{0,30}?(se |sap )?bi (khoa|tam khoa|dinh chi|phong toa)",
         r"bi khoa trong \d+", r"tam (khoa|ngung) (tai khoan|dich vu)",
         r"(se bi )?(dung|ngung) giao dich", r"account (will be )?(locked|suspended)",
         r"ngung cung cap dich vu", r"phong toa tai khoan",
         # utility / telecom cut-off threats ("EVN sẽ cắt điện hôm nay…")
         r"(se |sap )?bi (cat|ngat|ngung cap|ngung cung cap) (dien|nuoc|mang|internet|song|sim)",
         r"(tranh|de khong) bi (cat|ngat) (dien|nuoc|mang)",
         r"\bno (tien|cuoc) (dien|nuoc|vien thong|internet|dien thoai)",
         r"(khoa|thu hoi) (sim|so thue bao)"],
        "Gây sợ hãi để bạn hành động vội — thủ đoạn fear-based manipulation.",
    ),
    (
        "URGENCY", "Tạo áp lực thời gian", "urgency", 18,
        [r"trong vong \d+ (phut|gio|ngay)", r"ngay lap tuc", r"khan cap", r"gap",
         r"truoc \d{1,2}h", r"het han hom nay", r"immediately", r"within 24 hours", r"ngay hom nay",
         r"trong hom nay", r"\btrong \d+ ?(h|gio|phut)\b"],
        "Ép thời hạn ngắn để bạn không kịp kiểm chứng.",
    ),
    (
        "AUTHORITY_IMPERSONATION", "Giả danh cơ quan chức năng", "government_impersonation", 38,
        [r"cong an", r"vien kiem sat", r"toa an", r"canh sat", r"bo cong an", r"thue vu",
         r"co quan chuc nang", r"cuc thue", r"so tu phap", r"dinh chi"],
        "Cơ quan nhà nước không làm việc, không yêu cầu chuyển tiền qua điện thoại/tin nhắn.",
    ),
    (
        # Deliberately low weight: naming a bank is normal in legitimate SMS too.
        # It only becomes meaningful alongside a credential / payment / pressure signal,
        # which the risk engine combines separately.
        "BANK_BRAND_MENTION", "Có nhắc tên ngân hàng / ví điện tử", "banking_phishing", 10,
        [r"\b(vietcombank|vcb|techcombank|bidv|vietinbank|agribank|mbbank|acb|sacombank|tpbank|vpbank)\b",
         r"\b(momo|zalopay|viettelpay|vnpay|shopeepay)\b"],
        "Chỉ là ngữ cảnh: tin nhắn hợp lệ của ngân hàng cũng nhắc tên này. Tự nó KHÔNG phải dấu hiệu lừa đảo.",
    ),
    (
        "BANK_ALERT_IMPERSONATION", "Mạo danh thông báo của ngân hàng", "banking_phishing", 26,
        [r"ngan hang (thong bao|canh bao)", r"he thong (ngan hang|bao mat) (ghi nhan|phat hien)",
         r"nhan vien ngan hang", r"trung tam (ho tro|cham soc) khach hang.{0,20}(yeu cau|de nghi)"],
        "Mạo danh thông báo/nhân viên ngân hàng để tạo lòng tin trước khi dẫn dụ.",
    ),
    (
        "MONEY_TRANSFER", "Yêu cầu chuyển tiền / đặt cọc", "payment_request", 36,
        [r"chuyen (tien|khoan)", r"dat coc", r"nop (tien|phi|le phi)", r"thanh toan truoc",
         r"phi (ho so|van chuyen|bao hiem|rut tien)", r"so tai khoan", r"stk\b", r"transfer money",
         r"\bchuyen\s+(giup|ho|dum|gium|gap)\b", r"\b(vao|qua)\s+(tk|stk)\b",
         r"\d+\s*(trieu|tr)\b[^.]{0,20}\b(vao|qua)\s+(tk|stk|tai khoan|so tai khoan)\b",
         r"thanh toan (phi|le phi|ngay)\b",
         r"lien he[^.]{0,40}\d{9,11}[^.]{0,40}(thanh toan|nop|chuyen)"],
        "Yêu cầu chuyển tiền trước là mẫu số chung của hầu hết kịch bản lừa đảo.",
    ),
    (
        "PRIZE_SCAM", "Thông báo trúng thưởng", "prize_scam", 34,
        [r"trung (thuong|giai)", r"qua tang", r"may man", r"giai (nhat|dac biet)",
         r"chuc mung ban da", r"you have won", r"phan thuong"],
        "Trúng thưởng không đăng ký + phải nộp phí nhận giải = lừa đảo điển hình.",
    ),
    (
        "JOB_SCAM", "Tuyển dụng việc nhẹ lương cao", "job_scam", 32,
        [r"viec nhe luong cao", r"lam tai nha", r"thu nhap \d+(-|\s)?\d*(tr|trieu|k)",
         r"tuyen (ctv|cong tac vien|gap)", r"nhiem vu (don hang|tiktok|shopee)",
         r"chot don", r"hoa hong cao", r"khong can kinh nghiem"],
        "Mẫu tuyển CTV làm nhiệm vụ đơn hàng — kịch bản lừa đảo nạp tiền phổ biến.",
    ),
    (
        "INVESTMENT_SCAM", "Mời đầu tư lợi nhuận cao", "investment_scam", 34,
        [r"loi nhuan (cao|khung|\d+%)", r"cam ket (lai|loi nhuan)", r"san (forex|bo|giao dich)",
         r"dau tu (sieu|an toan|x\d)", r"\bx\d+ tai khoan\b", r"crypto (x\d|loi nhuan)"],
        "Cam kết lợi nhuận cố định/cao bất thường là dấu hiệu lừa đảo đầu tư.",
    ),
    (
        "FAKE_ECOMMERCE", "Giao dịch thương mại điện tử đáng ngờ", "fake_ecommerce", 24,
        [r"don hang (cua ban )?(bi|dang) (loi|treo)", r"hoan tien don hang", r"nhan hang khong can",
         r"shipper", r"ma van don (loi|sai)",
         r"giao (hang )?khong thanh cong", r"(cap nhat|xac nhan) (lai )?dia chi( giao hang)?",
         r"(sai|thieu) dia chi", r"phi (giao hang|giao lai|ship|luu kho)"],
        "Mạo danh sàn TMĐT/đơn vị vận chuyển để dẫn dụ nhập thông tin.",
    ),
    (
        "SUSPICIOUS_LINK_CTA", "Giục bấm vào đường dẫn", "suspicious_link", 22,
        [r"bam vao (link|duong dan|day)", r"nhan vao link", r"truy cap link", r"click here",
         r"vui long truy cap", r"link sau"],
        "Kêu gọi bấm link là bước dẫn nạn nhân tới trang giả mạo.",
    ),
    (
        "SHORTENER", "Dùng dịch vụ rút gọn link", "suspicious_link", 20,
        [r"\bbit\.ly\b", r"\btinyurl\b", r"\bgoo\.gl\b", r"\bt\.co\b", r"\bshorturl\b",
         r"\brb\.gy\b", r"\bcutt\.ly\b", r"\bis\.gd\b"],
        "Link rút gọn che giấu tên miền đích thật.",
    ),
    (
        "PERSONAL_DATA", "Yêu cầu thông tin cá nhân nhạy cảm", "data_harvest", 26,
        [r"cccd", r"cmnd", r"can cuoc", r"so the", r"ngay het han the", r"\bcvv\b",
         r"anh chup (the|cccd)", r"sinh trac hoc"],
        "Thu thập giấy tờ/thẻ ngân hàng để chiếm đoạt tài khoản hoặc vay nợ mạo danh.",
    ),
    (
        "CONTACT_OFFPLATFORM", "Chuyển hướng sang Zalo/Telegram", "offplatform", 18,
        [r"\bzalo\b", r"\btelegram\b", r"ket ban zalo", r"lien he zalo", r"nhan tin telegram"],
        "Kéo nạn nhân sang kênh riêng, nơi không có bảo vệ/giám sát.",
    ),
    (
        "SECRECY", "Yêu cầu giữ bí mật", "manipulation", 24,
        [r"khong duoc noi (cho|voi) ai", r"giu bi mat", r"bao mat tuyet doi",
         r"khong thong bao cho nguoi than", r"do not tell"],
        "Cô lập nạn nhân khỏi người có thể cảnh báo họ.",
    ),
]

_COMPILED = [
    (code, label, cat, sev, [re.compile(p) for p in pats], expl)
    for code, label, cat, sev, pats, expl in RULES
]

# Rules whose phrases also appear in WARNINGS ("Tuyệt đối KHÔNG chia sẻ mã OTP",
# "Ngân hàng không bao giờ yêu cầu mật khẩu", "kể cả nhân viên ngân hàng").
# A legitimate bank SMS is full of these; counting them flags the bank itself.
_NEGATABLE = {
    "OTP_REQUEST", "CREDENTIAL_HARVEST", "PERSONAL_DATA", "MONEY_TRANSFER",
    "SUSPICIOUS_LINK_CTA", "BANK_ALERT_IMPERSONATION",
}
_NEGATION = re.compile(r"\b(khong|dung|chua|cam|never|do not|dont|don t|ke ca|ngay ca)\b")
# A negation does not reach past a clause boundary: "không nói cho ai VÀ đọc mã OTP"
# is still a request.
_CLAUSE_BREAK = re.compile(r"[.!?;,:\n]|\b(va|roi|sau do|nhung|hay|vui long|xin|thi)\b")


def _negated(folded: str, start: int) -> bool:
    window = folded[max(0, start - 80):start]
    breaks = list(_CLAUSE_BREAK.finditer(window))
    if breaks:
        window = window[breaks[-1].end():]
    window = " ".join(window.split()[-10:])
    return bool(_NEGATION.search(window))


def detect_signals(text: str) -> List[Signal]:
    folded = fold(text)
    original = normalize_text(text)
    signals: List[Signal] = []
    for code, label, category, severity, patterns, explanation in _COMPILED:
        hits: list[str] = []
        for pattern in patterns:
            for m in pattern.finditer(folded):
                if code in _NEGATABLE and _negated(folded, m.start()):
                    continue
                snippet = _original_span(original, folded, m.start(), m.end())
                if snippet and snippet not in hits:
                    hits.append(snippet)
        if hits:
            signals.append(
                Signal(
                    code=code,
                    label=label,
                    category=category,
                    severity=severity,
                    matches=hits[:5],
                    explanation=explanation,
                )
            )
    signals.sort(key=lambda s: s.severity, reverse=True)
    return signals


def _original_span(original: str, folded: str, start: int, end: int) -> str:
    """fold() is length-preserving for NFC Vietnamese, so offsets map 1:1."""
    if len(original) == len(folded):
        return original[start:end].strip()
    return folded[start:end].strip()


def dominant_category(signals: List[Signal]) -> str:
    if not signals:
        return "unknown"
    scores: dict[str, int] = {}
    for s in signals:
        scores[s.category] = scores.get(s.category, 0) + s.severity
    return max(scores.items(), key=lambda kv: kv[1])[0]
