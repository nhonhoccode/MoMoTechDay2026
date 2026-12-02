"""Scam Campaign Intelligence.

Links an analysed item to a campaign ONLY when there is concrete evidence:
  * cosine similarity of the lexical embedding above a threshold (pgvector), AND
  * a shared concrete entity (same registered domain / same phone / same
    scam category) or similarity high enough to stand alone.

Co-occurrence alone never creates a link, and the stored evidence records
exactly why the link was made so a moderator can audit it.
"""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone

from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.core.security import content_sha256
from app.models.analysis import AiAnalysis, EMBEDDING_DIM
from app.models.campaign import CampaignEntity, ScamCampaign
from app.services.ml_classifier import LABEL_VI

log = logging.getLogger(__name__)

# Cosine distance thresholds (pgvector `<=>` returns distance = 1 - cosine).
STRONG_MATCH = 0.18   # near-identical wording -> link on its own
WEAK_MATCH = 0.35     # similar wording -> needs a shared entity too
MIN_MEMBERS_FOR_CONFIDENCE = {"low": 2, "medium": 4, "high": 8}


def _confidence(member_count: int, distinct_entities: int) -> str:
    if member_count >= MIN_MEMBERS_FOR_CONFIDENCE["high"] and distinct_entities >= 3:
        return "high"
    if member_count >= MIN_MEMBERS_FOR_CONFIDENCE["medium"]:
        return "medium"
    return "low"


def _next_code(db: Session) -> str:
    n = db.query(func.count(ScamCampaign.id)).scalar() or 0
    return f"CMP-{n + 1:04d}"


def assign(
    db: Session,
    *,
    analysis: AiAnalysis,
    embedding: list[float] | None,
    category: str,
    entities: list[dict],
    risk_score: int,
) -> dict | None:
    """Attach `analysis` to a campaign when evidence supports it."""
    if embedding is None or len(embedding) != EMBEDDING_DIM:
        return None
    if risk_score < 40:
        return None  # low-risk items do not seed campaigns

    vec = "[" + ",".join(f"{x:.6f}" for x in embedding) + "]"
    rows = db.execute(
        text(
            """
            SELECT c.id, c.code, c.name, c.scam_category, c.member_count,
                   (c.centroid <=> CAST(:vec AS vector)) AS distance
            FROM scam_campaigns c
            WHERE c.centroid IS NOT NULL AND c.deleted_at IS NULL
            ORDER BY distance ASC
            LIMIT 5
            """
        ),
        {"vec": vec},
    ).mappings().all()

    entity_hashes = {content_sha256(f"{e['type']}:{e['value']}") for e in entities}
    chosen = None
    reason = ""
    for row in rows:
        distance = float(row["distance"])
        if distance <= STRONG_MATCH:
            chosen, reason = row, f"Độ tương đồng nội dung rất cao (cosine distance {distance:.3f})."
            break
        if distance <= WEAK_MATCH:
            shared = db.execute(
                text(
                    """SELECT entity_hash FROM campaign_entities
                       WHERE campaign_id = :cid AND deleted_at IS NULL"""
                ),
                {"cid": row["id"]},
            ).scalars().all()
            overlap = entity_hashes & set(shared)
            if overlap:
                chosen = row
                reason = (
                    f"Nội dung tương đồng (cosine distance {distance:.3f}) VÀ dùng chung "
                    f"{len(overlap)} thực thể đã ghi nhận trong chiến dịch."
                )
                break
            if row["scam_category"] == category and distance <= 0.25:
                chosen = row
                reason = (
                    f"Nội dung tương đồng (cosine distance {distance:.3f}) và cùng loại hình "
                    f"lừa đảo '{category}'."
                )
                break

    now = datetime.now(timezone.utc)
    if chosen is None:
        campaign = ScamCampaign(
            code=_next_code(db),
            name=f"{LABEL_VI.get(category, category)} – mẫu mới",
            scam_category=category,
            summary="Chiến dịch được khởi tạo từ một mẫu có điểm rủi ro cao. Cần thêm mẫu để tăng độ tin cậy.",
            centroid=embedding,
            member_count=1,
            confidence_level="low",
            evidence={"seeded_by": str(analysis.id), "seed_reason": "Mẫu đầu tiên của cụm."},
            first_seen=now,
            last_seen=now,
        )
        db.add(campaign)
        db.commit()
        db.refresh(campaign)
        reason = "Khởi tạo chiến dịch mới (chưa đủ mẫu để kết luận)."
    else:
        campaign = db.query(ScamCampaign).filter(ScamCampaign.id == chosen["id"]).first()
        old_n = max(1, campaign.member_count)
        old_c = list(campaign.centroid) if campaign.centroid is not None else embedding
        campaign.centroid = [
            (old_c[i] * old_n + embedding[i]) / (old_n + 1) for i in range(EMBEDDING_DIM)
        ]
        campaign.member_count = old_n + 1
        campaign.last_seen = now

    for e in entities:
        h = content_sha256(f"{e['type']}:{e['value']}")
        existing = (
            db.query(CampaignEntity)
            .filter(
                CampaignEntity.campaign_id == campaign.id,
                CampaignEntity.entity_type == e["type"],
                CampaignEntity.entity_hash == h,
            )
            .first()
        )
        if existing:
            existing.evidence = {**(existing.evidence or {}), "last_seen": now.isoformat()}
            continue
        db.add(
            CampaignEntity(
                campaign_id=campaign.id,
                entity_type=e["type"],
                entity_value=e["value"][:2000],
                entity_hash=h,
                display_value=e.get("display", e["value"])[:255],
                similarity=e.get("similarity", 0),
                evidence={"reason": reason, "first_seen": now.isoformat(), "source_scan": str(analysis.scan_id)},
                linked_scan_id=analysis.scan_id,
            )
        )
    db.commit()

    distinct_entities = (
        db.query(func.count(func.distinct(CampaignEntity.entity_hash)))
        .filter(CampaignEntity.campaign_id == campaign.id)
        .scalar()
        or 0
    )
    campaign.confidence_level = _confidence(campaign.member_count, distinct_entities)
    analysis.campaign_id = campaign.id
    db.commit()

    return {
        "campaign_id": str(campaign.id),
        "code": campaign.code,
        "name": campaign.name,
        "scam_category": campaign.scam_category,
        "member_count": campaign.member_count,
        "confidence_level": campaign.confidence_level,
        "reason": reason,
        "caveat": (
            "Liên kết chiến dịch dựa trên mức độ tương đồng nội dung và thực thể dùng chung. "
            "Đây là giả thuyết điều tra, không phải kết luận về danh tính người đứng sau."
        ),
    }


def similar_samples(db: Session, embedding: list[float], limit: int = 5, exclude_id=None, user_id=None) -> list[dict]:
    if embedding is None or user_id is None:
        return []
    vec = "[" + ",".join(f"{x:.6f}" for x in embedding) + "]"
    rows = db.execute(
        text(
            """
            SELECT a.id, a.scan_id, a.risk_score, a.risk_level,
                   LEFT(a.normalized_input, 160) AS preview,
                   (a.embedding <=> CAST(:vec AS vector)) AS distance,
                   a.created_at
            FROM ai_analysis a
            WHERE a.embedding IS NOT NULL AND a.deleted_at IS NULL
              AND a.scan_id IN (SELECT id FROM scan_history WHERE user_id = CAST(:owner AS uuid) AND deleted_at IS NULL)
              AND (:exclude IS NULL OR a.id <> CAST(:exclude AS uuid))
            ORDER BY distance ASC
            LIMIT :limit
            """
        ),
        {"vec": vec, "owner": str(user_id), "limit": limit, "exclude": str(exclude_id) if exclude_id else None},
    ).mappings().all()
    return [
        {
            "analysis_id": str(r["id"]),
            "scan_id": str(r["scan_id"]),
            "preview": r["preview"],
            "risk_score": r["risk_score"],
            "risk_level": r["risk_level"],
            "similarity": round(max(0.0, 1 - float(r["distance"])) * 100, 1),
            "created_at": r["created_at"].isoformat() if r["created_at"] else None,
        }
        for r in rows
        if float(r["distance"]) <= 0.45
    ]
