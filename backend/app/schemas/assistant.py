from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.verification import check_question


class AssistantMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=3000)

    @field_validator("content")
    @classmethod
    def nonblank(cls, value):
        if not value.strip():
            raise ValueError("Hãy nhập nội dung muốn hỏi.")
        return value.strip()


class AssistantRequest(BaseModel):
    messages: list[AssistantMessage] = Field(min_length=1, max_length=16)

    @model_validator(mode="after")
    def bounded_conversation(self):
        if self.messages[-1].role != "user":
            raise ValueError("Tin nhắn cuối phải là câu hỏi của bạn.")
        if sum(len(m.content) for m in self.messages) > 12000:
            raise ValueError("Cuộc trò chuyện đã dài. Hãy bắt đầu chủ đề mới.")
        return self


class AssistantAnswer(BaseModel):
    reply: str = Field(min_length=1, max_length=3000)
    suggested_questions: list[str] = Field(default_factory=list, max_length=3)
    action_guidance: list[str] = Field(default_factory=list, max_length=3)
    source_ids: list[str] = Field(default_factory=list, max_length=3)

    @field_validator("suggested_questions")
    @classmethod
    def safe_questions(cls, values):
        return list(dict.fromkeys(check_question(v) for v in values))
