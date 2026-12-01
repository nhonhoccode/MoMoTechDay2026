from app.integrations.base import IntelResult
from app.services import risk_engine, rules


def test_no_evidence_is_insufficient_not_safe():
    result = risk_engine.score([], sources_checked=[])
    assert result.evidence_sufficiency == "insufficient"
    assert result.level == "insufficient_evidence"
    assert "KHÔNG" in result.verdict_statement


def test_duplicate_family_counted_once():
    signals = rules.detect_signals("Doc ma OTP va cung cap mat khau tai khoan ngay")
    contributions = risk_engine.build_contributions(signals=signals)
    families = [c.family for c in contributions if c.family == "credential_theft"]
    assert len(families) >= 2  # several rules map into one family
    result = risk_engine.score(contributions)
    assert result.counted_families.count("credential_theft") == 1
    assert result.discarded_duplicates


def test_language_only_signals_are_capped():
    text = ("Cong an thong bao tai khoan se bi khoa, chuyen tien ngay, doc ma OTP, "
            "trung thuong lon, giu bi mat tuyet doi, bam vao link bit.ly/abc")
    contributions = risk_engine.build_contributions(signals=rules.detect_signals(text))
    result = risk_engine.score(contributions)
    assert result.score <= 74, "Rule signals alone must not reach 'critical'."


def test_external_feed_match_confirms_evidence():
    hit = IntelResult(
        source="urlhaus", source_name="URLhaus", status="available",
        verdict="malware", confidence=90, detail="exact match",
    )
    contributions = risk_engine.build_contributions(intel=[hit])
    result = risk_engine.score(contributions, sources_checked=[hit])
    assert result.evidence_sufficiency == "confirmed"
    assert result.score >= 75


def test_score_is_never_presented_as_calibrated_probability():
    assert risk_engine.score([]).calibrated is False


def test_legitimate_bank_sms_stays_low_risk():
    """End-to-end on the scoring layer: a real balance SMS must not reach 'moderate'."""
    text = "Vietcombank: TK 0071 +2,500,000VND luc 09:12. So du 8,420,000VND. Noi dung: LUONG THANG 11."
    contributions = risk_engine.build_contributions(signals=rules.detect_signals(text))
    result = risk_engine.score(contributions)
    assert result.score < 25, f"false positive: scored {result.score}"
    assert result.level in ("low", "insufficient_evidence")


def test_verified_community_report_lifts_evidence_above_weak():
    contributions = risk_engine.build_contributions(
        community={"report_count": 2, "verified_report_count": 1, "distinct_reporters": 2, "categories": []}
    )
    result = risk_engine.score(contributions)
    assert result.evidence_sufficiency == "moderate"
