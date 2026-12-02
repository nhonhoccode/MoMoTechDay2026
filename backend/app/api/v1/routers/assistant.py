from fastapi import APIRouter, Depends, HTTPException, Request

from app.core.config import settings
from app.core.rate_limit import enforce
from app.core.security import get_current_user
from app.schemas.assistant import AssistantRequest
from app.services import assistant as service
from app.services.ai_gateway import AnalysisUnavailable

router = APIRouter(prefix="/assistant", tags=["assistant"])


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
