"""Private verification records; invitation secrets are stored only as hashes."""

from __future__ import annotations
import uuid
from datetime import datetime
from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    Uuid,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column
from app.db.session import Base
from app.models.mixins import UUIDPrimaryKey, Timestamps, SoftDelete


class VerificationSession(Base, UUIDPrimaryKey, Timestamps, SoftDelete):
    __tablename__ = "verification_sessions"
    sender_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id"), index=True
    )
    recipient_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id"), nullable=True, index=True
    )
    recipient_label: Mapped[str] = mapped_column(String(120))
    amount_vnd: Mapped[int] = mapped_column(BigInteger)
    purpose: Mapped[str] = mapped_column(Text)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=10)
    status: Mapped[str] = mapped_column(String(24), default="DRAFT", index=True)
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    version: Mapped[int] = mapped_column(Integer, default=1)
    chat_sequence: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    questions: Mapped[list] = mapped_column(JSON, default=list)
    counter_questions: Mapped[list] = mapped_column(JSON, default=list)
    responses: Mapped[dict] = mapped_column(JSON, default=dict)
    two_way: Mapped[bool] = mapped_column(Boolean, default=False)
    analysis: Mapped[dict] = mapped_column(JSON, default=dict)
    analysis_error: Mapped[str] = mapped_column(String(300), default="")
    analysis_running: Mapped[bool] = mapped_column(Boolean, default=False)
    analysis_started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    analysis_attempts: Mapped[int] = mapped_column(Integer, default=0)
    decided_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    decided_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    participant_confirmations: Mapped[dict] = mapped_column(
        JSON, default=dict, server_default="{}"
    )
    decision_context: Mapped[dict] = mapped_column(
        JSON, default=dict, server_default="{}"
    )
    remember_related: Mapped[bool] = mapped_column(Boolean, default=False)


class Invitation(Base, UUIDPrimaryKey, Timestamps):
    __tablename__ = "verification_invitations"
    session_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("verification_sessions.id", ondelete="CASCADE"), index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    guest_hash: Mapped[str | None] = mapped_column(
        String(64), nullable=True, unique=True
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    redeemed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    intended_recipient_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)


class VerificationEvent(Base, UUIDPrimaryKey, Timestamps):
    __tablename__ = "verification_events"
    session_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("verification_sessions.id", ondelete="CASCADE"), index=True
    )
    actor_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    actor_role: Mapped[str] = mapped_column(String(16))
    action: Mapped[str] = mapped_column(String(48))
    detail: Mapped[dict] = mapped_column(JSON, default=dict)


class ChatMessage(Base, UUIDPrimaryKey, Timestamps):
    __tablename__ = "verification_messages"
    __table_args__ = (
        UniqueConstraint("session_id", "sequence", name="uq_room_message_sequence"),
        UniqueConstraint(
            "session_id",
            "sender_role",
            "client_message_id",
            name="uq_room_client_message",
        ),
    )
    session_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("verification_sessions.id", ondelete="CASCADE"), index=True
    )
    sequence: Mapped[int] = mapped_column(Integer)
    sender_role: Mapped[str] = mapped_column(String(16))
    sender_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id"), nullable=True
    )
    client_message_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    content: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(String(20), default="text", server_default="text")
    question_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("verification_questions.id", ondelete="SET NULL"),
        nullable=True,
    )
    details: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")


class VerificationQuestion(Base, UUIDPrimaryKey, Timestamps):
    __tablename__ = "verification_questions"
    __table_args__ = (
        UniqueConstraint(
            "session_id",
            "asker_role",
            "client_question_id",
            name="uq_verification_question_client",
        ),
    )
    session_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("verification_sessions.id", ondelete="CASCADE"), index=True
    )
    asker_role: Mapped[str] = mapped_column(String(16))
    client_question_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    question: Mapped[str] = mapped_column(Text)
    answer: Mapped[str | None] = mapped_column(Text, nullable=True)
    answer_revision: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    answered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    review_status: Mapped[str] = mapped_column(
        String(24), default="unanswered", server_default="unanswered"
    )
    review_note: Mapped[str] = mapped_column(String(500), default="", server_default="")
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
