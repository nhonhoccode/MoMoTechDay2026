from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base
from app.models.mixins import SoftDelete, Timestamps, UUIDPrimaryKey


class UserReport(Base, UUIDPrimaryKey, Timestamps, SoftDelete):
    """Free-form community report (message / url / phone / other)."""

    __tablename__ = "user_reports"

    reporter_id: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    reporter_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    entity_type: Mapped[str] = mapped_column(String(16), nullable=False, index=True)  # message|url|phone|other
    entity_value: Mapped[str] = mapped_column(Text, nullable=False, default="")
    entity_hash: Mapped[str] = mapped_column(String(64), nullable=False, default="", index=True)
    scam_category: Mapped[str] = mapped_column(String(48), nullable=False, default="unknown", index=True)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    # new_report | under_review | suspicious | verified_threat | unverified | rejected
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="new_report", index=True)
    moderation_note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    moderated_by: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    moderated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duplicate_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_public: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class AuditLog(Base, UUIDPrimaryKey, Timestamps):
    __tablename__ = "audit_logs"

    actor_id: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    actor_role: Mapped[str] = mapped_column(String(20), nullable=False, default="anonymous")
    action: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    entity_type: Mapped[str] = mapped_column(String(48), nullable=False, default="")
    entity_id: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    ip_hash: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    detail: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
