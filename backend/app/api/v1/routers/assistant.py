import json
import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.core.rate_limit import concurrent_slot, enforce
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


# One account answering one question at a time. Streams are long-lived, so the
# per-minute rule alone would still allow a window's worth to run in parallel.
MAX_CONCURRENT_STREAMS = 2


@router.post("/chat")
def chat(
    payload: AssistantRequest,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    enforce(
        request, settings.rate_limit_ai, "assistant:" + str(user.id), include_ip=False
    )
    try:
        return service.chat(payload, db, user)
    except AnalysisUnavailable as exc:
        raise HTTPException(503, str(exc))


@router.post("/chat/stream")
async def chat_stream(
    payload: AssistantRequest,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    enforce(
        request, settings.rate_limit_ai, "assistant:" + str(user.id), include_ip=False
    )
    # Taken here, not inside the generator, so exceeding it is a plain 429
    # instead of a 200 that carries an error. Starlette closes the generator on
    # client disconnect, so the slot is released either way.
    slot = concurrent_slot("assistant:" + str(user.id), MAX_CONCURRENT_STREAMS)
    slot.__enter__()
    # Read while the request's DB session is guaranteed open; the generator
    # below runs after this function returns.
    try:
        activity = service.recent_activity(db, user)
    except Exception:
        slot.__exit__(None, None, None)
        raise

    async def events():
        # Any failure after the first delta leaves partially streamed text on
        # screen that was never validated. `discard` tells the client to drop
        # it rather than keep it as a truncated answer.
        streamed = False
        try:
            yield _sse("status", {"message": "Đang đọc tình huống của bạn…"})
            try:
                async for event, data in service.stream_chat(payload, activity):
                    if event == "delta":
                        streamed = True
                    yield _sse(event, data)
            except AnalysisUnavailable as exc:
                yield _sse("error", {"message": str(exc), "discard": streamed})
            except Exception as exc:
                log.warning("Assistant stream failed (%s).", type(exc).__name__)
                yield _sse(
                    "error",
                    {
                        "message": "Trợ lý đang gặp sự cố. Vui lòng thử lại sau.",
                        "discard": streamed,
                    },
                )
        finally:
            slot.__exit__(None, None, None)

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    )
