"""Risk Scoring Engine.

Design rules (from the product spec, enforced in code):
  1. Every point on the score is traceable to one named piece of evidence.
  2. The same evidence is never counted twice — contributions are grouped into
     families and only the strongest member of a family contributes.
  3. Missing data is NOT safety. Absence of evidence yields
     `evidence_sufficiency = "insufficient"` and an explicit "unknown" state.
  4. Risk score != model confidence. They are reported separately.
  5. The score is an ordinal risk indicator, NOT a calibrated probability of
     fraud. `calibrated = False` is returned so the UI can say so.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Iterable, Optional

from app.integrations.base import IntelResult
from app.services.rules import Signal

# Score bands (initial thresholds, to be re-tuned against labelled test data).
BANDS = [
    (0, 24, "low", "Rủi ro thấp"),
    (25, 49, "moderate", "Rủi ro trung bình"),
    (50, 74, "high", "Rủi ro cao"),
    (75, 100, "critical", "Rủi ro nghiêm trọng"),
]

# Map a rule code to an evidence family, so e.g. OTP_REQUEST and
# CREDENTIAL_HARVEST do not both bill "credential theft" at full weight.
RULE_FAMILY = {
    "OTP_REQUEST": "credential_theft",
    "CREDENTIAL_HARVEST": "credential_theft",
    "PERSONAL_DATA": "credential_theft",
    "ACCOUNT_LOCK_THREAT": "pressure",
    "URGENCY": "pressure",
    "SECRECY": "pressure",
    "AUTHORITY_IMPERSONATION": "impersonation",
    "BANK_ALERT_IMPERSONATION": "impersonation",
    "RELATIVE_IMPERSONATION": "impersonation",
    "BANK_BRAND_MENTION": "brand_context",
    "MONEY_TRANSFER": "payment_request",
    "PRIZE_SCAM": "lure",
    "JOB_SCAM": "lure",
    "INVESTMENT_SCAM": "lure",
    "FAKE_ECOMMERCE": "lure",
    "SUSPICIOUS_LINK_CTA": "link_lure",
    "SHORTENER": "link_lure",
    "CONTACT_OFFPLATFORM": "offplatform",
}


@dataclass
class Contribution:
    family: str
    source: str          # rules | ml | <intel source slug> | community
    label: str
    points: int          # 0-100, strength of THIS evidence
    basis: str           # human-readable justification
    detail: dict = field(default_factory=dict)

    def dict(self) -> dict:
        return asdict(self)


@dataclass
class RiskResult:
    score: int
    level: str
    level_vi: str
    evidence_sufficiency: str  # confirmed | strong | moderate | weak | insufficient
    sufficiency_vi: str
    model_confidence: float
    calibrated: bool
    breakdown: list[dict]
    counted_families: list[str]
    discarded_duplicates: list[dict]
    verdict_statement: str

    def dict(self) -> dict:
        return asdict(self)


SUFFICIENCY_VI = {
    "confirmed": "Đã được nguồn threat intelligence xác nhận",
    "strong": "Nhiều bằng chứng độc lập",
    "moderate": "Có bằng chứng nhưng chưa đủ mạnh",
    "weak": "Chỉ có tín hiệu yếu",
    "insufficient": "Không đủ bằng chứng để kết luận",
}


def _band(score: int) -> tuple[str, str]:
    for lo, hi, level, vi in BANDS:
        if lo <= score <= hi:
            return level, vi
    return "unknown", "Chưa xác định"


def build_contributions(
    signals: Iterable[Signal] = (),
    ml: Optional[dict] = None,
    intel: Iterable[IntelResult] = (),
    community: Optional[dict] = None,
) -> list[Contribution]:
    out: list[Contribution] = []

    for s in signals:
        out.append(
            Contribution(
                family=RULE_FAMILY.get(s.code, f"rule:{s.code}"),
                source="rules",
                label=s.label,
                points=s.severity,
                basis=s.explanation,
                detail={"code": s.code, "matches": s.matches},
            )
        )

    if ml and ml.get("status") == "trained":
        scam_p = float(ml.get("scam_probability", 0.0))
        if scam_p >= 0.5:
            # Cap ML at 45 on its own: a language model alone must not push a
            # message into "critical" without corroborating evidence.
            pts = int(min(45, round((scam_p - 0.5) * 2 * 45)))
            if pts > 0:
                out.append(
                    Contribution(
                        family="ml_classification",
                        source="ml",
                        label=f"Mô hình phân loại: {ml.get('label_vi', ml.get('label'))}",
                        points=pts,
                        basis=(
                            f"Mô hình {ml.get('model_version')} xếp nội dung vào nhóm "
                            f"'{ml.get('label')}' với xác suất thuộc nhóm lừa đảo "
                            f"{scam_p:.0%}. Đây là nhận định thống kê dựa trên ngôn ngữ, "
                            f"không phải bằng chứng trực tiếp."
                        ),
                        detail={"top_labels": ml.get("top_labels", [])},
                    )
                )

    for r in intel:
        if r.status != "available":
            continue
        evidence = r.evidence or {}
        if r.source == "trustlens_heuristics" and "brand_points" in evidence:
            # Domain heuristics carry two independent kinds of evidence. A host
            # that impersonates a brand is not the same finding as a host that
            # merely looks odd, so they are billed as separate families.
            findings = evidence.get("findings", [])
            brand = [f for f in findings if f.get("family") == "brand"]
            other = [f for f in findings if f.get("family") != "brand"]
            if evidence["brand_points"] > 0:
                out.append(
                    Contribution(
                        family="brand_impersonation",
                        source=r.source,
                        label="Tên miền giả mạo thương hiệu",
                        points=int(evidence["brand_points"]),
                        basis=" ".join(f["text"] for f in brand),
                        detail={"findings": brand, "registered_domain": evidence.get("registered_domain")},
                    )
                )
            if evidence.get("structure_points", 0) > 0:
                out.append(
                    Contribution(
                        family="domain_heuristics",
                        source=r.source,
                        label=f"{r.source_name}: cấu trúc tên miền đáng ngờ",
                        points=int(evidence["structure_points"]),
                        basis=" ".join(f["text"] for f in other) or r.detail,
                        detail={"findings": other, "registered_domain": evidence.get("registered_domain")},
                    )
                )
            continue
        if r.verdict in ("phishing", "malware"):
            pts = max(r.confidence, 70)
            out.append(
                Contribution(
                    family=f"intel_match:{r.verdict}",
                    source=r.source,
                    label=f"{r.source_name}: đã ghi nhận {r.verdict}",
                    points=min(pts, 95),
                    basis=r.detail,
                    detail=r.evidence,
                )
            )
        elif r.verdict == "suspicious":
            out.append(
                Contribution(
                    family="intel_suspicious" if r.source != "trustlens_heuristics" else "domain_heuristics",
                    source=r.source,
                    label=f"{r.source_name}: dấu hiệu đáng ngờ",
                    points=min(r.confidence, 60),
                    basis=r.detail,
                    detail=r.evidence,
                )
            )

    if community:
        reports = int(community.get("report_count", 0))
        verified = int(community.get("verified_report_count", 0))
        reporters = int(community.get("distinct_reporters", 0))
        if verified > 0:
            pts = min(70, 40 + verified * 10)
            basis = f"{verified} báo cáo đã được quản trị viên xác minh."
        elif reports > 0:
            pts = min(45, 10 + reports * 6 + reporters * 4)
            basis = (
                f"{reports} báo cáo cộng đồng từ {reporters} người gửi khác nhau, "
                "CHƯA được kiểm chứng độc lập."
            )
        else:
            pts = 0
            basis = ""
        if pts > 0:
            out.append(
                Contribution(
                    family="community_reports",
                    source="trustlens_community",
                    label="Báo cáo từ cộng đồng An Tâm",
                    points=pts,
                    basis=basis,
                    detail={
                        "report_count": reports,
                        "verified_report_count": verified,
                        "distinct_reporters": reporters,
                        "categories": community.get("categories", []),
                    },
                )
            )
    return out


def score(
    contributions: list[Contribution],
    sources_checked: Iterable[IntelResult] = (),
    model_confidence: float = 0.0,
    context: str = "message",
) -> RiskResult:
    # --- 1. de-duplicate: strongest member of each family only --------------
    best: dict[str, Contribution] = {}
    discarded: list[dict] = []
    for c in contributions:
        current = best.get(c.family)
        if current is None or c.points > current.points:
            if current is not None:
                discarded.append({
                    "family": current.family, "label": current.label, "points": current.points,
                    "reason": "Trùng nhóm bằng chứng với tín hiệu mạnh hơn — không cộng điểm lặp.",
                })
            best[c.family] = c
        else:
            discarded.append({
                "family": c.family, "label": c.label, "points": c.points,
                "reason": "Trùng nhóm bằng chứng với tín hiệu mạnh hơn — không cộng điểm lặp.",
            })

    kept = sorted(best.values(), key=lambda c: c.points, reverse=True)

    # --- 2. combine with diminishing returns (noisy-OR) ---------------------
    remaining = 1.0
    breakdown: list[dict] = []
    running = 0.0
    for c in kept:
        p = max(0.0, min(0.95, c.points / 100.0))
        added = remaining * p * 100.0
        remaining *= 1 - p
        running += added
        entry = c.dict()
        entry["points_applied"] = round(added, 1)
        entry["running_score"] = round(running, 1)
        breakdown.append(entry)

    raw = int(round(running))

    # --- 3. evidence sufficiency -------------------------------------------
    checked = list(sources_checked)
    has_external_match = any(
        c.source not in ("rules", "ml", "trustlens_heuristics") and c.points >= 60 for c in kept
    )
    independent = len({c.source for c in kept})
    strong_families = sum(1 for c in kept if c.points >= 25)
    any_source_answered = any(r.status == "available" for r in checked)

    # An admin-verified community report is independent, human-checked evidence.
    has_verified_community = any(
        c.source == "trustlens_community" and (c.detail or {}).get("verified_report_count", 0) > 0
        for c in kept
    )
    # A host that names a brand it does not belong to, or spells it with swapped
    # characters, is structural evidence about the link itself — not a language
    # guess — so it is not held at the "weak" cap.
    has_brand_impersonation = any(c.family == "brand_impersonation" and c.points >= 45 for c in kept)

    if has_external_match:
        sufficiency = "confirmed"
    elif strong_families >= 3 and independent >= 2:
        sufficiency = "strong"
    elif strong_families >= 2:
        sufficiency = "moderate"
    elif has_verified_community or has_brand_impersonation:
        sufficiency = "moderate"
    elif kept:
        sufficiency = "weak"
    else:
        sufficiency = "insufficient"

    if has_verified_community and sufficiency == "weak":
        sufficiency = "moderate"

    # --- 4. clamp: no "critical" without corroborating external evidence ----
    cap_note = None
    if not has_external_match and not has_verified_community and raw > 74:
        raw = 74
        cap_note = "Giới hạn ở mức 'Rủi ro cao': chưa có nguồn độc lập xác nhận."
    if sufficiency == "weak" and raw > 49:
        raw = 49
        cap_note = "Giới hạn ở mức 'Rủi ro trung bình': chỉ có tín hiệu ngôn ngữ, chưa có bằng chứng bổ sung."

    final = max(0, min(100, raw))
    level, level_vi = _band(final)

    if sufficiency == "insufficient":
        level, level_vi = "insufficient_evidence", "Không đủ bằng chứng"
        statement = (
            "Chưa phát hiện dấu hiệu rõ ràng và cũng chưa có nguồn dữ liệu nào xác nhận. "
            "Điều này KHÔNG khẳng định đối tượng kiểm tra là an toàn — chỉ nghĩa là An Tâm AI "
            "không có bằng chứng tại thời điểm kiểm tra."
        )
        if not any_source_answered and checked:
            statement += " Lưu ý: một số nguồn threat intelligence hiện không truy cập được."
    elif sufficiency == "confirmed":
        statement = "Có bằng chứng từ nguồn threat intelligence độc lập. Hãy coi đây là nguy hiểm."
    elif level in ("high", "critical"):
        statement = (
            "Nhiều dấu hiệu khớp với kịch bản lừa đảo đã biết. Chưa có xác nhận từ nguồn bên ngoài, "
            "nhưng bạn nên dừng lại và xác minh qua kênh chính thức trước khi làm theo."
        )
    elif level == "moderate":
        statement = "Có một số dấu hiệu đáng ngờ. Cần xác minh thêm trước khi tin tưởng."
    else:
        statement = "Ít dấu hiệu rủi ro được phát hiện, nhưng hãy luôn xác minh qua kênh chính thức."
    if cap_note:
        statement += " " + cap_note

    return RiskResult(
        score=final,
        level=level,
        level_vi=level_vi,
        evidence_sufficiency=sufficiency,
        sufficiency_vi=SUFFICIENCY_VI[sufficiency],
        model_confidence=round(float(model_confidence), 4),
        calibrated=False,
        breakdown=breakdown,
        counted_families=[c.family for c in kept],
        discarded_duplicates=discarded,
        verdict_statement=statement,
    )
