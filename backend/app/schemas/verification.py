import uuid
from typing import Literal
from pydantic import BaseModel, EmailStr, Field, field_validator
from app.services.normalize import fold
import re


# Questions must not request credentials or identity documents.
def check_question(value: str) -> str:
    value = value.strip()
    if not value or len(value) > 500:
        raise ValueError("Câu hỏi phải có từ 1 đến 500 ký tự.")
    if re.search(r"\bPIN\b", value) or re.search(
        r"\botp\b|ma pin|pin (dang nhap|giao dich|bao mat|xac thuc)|api[_ -]?key|khoa rieng|mat khau|password|cccd|cmnd|can cuoc|so the|cvv|bi mat|secret|ma xac (thuc|minh)",
        fold(value),
    ):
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
