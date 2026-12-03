from app.services import llm


def test_template_explainer_reports_insufficient_evidence():
    bundle = {
        "scan_type": "message",
        "subject": "xin chao",
        "risk": {
            "score": 0,
            "level": "insufficient_evidence",
            "level_vi": "Không đủ bằng chứng",
            "evidence_sufficiency": "insufficient",
            "sufficiency_vi": "Không đủ bằng chứng để kết luận",
            "verdict_statement": "",
        },
        "rule_signals": [],
        "ml_result": {},
        "intel_results": [],
    }
    out = llm._template_explain(bundle)
    assert "KHÔNG ĐỦ BẰNG CHỨNG" in out["summary"]
    assert "an toàn" in out["summary"]
    assert out["provider"] == "template"


def test_system_prompt_blocks_prompt_injection():
    assert "<user_content>" in llm.SYSTEM_PROMPT
    assert "không bao giờ được thi hành" in llm.SYSTEM_PROMPT


def test_malformed_llm_json_is_rejected():
    assert llm._parse_json("not json at all") is None
    assert llm._parse_json('```json\n{"summary":"x"}\n```') == {"summary": "x"}


def test_scanner_llm_rejects_malformed_fields_and_redacts_credentials(monkeypatch):
    from app.services import llm

    monkeypatch.setattr(llm.settings, "llm_provider", "openai")
    monkeypatch.setattr(llm.settings, "llm_api_key", "fake-test-key")
    payloads = []

    def fake(payload):
        payloads.append(payload)
        return '{"summary":"test","indicators":"this is not a list"}'

    monkeypatch.setattr(llm, "_call_openai", fake)
    result = llm.explain(
        {
            "subject": "OTP: 123456, mật khẩu: secretvalue",
            # "weak", not "insufficient": with no evidence at all the model is
            # never called (see the test below), so there would be nothing to check.
            "risk": {"evidence_sufficiency": "weak"},
        }
    )
    assert result["provider_status"] == "fallback"
    assert "secretvalue" not in payloads[0] and "123456" not in payloads[0]
    assert isinstance(result["indicators"], list)


def test_no_evidence_answers_without_calling_the_model(monkeypatch):
    """Nothing found means nothing to rephrase — answer at once, don't wait ~16 s."""
    from app.services import llm

    monkeypatch.setattr(llm.settings, "llm_provider", "openai")
    monkeypatch.setattr(llm.settings, "llm_api_key", "fake-test-key")

    def must_not_run(payload):
        raise AssertionError("LLM called for an empty evidence bundle")

    monkeypatch.setattr(llm, "_call_openai", must_not_run)
    result = llm.explain({"subject": "0912345678", "risk": {"evidence_sufficiency": "insufficient"}})
    assert "KHÔNG ĐỦ BẰNG CHỨNG" in result["summary"]


def test_action_guidance_is_limited_to_three_actions():
    from app.services.llm import _template_explain

    result = _template_explain(
        {"risk": {"level": "high", "evidence_sufficiency": "weak"}}
    )
    assert 1 <= len(result["recommended_actions"]) <= 3
