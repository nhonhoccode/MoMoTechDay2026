import json
import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse

from app.core.config import settings
from app.core.rate_limit import enforce
from app.core.security import get_current_user
from app.schemas.assistant import AssistantRequest
from app.services import assistant as service
from app.services.ai_gateway import AnalysisUnavailable

router = APIRouter(prefix="/assistant", tags=["assistant"])
log = logging.getLogger(__name__)


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False, separators=(',', ':'))}\n\n"


@router.get("/status")
def status():
    return service.status()


@router.post("/chat")
def chat(payload: AssistantRequest, request: Request, user=Depends(get_current_user)):
    enforce(request, settings.rate_limit_ai, "assistant:" + str(user.id))
    try:
        return service.chat(payload)
    except AnalysisUnavailable as exc:
        raise HTTPException(503, str(exc))


@router.post("/chat/stream")
async def chat_stream(
    payload: AssistantRequest, request: Request, user=Depends(get_current_user)
):
    enforce(request, settings.rate_limit_ai, "assistant:" + str(user.id))

    async def events():
        yield _sse("status", {"message": "Đang đọc tình huống của bạn…"})
        try:
            async for event, data in service.stream_chat(payload):
                yield _sse(event, data)
        except AnalysisUnavailable as exc:
            yield _sse("error", {"message": str(exc)})
        except Exception as exc:
            log.warning("Assistant stream failed (%s).", type(exc).__name__)
            yield _sse(
                "error",
                {"message": "Trợ lý đang gặp sự cố. Vui lòng thử lại sau."},
            )

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    )
