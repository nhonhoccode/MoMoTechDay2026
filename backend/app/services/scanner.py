"""Scan orchestration: ties layers 1-4 together and persists the audit trail."""
from __future__ import annotations

import hashlib
import logging
import time
from typing import Optional

from sqlalchemy.orm import Session

from app.core.security import content_sha256
from app.integrations import google_safe_browsing as gsb
from app.integrations.base import IntelResult
from app.integrations.feeds import lookup_local
from app.models.analysis import AiAnalysis, ImageAnalysis, ScanHistory
from app.services import campaign as campaign_service
from app.services import llm, phone_service, risk_engine, rules
from app.services.ml_classifier import LABEL_VI, classifier
from app.services.normalize import (
    extract_phones,
    extract_urls,
    normalize_text,
    normalize_url,
)
from app.services.url_scanner import domain_heuristics, inspect_live

log = logging.getLogger(__name__)

MAX_TEXT = 20000


def _persist(
    db: Session,
    *,
    scan_type: str,
    preview: str,
    input_hash: str,
    risk,
    category: str,
    user_id=None,
    fingerprint: str = "",
    normalized_input: str = "",
    signals: list | None = None,
    ml: dict | None = None,
    intel: list | None = None,
    explanation: dict | None = None,
    embedding: list[float] | None = None,
    duration_ms: int = 0,
) -> tuple[ScanHistory, AiAnalysis]:
    scan = ScanHistory(
        user_id=user_id,
        session_fingerprint=fingerprint,
        scan_type=scan_type,
        input_preview=preview[:280],
        input_sha256=input_hash,
        risk_score=risk.score,
        risk_level=risk.level,
        category=category,
        evidence_count=len(risk.breakdown),
        duration_ms=duration_ms,
    )
    db.add(scan)
    db.commit()
    db.refresh(scan)

    analysis = AiAnalysis(
        scan_id=scan.id,
        scan_type=scan_type,
        normalized_input=normalized_input[:MAX_TEXT],
        rule_signals=[s.dict() for s in (signals or [])],
        ml_result=ml or {},
        intel_results=intel or [],
        score_breakdown=risk.breakdown,
        risk_score=risk.score,
        risk_level=risk.level,
        model_confidence=risk.model_confidence,
        evidence_sufficiency=risk.evidence_sufficiency,
        llm_provider=(explanation or {}).get("provider", "template"),
        llm_explanation=explanation or {},
        embedding=embedding,
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)
    return scan, analysis


def _response(scan, analysis, risk, explanation, extra: dict | None = None) -> dict:
    payload = {
        "scan_id": str(scan.id),
        "analysis_id": str(analysis.id),
        "scan_type": scan.scan_type,
        "created_at": scan.created_at.isoformat(),
        "risk_score": risk.score,
        "risk_level": risk.level,
        "risk_level_vi": risk.level_vi,
        "category": scan.category,
        "category_vi": LABEL_VI.get(scan.category, scan.category),
        "evidence_sufficiency": risk.evidence_sufficiency,
        "evidence_sufficiency_vi": risk.sufficiency_vi,
        "model_confidence": risk.model_confidence,
        "score_is_calibrated_probability": risk.calibrated,
        "verdict_statement": risk.verdict_statement,
        "score_breakdown": risk.breakdown,
        "discarded_duplicate_evidence": risk.discarded_duplicates,
        "rule_signals": analysis.rule_signals,
        "ml_result": analysis.ml_result,
        "threat_intelligence": analysis.intel_results,
        "explanation": explanation,
        "duration_ms": scan.duration_ms,
        "disclaimer": (
            "TrustLens hỗ trợ cảnh báo, không thay thế kênh xác minh chính thức của ngân hàng "
            "hoặc cơ quan chức năng. Điểm rủi ro là chỉ số nội bộ, chưa hiệu chuẩn thống kê."
        ),
    }
    payload.update(extra or {})
    return payload


# --- message ---------------------------------------------------------------

def scan_message(
    db: Session,
    content: str,
    *,
    user_id=None,
    fingerprint: str = "",
    deep_url_check: bool = False,
) -> dict:
    started = time.time()
    content = normalize_text(content)[:MAX_TEXT]
    signals = rules.detect_signals(content)
    prediction = classifier.predict(content)
    ml = prediction.dict()

    urls = extract_urls(content)
    phones = extract_phones(content)
    intel: list[IntelResult] = []
    url_reports: list[dict] = []

    for raw_url in urls[:3]:
        info = normalize_url(raw_url)
        if not info:
            continue
        sub = lookup_local(db, info)
        heur = domain_heuristics(info, inspect_live(info) if deep_url_check else None)
        sub.append(heur)
        sub.append(gsb.lookup(info["normalized"]))
        intel.extend(sub)
        url_reports.append({"url": info["normalized"], "host": info["host"], "results": [r.dict() for r in sub]})

    phone_summaries: list[dict] = []
    community_evidence = None
    for raw_phone in phones[:3]:
        info, row = phone_service.get_or_create_phone(db, raw_phone)
        if not row:
            continue
        summary = phone_service.summarize(db, row)
        summary["masked_number"] = row.masked_number
        phone_summaries.append(summary)
        if community_evidence is None or summary["report_count"] > community_evidence["report_count"]:
            community_evidence = summary

    contributions = risk_engine.build_contributions(
        signals=signals, ml=ml, intel=intel, community=community_evidence
    )
    risk = risk_engine.score(
        contributions,
        sources_checked=intel,
        model_confidence=prediction.probability if prediction.status == "trained" else 0.0,
        context="message",
    )
    category = prediction.label if prediction.is_scam_label else rules.dominant_category(signals)
    if category in ("unknown", "normal") and signals:
        category = rules.dominant_category(signals)

    bundle = {
        "scan_type": "message",
        "subject": content,
        "risk": risk.dict(),
        "rule_signals": [s.dict() for s in signals],
        "ml_result": ml,
        "intel_results": [r.dict() for r in intel],
        "community": community_evidence,
    }
    explanation = llm.explain(bundle)
    embedding = classifier.embed(content)
    duration = int((time.time() - started) * 1000)

    scan, analysis = _persist(
        db,
        scan_type="message",
        preview=content[:280],
        input_hash=content_sha256(content),
        risk=risk,
        category=category,
        user_id=user_id,
        fingerprint=fingerprint,
        normalized_input=content,
        signals=signals,
        ml=ml,
        intel=[r.dict() for r in intel],
        explanation=explanation,
        embedding=embedding,
        duration_ms=duration,
    )

    entities = [{"type": "message", "value": content_sha256(content), "display": content[:120]}]
    for u in urls[:3]:
        info = normalize_url(u)
        if info:
            entities.append({"type": "domain", "value": info["registered_domain"], "display": info["host"]})
    for p in phone_summaries:
        entities.append({"type": "phone", "value": p["masked_number"], "display": p["masked_number"]})

    campaign = None  # Private scans are linked only through opt-in account memory.
    similar = campaign_service.similar_samples(db, embedding, exclude_id=analysis.id, user_id=user_id) if embedding else []

    return _response(scan, analysis, risk, explanation, {
        "extracted_urls": url_reports,
        "extracted_phones": phone_summaries,
        "campaign": campaign,
        "similar_samples": similar,
    })


# --- url -------------------------------------------------------------------

def scan_url(db: Session, raw_url: str, *, user_id=None, fingerprint: str = "", deep: bool = False) -> dict:
    started = time.time()
    info = normalize_url(raw_url)
    if not info:
        raise ValueError("URL không hợp lệ. Chỉ hỗ trợ http:// và https://.")

    live = inspect_live(info) if deep else None
    intel = lookup_local(db, info)
    intel.append(domain_heuristics(info, live))
    intel.append(gsb.lookup(info["normalized"]))

    contributions = risk_engine.build_contributions(intel=intel)
    risk = risk_engine.score(contributions, sources_checked=intel, context="url")

    verdicts = [r.verdict for r in intel if r.status == "available"]
    if "malware" in verdicts:
        category = "malware_url"
    elif "phishing" in verdicts:
        category = "phishing_url"
    elif "suspicious" in verdicts:
        category = "suspicious_url"
    elif verdicts:
        category = "no_known_threat"
    else:
        category = "unknown"

    bundle = {
        "scan_type": "url",
        "subject": info["normalized"],
        "risk": risk.dict(),
        "rule_signals": [],
        "ml_result": {},
        "intel_results": [r.dict() for r in intel],
    }
    explanation = llm.explain(bundle)
    duration = int((time.time() - started) * 1000)

    scan, analysis = _persist(
        db, scan_type="url", preview=info["normalized"][:280],
        input_hash=content_sha256(info["normalized"]), risk=risk, category=category,
        user_id=user_id, fingerprint=fingerprint, normalized_input=info["normalized"],
        intel=[r.dict() for r in intel], explanation=explanation, duration_ms=duration,
    )

    return _response(scan, analysis, risk, explanation, {
        "url": {
            "input": raw_url,
            "normalized": info["normalized"],
            "host": info["host"],
            "registered_domain": info["registered_domain"],
            "scheme": info["scheme"],
            "is_ip_host": info["is_ip_host"],
        },
        "live_inspection": live or {"performed": False, "status": "skipped"},
        "classification_note": (
            "URL không xuất hiện trong các nguồn đã đồng bộ KHÔNG có nghĩa là an toàn tuyệt đối."
        ),
    })


# --- phone -----------------------------------------------------------------

def scan_phone(db: Session, raw_phone: str, *, user_id=None, fingerprint: str = "") -> dict:
    started = time.time()
    info, row = phone_service.get_or_create_phone(db, raw_phone)
    if not info or not row:
        raise ValueError("Số điện thoại không hợp lệ.")

    summary = phone_service.summarize(db, row)
    contributions = risk_engine.build_contributions(community=summary)
    community_source = IntelResult(
        source="trustlens_community",
        source_name="TrustLens Community Reports",
        status="available",
        verdict="suspicious" if summary["report_count"] else "no_record",
        confidence=summary["community_confidence"],
        detail=(
            f"{summary['report_count']} báo cáo cộng đồng "
            f"({summary['verified_report_count']} đã xác minh)."
            if summary["report_count"]
            else "Chưa có báo cáo nào trong cơ sở dữ liệu TrustLens."
        ),
        evidence={"categories": summary["categories"], "caveat": phone_service.SPOOFING_CAVEAT},
    )
    risk = risk_engine.score(contributions, sources_checked=[community_source], context="phone")

    bundle = {
        "scan_type": "phone",
        "subject": info["masked"],
        "risk": risk.dict(),
        "rule_signals": [],
        "ml_result": {},
        "intel_results": [community_source.dict()],
        "community": summary,
    }
    explanation = llm.explain(bundle)
    duration = int((time.time() - started) * 1000)

    category = summary["categories"][0]["category"] if summary["categories"] else "unknown"
    scan, analysis = _persist(
        db, scan_type="phone", preview=info["masked"],
        input_hash=content_sha256(info["e164"]), risk=risk, category=category,
        user_id=user_id, fingerprint=fingerprint, normalized_input=info["masked"],
        intel=[community_source.dict()], explanation=explanation, duration_ms=duration,
    )

    return _response(scan, analysis, risk, explanation, {
        "phone": {
            "masked_number": info["masked"],
            "country_code": info["country_code"],
            "valid_format": info["valid"],
            "line_type": info["line_type"],
            "carrier_hint": info["carrier_hint"],
            "region_hint": info["region_hint"],
        },
        "community": summary,
        "spoofing_warning": phone_service.SPOOFING_CAVEAT,
        "official_channels": [
            {"name": "Tổng đài phản ánh tin nhắn rác / cuộc gọi rác", "value": "156 hoặc 5656"},
            {"name": "Cổng cảnh báo an toàn thông tin (NCSC)", "value": "https://canhbao.khonggianmang.vn/"},
            {"name": "Hệ thống tiếp nhận phản ánh tin nhắn rác (VNCERT)", "value": "https://nospam.vncert.vn/"},
        ],
        "data_note": (
            "TrustLens KHÔNG truy cập hay sao chép cơ sở dữ liệu của VNCERT/NCSC. "
            "Phần kết quả cộng đồng chỉ dựa trên báo cáo do người dùng TrustLens gửi lên."
        ),
    })


# --- image -----------------------------------------------------------------

def scan_image(
    db: Session,
    data: bytes,
    *,
    file_name: str,
    mime_type: str,
    user_id=None,
    fingerprint: str = "",
) -> dict:
    from app.services.ocr import extract_text

    started = time.time()
    ocr = extract_text(data)
    file_hash = hashlib.sha256(data).hexdigest()

    if ocr.status != "ok":
        risk = risk_engine.score([], sources_checked=[], context="image")
        explanation = {
            "summary": f"Không trích xuất được văn bản từ ảnh ({ocr.detail or ocr.status}).",
            "indicators": [],
            "verification_steps": ["Thử chụp lại ảnh rõ nét hơn hoặc dán trực tiếp nội dung văn bản."],
            "recommended_actions": ["Dùng chức năng Quét tin nhắn và dán nội dung thủ công."],
            "uncertainty": "Không có dữ liệu để phân tích — hệ thống không đưa ra kết luận nào.",
            "provider": "template",
            "provider_status": "ok",
        }
        scan, analysis = _persist(
            db, scan_type="image", preview=file_name[:280], input_hash=file_hash,
            risk=risk, category="unknown", user_id=user_id, fingerprint=fingerprint,
            explanation=explanation, duration_ms=int((time.time() - started) * 1000),
        )
        db.add(ImageAnalysis(
            scan_id=scan.id, file_name=file_name[:255], mime_type=mime_type,
            file_size=len(data), file_sha256=file_hash, ocr_text="",
            ocr_confidence=0.0, ocr_status=ocr.status, ocr_language=ocr.language,
        ))
        db.commit()
        return _response(scan, analysis, risk, explanation, {
            "ocr": {"status": ocr.status, "detail": ocr.detail, "text": "", "confidence": 0.0},
        })

    inner = scan_message(db, ocr.text, user_id=user_id, fingerprint=fingerprint)
    scan_id = inner["scan_id"]
    db.add(ImageAnalysis(
        scan_id=scan_id,
        file_name=file_name[:255],
        mime_type=mime_type,
        file_size=len(data),
        file_sha256=file_hash,
        ocr_text=ocr.text[:MAX_TEXT],
        ocr_confidence=ocr.confidence,
        ocr_status=ocr.status,
        ocr_language=ocr.language,
        extracted_urls=[u["url"] for u in inner.get("extracted_urls", [])],
        extracted_phones=[p.get("masked_number", "") for p in inner.get("extracted_phones", [])],
    ))
    history = db.query(ScanHistory).filter(ScanHistory.id == scan_id).first()
    if history:
        history.scan_type = "image"
        db.query(AiAnalysis).filter(AiAnalysis.scan_id == scan_id).update({"scan_type": "image"})
        history.input_preview = f"[ảnh] {file_name[:60]} :: {ocr.text[:180]}"
        db.commit()

    inner["scan_type"] = "image"
    inner["ocr"] = {
        "status": ocr.status,
        "engine": ocr.engine,
        "language": ocr.language,
        "confidence": ocr.confidence,
        "text": ocr.text[:5000],
        "note": (
            "Văn bản do OCR trích xuất có thể sai sót. TrustLens chỉ phân tích nội dung chữ, "
            "KHÔNG kết luận ảnh là giả dựa trên bố cục hay chất lượng ảnh."
        ),
    }
    return inner
