from __future__ import annotations

import uuid
from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base
from app.models.mixins import SoftDelete, Timestamps, UUIDPrimaryKey

EMBEDDING_DIM = 256


class MessageSample(Base, UUIDPrimaryKey, Timestamps, SoftDelete):
    """Labelled corpus used to train / evaluate the Vietnamese scam classifier."""

    __tablename__ = "message_samples"

    content: Mapped[str] = mapped_column(Text, nullable=False)
    content_sha256: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    label: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    language: Mapped[str] = mapped_column(String(8), nullable=False, default="vi")
    # curated_synthetic | public_dataset | community_report | user_submitted
    source: Mapped[str] = mapped_column(String(48), nullable=False, default="curated_synthetic")
    source_licence: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    confidence: Mapped[int] = mapped_column(Integer, nullable=False, default=100)
    split: Mapped[str] = mapped_column(String(12), nullable=False, default="train")  # train|test
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class ScanHistory(Base, UUIDPrimaryKey, Timestamps, SoftDelete):
    __tablename__ = "scan_history"

    user_id: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    session_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False, default="", index=True)
    scan_type: Mapped[str] = mapped_column(String(16), nullable=False, index=True)  # message|url|phone|image
    input_preview: Mapped[str] = mapped_column(String(280), nullable=False, default="")
    input_sha256: Mapped[str] = mapped_column(String(64), nullable=False, default="", index=True)
    risk_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0, index=True)
    risk_level: Mapped[str] = mapped_column(String(24), nullable=False, default="unknown", index=True)
    category: Mapped[str] = mapped_column(String(48), nullable=False, default="unknown", index=True)
    evidence_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    duration_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    __table_args__ = (Index("ix_scan_history_created_type", "created_at", "scan_type"),)


class AiAnalysis(Base, UUIDPrimaryKey, Timestamps, SoftDelete):
    """Full analysis payload for one scan (signals, scoring breakdown, LLM output)."""

    __tablename__ = "ai_analysis"

    scan_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("scan_history.id", ondelete="CASCADE"), index=True
    )
    scan_type: Mapped[str] = mapped_column(String(16), nullable=False)
    normalized_input: Mapped[str] = mapped_column(Text, nullable=False, default="")
    rule_signals: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    ml_result: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    intel_results: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    score_breakdown: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    risk_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    risk_level: Mapped[str] = mapped_column(String(24), nullable=False, default="unknown")
    model_confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    evidence_sufficiency: Mapped[str] = mapped_column(String(32), nullable=False, default="insufficient")
    llm_provider: Mapped[str] = mapped_column(String(32), nullable=False, default="template")
    llm_explanation: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    embedding: Mapped[list[float] | None] = mapped_column(Vector(EMBEDDING_DIM), nullable=True)
    campaign_id: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("scam_campaigns.id", ondelete="SET NULL"), nullable=True, index=True
    )


class ImageAnalysis(Base, UUIDPrimaryKey, Timestamps, SoftDelete):
    __tablename__ = "image_analysis"

    scan_id: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("scan_history.id", ondelete="CASCADE"), nullable=True, index=True
    )
    file_name: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    mime_type: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    file_size: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    file_sha256: Mapped[str] = mapped_column(String(64), nullable=False, default="", index=True)
    ocr_engine: Mapped[str] = mapped_column(String(48), nullable=False, default="tesseract")
    ocr_language: Mapped[str] = mapped_column(String(16), nullable=False, default="vie+eng")
    ocr_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    ocr_confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    extracted_urls: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    extracted_phones: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    ocr_status: Mapped[str] = mapped_column(String(24), nullable=False, default="ok")
    retained_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
