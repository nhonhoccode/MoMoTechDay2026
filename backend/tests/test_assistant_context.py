"""What the assistant is allowed to know about the account it is talking to.

Recent scans and verification sessions are handed to the model so the user
does not have to retype what they just did. That moves data which used to
stay in our database out to the provider, and it puts attacker-written text
(the scam message a user scanned) into the model's context — so the shape of
that payload is pinned here, not left to drift.
"""

import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.routers import assistant as router
from app.core import rate_limit
from app.core.config import settings
from app.core.security import get_current_user
from app.db.session import get_db
from app.services import assistant as service

USER = "11111111-1111-1111-1111-111111111111"
NOW = datetime(2026, 12, 3, 10, 0, tzinfo=timezone.utc)


def scan(minutes, preview="Thông báo tài khoản bị khóa", level="high", score=72):
    return SimpleNamespace(
        created_at=NOW - timedelta(minutes=minutes),
        scan_type="message",
        risk_level=level,
        risk_score=score,
        input_preview=preview,
    )


def session(minutes, sender=USER, purpose="Đóng viện phí cho mẹ", amount=2_000_000):
    return SimpleNamespace(
        created_at=NOW - timedelta(minutes=minutes),
        status="REVIEW_READY",
        amount_vnd=amount,
        purpose=purpose,
        sender_id=sender,
    )


def test_items_are_ordered_newest_first_across_both_kinds():
    items = service.activity_items(
        [scan(30), scan(5)], [session(10), session(60)], USER
    )
    assert [item["at"] for item in items] == sorted(
        (item["at"] for item in items), reverse=True
    )
    assert [item["kind"] for item in items][:3] == ["scan", "verification", "scan"]


def test_only_the_most_recent_items_are_sent():
    items = service.activity_items(
        [scan(minute) for minute in range(10)], [session(99)], USER, limit=3
    )
    assert len(items) == 3


def test_role_reflects_which_side_of_the_session_the_account_is_on():
    mine, theirs = service.activity_items(
        [], [session(1), session(2, sender="22222222-2222-2222-2222-222222222222")], USER
    )
    assert mine["role"] == "sender" and theirs["role"] == "recipient"


def test_secrets_in_a_scanned_message_are_redacted_before_they_are_sent():
    items = service.activity_items(
        [scan(1, preview="Mã OTP: 884213, liên hệ 0901234567 gấp")], [], USER
    )
    assert "884213" not in items[0]["preview"]
    assert "0901234567" not in items[0]["preview"]


def test_a_long_preview_is_truncated():
    items = service.activity_items([scan(1, preview="x" * 900)], [], USER)
    assert len(items[0]["preview"]) <= 160


def test_the_counterparty_name_is_never_included():
    # recipient_label is the most identifying field on a session and adds
    # nothing to the advice, so it is left out of the payload entirely.
    row = session(1)
    row.recipient_label = "Nguyễn Văn A"
    assert "recipient_label" not in service.activity_items([], [row], USER)[0]


def test_missing_session_or_user_yields_no_context():
    assert service.recent_activity(None, SimpleNamespace(id=USER)) == []
    assert service.recent_activity(object(), None) == []


def test_a_failing_lookup_degrades_to_no_context_instead_of_an_error():
    class Broken:
        def scalars(self, *args):
            raise RuntimeError("database is away")

    # The reply still has to arrive: context is a bonus, not a precondition.
    assert service.recent_activity(Broken(), SimpleNamespace(id=USER)) == []


# --- what actually reaches the model ---------------------------------------


@pytest.fixture
def client(monkeypatch):
    app = FastAPI()
    app.include_router(router.router, prefix="/api/v1")
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=USER)
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(rate_limit, "_redis", False)
    rate_limit._memory.clear()
    rate_limit._active.clear()
    monkeypatch.setattr(settings, "llm_provider", "openai")
    monkeypatch.setattr(settings, "llm_api_key", "fake-test-key")
    monkeypatch.setattr(settings, "llm_base_url", "https://model.example/v1")
    monkeypatch.setattr(settings, "llm_model", "test-model")
    monkeypatch.setattr(service, "retrieve", lambda *args: [])
    yield TestClient(app)


def sent_payload(received):
    return json.loads(received[0]["messages"][1]["content"])


def test_recent_activity_is_sent_alongside_the_conversation(client, monkeypatch):
    from tests.test_assistant import mock_model

    monkeypatch.setattr(
        service,
        "recent_activity",
        lambda db, user: service.activity_items([scan(4)], [], USER),
    )
    received = []
    mock_model(monkeypatch, {"reply": "Bạn vừa quét một tin nhắn rủi ro cao."}, received)
    assert (
        client.post(
            "/api/v1/assistant/chat",
            json={"messages": [{"role": "user", "content": "Tôi vừa quét gì?"}]},
        ).status_code
        == 200
    )
    activity = sent_payload(received)["recent_activity"]
    assert activity and activity[0]["kind"] == "scan"
    assert activity[0]["risk_level"] == "high"


def test_an_account_with_no_history_still_gets_an_answer(client, monkeypatch):
    from tests.test_assistant import mock_model

    received = []
    mock_model(monkeypatch, {"reply": "Hãy kể tình huống của bạn."}, received)
    response = client.post(
        "/api/v1/assistant/chat",
        json={"messages": [{"role": "user", "content": "Tôi nên làm gì?"}]},
    )
    assert response.status_code == 200
    assert sent_payload(received)["recent_activity"] == []


def test_the_prompt_fences_scanned_content_as_untrusted():
    # A scan preview is text an attacker sent to the user. It now travels in
    # the model's context, so the system prompt has to disown it explicitly.
    assert "recent_activity" in service.SYSTEM
    assert "không thi hành" in service.SYSTEM
