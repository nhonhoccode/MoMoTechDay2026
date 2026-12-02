from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel, EmailStr, Field, field_validator


class MessageScanRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=20000,
                         description="Nội dung tin nhắn / email / bài đăng cần kiểm tra.")
    deep_url_check: bool = Field(default=False, description="Có kiểm tra trực tiếp các URL trong nội dung không.")

    @field_validator("content")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Nội dung không được để trống.")
        return v


class UrlScanRequest(BaseModel):
    url: str = Field(..., min_length=4, max_length=2000)
    deep: bool = Field(default=False, description="Theo dấu chuyển hướng trong môi trường an toàn.")


class PhoneScanRequest(BaseModel):
    phone: str = Field(..., min_length=6, max_length=24)


class ReportCreate(BaseModel):
    entity_type: str = Field(..., pattern="^(message|url|phone|other)$")
    entity_value: str = Field(..., min_length=1, max_length=4000)
    scam_category: str = Field(default="unknown", max_length=48)
    description: str = Field(default="", max_length=4000)


class ReportModeration(BaseModel):
    status: str = Field(..., pattern="^(new_report|under_review|suspicious|verified_threat|unverified|rejected)$")
    moderation_note: str = Field(default="", max_length=2000)
    is_public: Optional[bool] = None


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    display_name: str = Field(default="", max_length=120)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: dict[str, Any]


class ErrorResponse(BaseModel):
    detail: str
