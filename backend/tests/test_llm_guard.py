from app.services import llm


def test_template_explainer_reports_insufficient_evidence():
    bundle = {
        "scan_type": "message",
        "subject": "xin chao",
        "risk": {"score": 0, "level": "insufficient_evidence", "level_vi": "Không đủ bằng chứng",
                 "evidence_sufficiency": "insufficient", "sufficiency_vi": "Không đủ bằng chứng để kết luận",
                 "verdict_statement": ""},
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
