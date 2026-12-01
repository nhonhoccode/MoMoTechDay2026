from __future__ import annotations

import uuid
from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base
from app.models.analysis import EMBEDDING_DIM
from app.models.mixins import SoftDelete, Timestamps, UUIDPrimaryKey


class ScamCampaign(Base, UUIDPrimaryKey, Timestamps, SoftDelete):
    __tablename__ = "scam_campaigns"

    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    scam_category: Mapped[str] = mapped_column(String(48), nullable=False, default="unknown", index=True)
    summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    centroid: Mapped[list[float] | None] = mapped_column(Vector(EMBEDDING_DIM), nullable=True)
    member_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, index=True)
    # low | medium | high  (never stated as a probability)
    confidence_level: Mapped[str] = mapped_column(String(16), nullable=False, default="low")
    evidence: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    first_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    entities: Mapped[list["CampaignEntity"]] = relationship(
        back_populates="campaign", cascade="all, delete-orphan"
    )


class CampaignEntity(Base, UUIDPrimaryKey, Timestamps, SoftDelete):
    """Link between a campaign and an observed entity, always carrying its evidence."""

    __tablename__ = "campaign_entities"

    campaign_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("scam_campaigns.id", ondelete="CASCADE"), index=True
    )
    entity_type: Mapped[str] = mapped_column(String(16), nullable=False, index=True)  # message|url|phone|domain
    entity_value: Mapped[str] = mapped_column(Text, nullable=False, default="")
    entity_hash: Mapped[str] = mapped_column(String(64), nullable=False, default="", index=True)
    display_value: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    similarity: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # 0-100
    evidence: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    linked_scan_id: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("scan_history.id", ondelete="SET NULL"), nullable=True
    )
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    campaign: Mapped[ScamCampaign] = relationship(back_populates="entities")

    __table_args__ = (
        UniqueConstraint("campaign_id", "entity_type", "entity_hash", name="uq_campaign_entity"),
    )
