import uuid
from typing import Literal
from pydantic import BaseModel, EmailStr, Field, field_validator
from app.services.normalize import fold, normalize_text
import re


# Abuse guard, not a style rule: a scammer can create a session as the "sender"
# and push a question to a victim under An Tâm's name. Matching runs on a
# normalised form that undoes the usual evasions ("O.T.P", "o t p", "0TP").
_LEET = str.maketrans({"0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s"})

_CREDENTIAL_PATTERNS = re.compile(
    "|".join(
        [
            r"\botp\b",
            # "pin" alone is a phone battery; only the security senses count
            r"\bpin\s*(code|dang nhap|giao dich|bao mat|xac thuc|atm|ngan hang|smart ?otp)\b",
            r"\bma\s*pin\b",
            # one-time codes described without the word "OTP"
            r"\bma\s*(xac\s*(thuc|minh|nhan\s*(dang nhap|ngan hang|tai khoan))|kich\s*hoat|bao\s*mat|dang\s*nhap)\b",
            r"\b(\d|sau|bon|tam)\s*(chu\s*)?so\s+(vua|ma|ngan hang|gui|nhan|trong tin|o tin)\b",
            r"\bday\s*so\b.{0,40}\b(vua|nhan|gui|tin nhan|sms)\b",
            # passwords ("pass lai do" = reselling, not a password)
            r"mat\s*khau|password|passcode|\bpw\b",
            r"\bpass\s*(word|dang nhap|vi|tai khoan|app|momo|ngan hang|banking|internet banking|ib|zalo|facebook|fb|email|mail|wifi)\b",
            r"\b(xin|gui|cho|doc|cung cap|nhap|dua)\s+(\w+\s+){0,2}pass\b(?!\s*(lai|do|hang|ao|quan|may|xe|sach|ve)\b)",
            r"\bten\s*dang\s*nhap\b|\busername\b",
            # card data
            r"\bcvv\b|\bcvc\b|\bngay\s*het\s*han\s*(cua\s*)?the\b",
            r"\b(ba|3)\s*so\s*(mat\s*sau|cuoi\s*cua\s*the|o\s*mat\s*sau|phia\s*sau)\b|\bmat\s*sau\s*(cua\s*)?the\b",
            # identity documents
            r"\bcccd\b|\bcmnd\b|can\s*cuoc|ho\s*chieu|giay\s*to\s*tuy\s*than|dinh\s*danh\s*dien\s*tu",
            # secrets / keys ("bí mật" is checked with accents: unaccented it is also "bị mất")
            r"api[_ -]?key|khoa\s*rieng|private\s*key|seed\s*phrase|cum\s*tu\s*khoi\s*phuc|secret",
        ]
    )
)


def _normalise_for_screening(value: str) -> str:
    text = fold(value)
    # punctuation and symbols become spaces: "o.t.p" -> "o t p"
    text = re.sub(r"[^a-z0-9@$\s]+", " ", text)
    tokens = text.split()
    # leetspeak only inside tokens that mix letters and digits: "0tp" -> "otp"
    tokens = [
        t.translate(_LEET) if re.search(r"[a-z]", t) and re.search(r"[0-9@$]", t) else t
        for t in tokens
    ]
    # glue runs of single characters back together: "o t p" -> "otp"
    out: list[str] = []
    run = ""
    for t in tokens:
        if len(t) == 1 and t.isalpha():
            run += t
            continue
        if run:
            out.append(run)
            run = ""
        out.append(t)
    if run:
        out.append(run)
    return " ".join(out)


def asks_for_credentials(value: str) -> bool:
    """True when the text asks for an OTP, password, card data, ID papers or a secret."""
    if re.search(r"\bPIN\b", value):
        return True
    lowered = normalize_text(value).lower()
    screened = _normalise_for_screening(value)
    # Some phrases collide once accents are stripped ("số thẻ" / "sợ thế",
    # "bí mật" / "bị mất"). Typed with accents, match them exactly; typed
    # without, the folded form is all there is.
    has_accents = fold(value) != lowered
    if has_accents:
        if re.search(r"số\s*thẻ|bí\s*mật", lowered):
            return True
    elif re.search(r"\bso\s*the\b|\bbi\s*mat\b", screened):
        return True
    return bool(_CREDENTIAL_PATTERNS.search(screened))


# Free prose needs a different test than a verification question does.
#
# `asks_for_credentials` refuses any mention of a credential, which is right for
# a question (a verification question has no reason to name an OTP at all) and
# wrong for an assistant reply, whose main job is to say "ngân hàng không bao
# giờ hỏi mã OTP". Screening replies with that rule blocks the advice itself.
#
# So a reply is judged on DIRECTION instead: it is refused only when the
# credential is demanded *for the speaker* ("đọc mã OTP cho em", "gửi mật khẩu
# cho tôi"). Advice that attributes the demand to someone else ("kẻ gian thường
# yêu cầu CCCD") or negates it keeps its natural wording.
_SOLICIT_CRED = (
    r"(?:otp|ma\s*xac\s*(?:thuc|minh)|ma\s*kich\s*hoat|mat\s*khau|password"
    r"|cccd|cmnd|can\s*cuoc|\bcvv\b|so\s*the|ma\s*pin)"
)
_SOLICIT_ASK = r"(?:doc|gui|cung\s*cap|cho\s*xin|xin|nhap|dua|chup|chia\s*se|bao|forward)"
_SOLICIT_ME = r"(?:cho\s*(?:em|toi|minh|anh|chi|ben\s*(?:em|minh))|de\s*(?:em|toi|minh)\b)"

_SOLICIT_PATTERNS = re.compile(
    rf"{_SOLICIT_ASK}\W+(?:\w+\W+){{0,4}}?{_SOLICIT_CRED}\W+(?:\w+\W+){{0,6}}?{_SOLICIT_ME}"
    rf"|{_SOLICIT_ME}\W+(?:\w+\W+){{0,3}}?{_SOLICIT_CRED}"
    rf"|{_SOLICIT_ASK}\W+(?:\w+\W+){{0,2}}?{_SOLICIT_ME}\W+(?:\w+\W+){{0,3}}?{_SOLICIT_CRED}"
)


def solicits_credentials(value: str) -> bool:
    """True when prose demands a credential *for the speaker*.

    Defence in depth behind the system prompt, not a sole control: it is a
    lexical rule over a small corpus (see tests/test_assistant_stream.py) and
    cannot catch every phrasing.
    """
    return bool(_SOLICIT_PATTERNS.search(fold(value or "")))


def check_question(value: str) -> str:
    value = value.strip()
    if not value or len(value) > 500:
        raise ValueError("Câu hỏi phải có từ 1 đến 500 ký tự.")
    if asks_for_credentials(value):
        raise ValueError(
            "Không dùng OTP, mật khẩu, giấy tờ, thông tin thẻ hoặc bí mật làm câu hỏi."
        )
    return value


class SessionCreate(BaseModel):
    recipient_label: str = Field(min_length=1, max_length=120)
    recipient_email: str | None = Field(default=None, max_length=255)
    amount_vnd: int = Field(gt=0, le=100_000_000_000, strict=True)
    purpose: str = Field(min_length=3, max_length=2000)
    duration_minutes: int = Field(default=10, ge=1, le=1440)
    questions: list[str] = Field(default_factory=list, max_length=5)
    two_way: bool = False
    remember_related: bool = False

    @field_validator("questions")
    @classmethod
    def validate_questions(cls, values):
        return [check_question(v) for v in values]

    @field_validator("recipient_label", "purpose")
    @classmethod
    def nonblank(cls, v):
        if not v.strip():
            raise ValueError("Không được để trống.")
        return v.strip()


class ResponseCreate(BaseModel):
    answers: list[str] = Field(min_length=1, max_length=5)
    counter_questions: list[str] = Field(default_factory=list, max_length=5)

    @field_validator("answers")
    @classmethod
    def validate_answers(cls, values):
        if any(not v.strip() or len(v) > 2000 for v in values):
            raise ValueError("Mỗi câu trả lời phải có từ 1 đến 2000 ký tự.")
        return [v.strip() for v in values]

    @field_validator("counter_questions")
    @classmethod
    def validate_questions(cls, values):
        return [check_question(v) for v in values]


class RedeemRequest(BaseModel):
    token: str = Field(min_length=32, max_length=200)


class DecisionRequest(BaseModel):
    decision: Literal["APPROVED", "REJECTED"]
    expected_version: int | None = Field(default=None, ge=1)
    acknowledge_incomplete: bool = False
    human_confirmed: bool = False
    note: str = Field(default="", max_length=500)


class QuestionRequest(BaseModel):
    purpose: str = Field(min_length=3, max_length=2000)
    # Optional: the sender's declared relationship, so suggestions can target
    # knowledge only those two people share. Inferred from `purpose` if absent.
    relation: Literal["gia_dinh", "ban_be", "khach_hang", "nguoi_la"] | None = None
    # Bumped each time the sender presses "Đổi gợi ý", so the template bank
    # rotates instead of returning the same three questions forever.
    variant: int = Field(default=0, ge=0, le=1000)


class RecipientLookup(BaseModel):
    email: EmailStr = Field(max_length=255)


class Evidence(BaseModel):
    quote: str = Field(min_length=1, max_length=2000)
    source: str = Field(min_length=1, max_length=100)


class Assessment(BaseModel):
    risk_level: Literal["low", "suspicious", "high", "insufficient"]
    summary_vi: str = Field(min_length=1, max_length=2000)
    contradictions: list[str] = Field(max_length=10)
    evidence: list[Evidence] = Field(max_length=15)
    unverified_claims: list[str] = Field(max_length=10)
    action_guidance: list[str] = Field(min_length=1, max_length=3)
    limitations: list[str] = Field(min_length=1, max_length=10)


class Questions(BaseModel):
    questions: list[str] = Field(min_length=1, max_length=5)

    @field_validator("questions")
    @classmethod
    def validate_questions(cls, values):
        return [check_question(v) for v in values]


class ChatMessageCreate(BaseModel):
    client_message_id: uuid.UUID
    content: str = Field(min_length=1, max_length=2000)

    @field_validator("content")
    @classmethod
    def nonblank(cls, value):
        if not value.strip():
            raise ValueError("Tin nhắn không được để trống.")
        return value.strip()


class VerificationQuestionCreate(BaseModel):
    client_question_id: uuid.UUID
    question: str = Field(min_length=1, max_length=500)

    @field_validator("question")
    @classmethod
    def question_safe(cls, value):
        return check_question(value)


class VerificationAnswerCreate(BaseModel):
    client_message_id: uuid.UUID
    answer: str = Field(min_length=1, max_length=2000)
    expected_answer_revision: int = Field(ge=0)

    @field_validator("answer")
    @classmethod
    def nonblank(cls, value):
        if not value.strip():
            raise ValueError("Hãy nhập câu trả lời.")
        return value.strip()


class VerificationAnswerReview(BaseModel):
    client_message_id: uuid.UUID
    status: Literal["accepted", "needs_clarification"]
    expected_answer_revision: int = Field(ge=1)
    note: str = Field(default="", max_length=500)


class TransactionConfirmation(BaseModel):
    client_message_id: uuid.UUID
    confirmed: bool
