"""Bounded server-side structured LLM calls shared by assistant and verification."""

import json
import logging
import re
from collections.abc import AsyncIterator, Callable

import httpx
from pydantic import BaseModel, ValidationError

from app.core.config import settings

log = logging.getLogger(__name__)


class AnalysisUnavailable(Exception):
    pass


def openai_options() -> dict:
    if settings.llm_model.lower().startswith("qwen"):
        return {
            "chat_template_kwargs": {"enable_thinking": settings.llm_enable_thinking}
        }
    return {}


def generate(
    schema: type[BaseModel], data: dict, instruction: str, system: str
) -> dict:
    if settings.llm_provider not in ("openai", "anthropic") or not (
        settings.llm_api_key and settings.llm_model.strip()
    ):
        raise AnalysisUnavailable(
            "Trợ lý AI chưa được cấu hình. Bạn vẫn có thể dùng câu hỏi mẫu."
        )
    prompt = (
        system
        + "\n"
        + instruction
        + "\nSCHEMA: "
        + json.dumps(schema.model_json_schema(), ensure_ascii=False)
    )
    payload = json.dumps(data, ensure_ascii=False)
    try:
        with httpx.Client(timeout=settings.llm_timeout_seconds) as client:
            if settings.llm_provider == "anthropic":
                response = client.post(
                    (settings.llm_base_url or "https://api.anthropic.com").rstrip("/")
                    + "/v1/messages",
                    headers={
                        "x-api-key": settings.llm_api_key,
                        "anthropic-version": "2023-06-01",
                    },
                    json={
                        "model": settings.llm_model,
                        "max_tokens": 2500,
                        "system": prompt,
                        "messages": [{"role": "user", "content": payload}],
                    },
                )
                response.raise_for_status()
                body = response.json()
                if body.get("stop_reason") == "max_tokens":
                    raise ValueError("Truncated response")
                raw = "".join(b.get("text", "") for b in body["content"])
            else:
                response = client.post(
                    (settings.llm_base_url or "https://api.openai.com/v1").rstrip("/")
                    + "/chat/completions",
                    headers={"Authorization": f"Bearer {settings.llm_api_key}"},
                    json={
                        "model": settings.llm_model,
                        "temperature": 0.1,
                        "max_tokens": 2500,
                        "response_format": {"type": "json_object"},
                        **openai_options(),
                        "messages": [
                            {"role": "system", "content": prompt},
                            {"role": "user", "content": payload},
                        ],
                    },
                )
                response.raise_for_status()
                choice = response.json()["choices"][0]
                if choice.get("finish_reason") == "length":
                    raise ValueError("Truncated response")
                raw = choice["message"]["content"]
        if not isinstance(raw, str) or len(raw) > 30000:
            raise ValueError("Invalid response size")
        return schema.model_validate_json(raw).model_dump()
    except httpx.TimeoutException as exc:
        log.warning("Structured AI timed out (%s).", type(exc).__name__)
        raise AnalysisUnavailable(
            "AI phản hồi chậm. Hãy thử lại; bạn vẫn có thể tự đặt câu hỏi và quyết định."
        ) from exc
    except (
        httpx.HTTPError,
        ValueError,
        KeyError,
        IndexError,
        TypeError,
        ValidationError,
    ) as exc:
        status = (
            exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else None
        )
        log.warning(
            "Structured AI failed (%s, HTTP status=%s).", type(exc).__name__, status
        )
        raise AnalysisUnavailable(
            "AI tạm thời chưa trả lời được đúng định dạng. Vui lòng thử lại."
        ) from exc


def _partial_json_string(raw: str, field: str) -> str:
    """Decode the valid prefix of a JSON string field while the object streams."""
    match = re.search(r'"' + re.escape(field) + r'"\s*:\s*"', raw)
    if not match:
        return ""
    prefix = re.match(r'(?:[^"\\]|\\.)*', raw[match.end() :])
    if not prefix:
        return ""
    try:
        value = json.loads('"' + prefix.group(0) + '"')
    except (json.JSONDecodeError, UnicodeDecodeError):
        return ""
    # Don't send a lone UTF-16 high surrogate; the matching low surrogate may
    # arrive in the next provider chunk.
    if value and 0xD800 <= ord(value[-1]) <= 0xDBFF:
        value = value[:-1]
    return value


async def _openai_stream(prompt: str, payload: str) -> AsyncIterator[str]:
    async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
        async with client.stream(
            "POST",
            (settings.llm_base_url or "https://api.openai.com/v1").rstrip("/")
            + "/chat/completions",
            headers={"Authorization": f"Bearer {settings.llm_api_key}"},
            json={
                "model": settings.llm_model,
                "temperature": 0.1,
                "max_tokens": 2500,
                "response_format": {"type": "json_object"},
                "stream": True,
                **openai_options(),
                "messages": [
                    {"role": "system", "content": prompt},
                    {"role": "user", "content": payload},
                ],
            },
        ) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if not data:
                    continue
                if data == "[DONE]":
                    break
                event = json.loads(data)
                if event.get("error"):
                    raise ValueError("Provider stream error")
                choices = event.get("choices") or []
                if not choices:
                    continue
                choice = choices[0]
                if choice.get("finish_reason") == "length":
                    raise ValueError("Truncated response")
                content = (choice.get("delta") or {}).get("content")
                if isinstance(content, str) and content:
                    yield content


async def _anthropic_stream(prompt: str, payload: str) -> AsyncIterator[str]:
    async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
        async with client.stream(
            "POST",
            (settings.llm_base_url or "https://api.anthropic.com").rstrip("/")
            + "/v1/messages",
            headers={
                "x-api-key": settings.llm_api_key,
                "anthropic-version": "2023-06-01",
            },
            json={
                "model": settings.llm_model,
                "max_tokens": 2500,
                "system": prompt,
                "messages": [{"role": "user", "content": payload}],
                "stream": True,
            },
        ) as response:
            response.raise_for_status()
            event_name = ""
            async for line in response.aiter_lines():
                if line.startswith("event:"):
                    event_name = line[6:].strip()
                    continue
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if not data:
                    continue
                event = json.loads(data)
                if event_name == "error" or event.get("type") == "error":
                    raise ValueError("Provider stream error")
                if event_name == "message_delta" and (
                    event.get("delta") or {}
                ).get("stop_reason") == "max_tokens":
                    raise ValueError("Truncated response")
                if event_name == "content_block_delta":
                    delta = event.get("delta") or {}
                    if delta.get("type") == "text_delta" and delta.get("text"):
                        yield delta["text"]


async def stream_generate(
    schema: type[BaseModel],
    data: dict,
    instruction: str,
    system: str,
    guard: Callable[[str], bool] | None = None,
) -> AsyncIterator[tuple[str, dict | str]]:
    """Stream only the validated answer's `reply` field, then its metadata.

    `guard` is applied to the reply built so far, before each delta leaves the
    server, so refused content is never displayed and then retracted. Schema
    validation still runs on the whole object at the end; the caller must treat
    an exception raised after any delta as "discard what was streamed".
    """
    if settings.llm_provider not in ("openai", "anthropic") or not (
        settings.llm_api_key and settings.llm_model.strip()
    ):
        raise AnalysisUnavailable(
            "Trợ lý AI chưa được cấu hình. Bạn vẫn có thể dùng câu hỏi mẫu."
        )

    prompt = (
        system
        + "\n"
        + instruction
        + "\nSCHEMA: "
        + json.dumps(schema.model_json_schema(), ensure_ascii=False)
    )
    payload = json.dumps(data, ensure_ascii=False)
    raw = ""
    sent_reply = ""
    chunks = _openai_stream if settings.llm_provider == "openai" else _anthropic_stream
    try:
        async for chunk in chunks(prompt, payload):
            raw += chunk
            if len(raw) > 30000:
                raise ValueError("Invalid response size")
            reply = _partial_json_string(raw, "reply")
            if len(reply) > 3000:
                raise ValueError("Invalid reply size")
            if guard and guard(reply):
                raise ValueError("Guarded content in streamed reply")
            if reply.startswith(sent_reply) and reply != sent_reply:
                delta = reply[len(sent_reply) :]
                sent_reply = reply
                yield "delta", delta

        def unique_object(pairs):
            result = {}
            for key, value in pairs:
                if key in result:
                    raise ValueError("Duplicate JSON field")
                result[key] = value
            return result

        parsed = json.loads(raw, object_pairs_hook=unique_object)
        answer = schema.model_validate(parsed).model_dump()
        final_reply = answer.get("reply", "")
        if not isinstance(final_reply, str) or not final_reply.startswith(sent_reply):
            raise ValueError("Streamed response did not match final reply")
        if len(final_reply) > 3000:
            raise ValueError("Invalid reply size")
        if len(final_reply) > len(sent_reply):
            yield "delta", final_reply[len(sent_reply) :]
        yield "result", answer
    except httpx.TimeoutException as exc:
        log.warning("Streaming AI timed out (%s).", type(exc).__name__)
        raise AnalysisUnavailable(
            "AI phản hồi chậm. Hãy thử lại; bạn vẫn có thể tự đặt câu hỏi và quyết định."
        ) from exc
    except (
        httpx.HTTPError,
        ValueError,
        KeyError,
        IndexError,
        TypeError,
        ValidationError,
    ) as exc:
        status = (
            exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else None
        )
        log.warning(
            "Streaming AI failed (%s, HTTP status=%s).", type(exc).__name__, status
        )
        raise AnalysisUnavailable(
            "AI tạm thời chưa trả lời được đúng định dạng. Vui lòng thử lại."
        ) from exc
