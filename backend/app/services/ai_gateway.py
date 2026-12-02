"""Bounded server-side structured LLM calls shared by assistant and verification."""

import json
import logging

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
