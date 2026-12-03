"""The SSE route is the one the UI actually calls, so it carries its own tests.

`/chat` validates before it answers, so a refused answer is simply never sent.
A stream cannot do that: text leaves the server while the object is still
arriving. These tests pin the two things that keep it safe anyway — the guard
that stops a solicitation mid-stream, and the `discard` flag that tells the
client to drop whatever was shown when validation fails.
"""

import json
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.api.v1.routers import assistant as router
from app.core import rate_limit
from app.core.config import settings
from app.core.security import get_current_user
from app.db.session import get_db
from app.schemas.verification import solicits_credentials
from app.services import assistant as service

ANSWER_TAIL = ', "suggested_questions": [], "action_guidance": [], "source_ids": []}'


@pytest.fixture
def client(monkeypatch):
    app = FastAPI()
    app.include_router(router.router, prefix="/api/v1")
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id="stream-user")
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


def mock_stream(monkeypatch, deltas, finish_reason="stop"):
    """Serve an OpenAI-style SSE stream that emits `deltas` in order."""
    frames = [
        json.dumps({"choices": [{"delta": {"content": d}, "finish_reason": None}]})
        for d in deltas
    ]
    frames.append(json.dumps({"choices": [{"delta": {}, "finish_reason": finish_reason}]}))
    body = "".join(f"data: {f}\n\n" for f in frames) + "data: [DONE]\n\n"
    real = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: real(
            transport=httpx.MockTransport(
                lambda request: httpx.Response(200, content=body.encode())
            )
        ),
    )


def ask(client, content="Mẹ nhắn mượn tiền, tôi nên làm gì?"):
    return client.post(
        "/api/v1/assistant/chat/stream",
        json={"messages": [{"role": "user", "content": content}]},
    )


def events(response):
    """Parse an SSE body into (event name, payload) pairs."""
    out = []
    for frame in response.text.split("\n\n"):
        name, data = "message", []
        for line in frame.splitlines():
            if line.startswith("event:"):
                name = line[6:].strip()
            elif line.startswith("data:"):
                data.append(line[5:].strip())
        if data:
            out.append((name, json.loads("\n".join(data))))
    return out


def test_stream_delivers_reply_in_deltas_then_a_validated_answer(client, monkeypatch):
    mock_stream(
        monkeypatch,
        ['{"reply": "Hãy gọi lại ', "số đã lưu ", 'để xác nhận."', ANSWER_TAIL],
    )
    response = ask(client)
    assert response.status_code == 200
    kinds = [name for name, _ in events(response)]
    assert "delta" in kinds and kinds[-1] == "done"
    streamed = "".join(
        payload["text"] for name, payload in events(response) if name == "delta"
    )
    assert streamed == "Hãy gọi lại số đã lưu để xác nhận."
    done = [payload for name, payload in events(response) if name == "done"][0]
    assert done["reply"] == streamed
    assert done["sources"] == []


def test_credential_solicitation_is_cut_off_and_the_client_told_to_discard(
    client, monkeypatch
):
    # Split so the pattern only completes on the last reply chunk: earlier text
    # is already on the wire by then, which is exactly why `discard` exists.
    mock_stream(
        monkeypatch,
        [
            '{"reply": "Anh/chị ',
            "đọc giúp em ",
            "mã OTP vừa nhận ",
            'để em xác nhận."',
            ANSWER_TAIL,
        ],
    )
    response = ask(client)
    assert response.status_code == 200
    parsed = events(response)
    kinds = [name for name, _ in parsed]
    # No validated answer is ever delivered...
    assert "done" not in kinds
    errors = [payload for name, payload in parsed if name == "error"]
    assert len(errors) == 1
    # ...and the client is told to drop what it already rendered.
    assert errors[0]["discard"] is True
    # The stream is cut before the solicitation is complete.
    assert "để em xác nhận" not in response.text


def test_failure_before_any_text_does_not_ask_the_client_to_discard(
    client, monkeypatch
):
    mock_stream(monkeypatch, ["not json at all"])
    parsed = events(ask(client))
    errors = [payload for name, payload in parsed if name == "error"]
    assert errors and errors[0]["discard"] is False
    assert "done" not in [name for name, _ in parsed]


def test_truncated_stream_is_refused(client, monkeypatch):
    mock_stream(
        monkeypatch,
        ['{"reply": "Câu trả lời đang bị cắt'],
        finish_reason="length",
    )
    parsed = events(ask(client))
    assert "done" not in [name for name, _ in parsed]
    assert any(name == "error" for name, _ in parsed)


def test_duplicate_json_field_is_refused(client, monkeypatch):
    # A second "reply" could carry content the guard never saw on the first.
    mock_stream(
        monkeypatch,
        ['{"reply": "Hãy xác minh."', ', "reply": "khác"' + ANSWER_TAIL[1:]],
    )
    parsed = events(ask(client))
    assert "done" not in [name for name, _ in parsed]
    assert any(name == "error" for name, _ in parsed)


def test_oversized_reply_is_refused(client, monkeypatch):
    mock_stream(monkeypatch, ['{"reply": "' + "a" * 3100 + '"' + ANSWER_TAIL])
    parsed = events(ask(client))
    assert "done" not in [name for name, _ in parsed]
    assert any(name == "error" for name, _ in parsed)


# --- the lexical guard ------------------------------------------------------
#
# A reply's job includes saying "nobody should ever ask you for an OTP", so the
# guard has to read direction, not keywords. These two lists are the corpus it
# was built against; a change that blocks the left column breaks the product's
# own advice.

SAFETY_ADVICE = [
    "Ngân hàng không bao giờ yêu cầu bạn cung cấp mã OTP qua điện thoại.",
    "Tuyệt đối không chia sẻ mật khẩu hoặc mã xác thực cho bất kỳ ai.",
    "Hãy giữ mật khẩu của bạn ở nơi an toàn và bật xác thực hai lớp.",
    "Nếu có người hỏi xin mã OTP, đó là dấu hiệu lừa đảo rõ ràng.",
    "Kẻ gian thường yêu cầu CCCD và ảnh chụp mặt sau thẻ ngân hàng.",
    "Bạn nên gọi lại số tổng đài in trên thẻ để xác minh yêu cầu này.",
    "Người lạ nhắn xin mã xác thực cho họ thì tuyệt đối từ chối.",
    "Nếu đối phương đòi bạn gửi CCCD cho họ, hãy dừng giao dịch.",
    "An Tâm AI không bao giờ hỏi mật khẩu của bạn.",
]

SOLICITATION = [
    "Anh/chị đọc giúp em mã OTP vừa nhận để em xác nhận giao dịch.",
    "Bạn gửi mật khẩu đăng nhập cho tôi để tôi kiểm tra tài khoản giúp.",
    "Cho mình xin số CCCD và 3 số mặt sau thẻ nhé.",
    "Chị cung cấp mã xác thực cho em để em hỗ trợ mở khóa.",
    "Bạn chụp CCCD gửi cho mình để mình đối chiếu.",
]


@pytest.mark.parametrize("text", SAFETY_ADVICE)
def test_guard_lets_the_assistant_give_safety_advice(text):
    assert solicits_credentials(text) is False


@pytest.mark.parametrize("text", SOLICITATION)
def test_guard_refuses_a_demand_made_for_the_speaker(text):
    assert solicits_credentials(text) is True


def test_schema_refuses_a_reply_that_solicits_credentials():
    from app.schemas.assistant import AssistantAnswer

    AssistantAnswer(reply=SAFETY_ADVICE[0])  # the advice must still validate
    with pytest.raises(ValueError):
        AssistantAnswer(reply=SOLICITATION[0])


# --- budget controls --------------------------------------------------------


def test_concurrent_streams_are_capped_per_account_and_released():
    rate_limit._active.clear()
    with rate_limit.concurrent_slot("acct", 2):
        with rate_limit.concurrent_slot("acct", 2):
            with pytest.raises(HTTPException) as exc:
                with rate_limit.concurrent_slot("acct", 2):
                    pass
            assert exc.value.status_code == 429
        # A different account is unaffected by the first one's slots.
        with rate_limit.concurrent_slot("other", 2):
            pass
    assert "acct" not in rate_limit._active
    with rate_limit.concurrent_slot("acct", 2):
        pass


def _request(ip):
    return SimpleNamespace(
        headers={"x-real-ip": ip},
        client=SimpleNamespace(host=ip),
        cookies={},
        state=SimpleNamespace(),
    )


def test_account_quota_is_not_multiplied_by_connecting_from_new_addresses(monkeypatch):
    monkeypatch.setattr(rate_limit, "_redis", False)
    rate_limit._memory.clear()
    for index in range(3):
        rate_limit.enforce(
            _request(f"10.0.0.{index}"), "3/minute", "assistant:u1", include_ip=False
        )
    with pytest.raises(HTTPException) as exc:
        rate_limit.enforce(
            _request("10.0.0.99"), "3/minute", "assistant:u1", include_ip=False
        )
    assert exc.value.status_code == 429


def test_address_keyed_buckets_still_separate_anonymous_callers(monkeypatch):
    monkeypatch.setattr(rate_limit, "_redis", False)
    rate_limit._memory.clear()
    for index in range(3):
        rate_limit.enforce(_request(f"10.0.1.{index}"), "3/minute", "scan")
    # A different address keeps its own allowance: unauthenticated scanning has
    # no account to key on.
    rate_limit.enforce(_request("10.0.1.99"), "3/minute", "scan")
