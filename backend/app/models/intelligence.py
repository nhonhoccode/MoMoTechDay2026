from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base
from app.models.mixins import SoftDelete, Timestamps, UUIDPrimaryKey


class ThreatSource(Base, UUIDPrimaryKey, Timestamps):
    """A registered external/internal evidence provider (PhishTank, URLhaus, community...)."""

    __tablename__ = "threat_sources"

    slug: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    kind: Mapped[str] = mapped_column(String(32), nullable=False, default="url")  # url|phone|mixed
    homepage: Mapped[str] = mapped_column(String(400), nullable=False, default="")
    license_note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    requires_api_key: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # available | unavailable | unconfigured | error
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="unconfigured")
    status_detail: Mapped[str] = mapped_column(Text, nullable=False, default="")
    last_sync_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    record_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class UrlIntelligence(Base, UUIDPrimaryKey, Timestamps, SoftDelete):
    """One row per (normalized url | source) verdict."""

    __tablename__ = "url_intelligence"

    url: Mapped[str] = mapped_column(Text, nullable=False)
    url_sha256: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    host: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    registered_domain: Mapped[str] = mapped_column(String(255), nullable=False, default="", index=True)
    source_slug: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    # phishing | malware | suspicious | clean | unknown
    verdict: Mapped[str] = mapped_column(String(24), nullable=False, default="unknown", index=True)
    threat_type: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    confidence: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # 0-100
    evidence: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    first_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    __table_args__ = (
        UniqueConstraint("url_sha256", "source_slug", name="uq_url_source"),
        Index("ix_url_intel_domain_verdict", "registered_domain", "verdict"),
    )


class PhoneIntelligence(Base, UUIDPrimaryKey, Timestamps, SoftDelete):
    """Aggregated, privacy-preserving view of one phone number.

    The raw number is never stored: we keep an HMAC index plus a masked display form.
    """

    __tablename__ = "phone_intelligence"

    phone_hmac: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    masked_number: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    country_code: Mapped[str] = mapped_column(String(8), nullable=False, default="")
    carrier_hint: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    line_type: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    report_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, index=True)
    verified_report_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    distinct_reporters: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # unreported | new_report | under_review | suspicious | verified_threat | unverified | rejected
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="unreported", index=True)
    community_confidence: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    first_reported_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_reported_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    reports: Mapped[list["PhoneReport"]] = relationship(back_populates="phone", cascade="all, delete-orphan")


class PhoneReport(Base, UUIDPrimaryKey, Timestamps, SoftDelete):
    __tablename__ = "phone_reports"

    phone_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("phone_intelligence.id", ondelete="CASCADE"), index=True
    )
    reporter_id: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    reporter_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    scam_category: Mapped[str] = mapped_column(String(48), nullable=False, default="unknown", index=True)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    description_sha256: Mapped[str] = mapped_column(String(64), nullable=False, default="", index=True)
    # new_report | under_review | suspicious | verified_threat | unverified | rejected
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="new_report", index=True)
    moderation_note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    moderated_by: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    moderated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_duplicate_of: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("phone_reports.id", ondelete="SET NULL"), nullable=True
    )
    trust_weight: Mapped[int] = mapped_column(Integer, nullable=False, default=50)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    phone: Mapped[PhoneIntelligence] = relationship(back_populates="reports")
