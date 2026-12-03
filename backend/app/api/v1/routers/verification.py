import uuid
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.config import settings
from app.core.rate_limit import enforce
from app.core.security import get_current_user, get_current_user_optional
from app.schemas.verification import (
    SessionCreate,
    ResponseCreate,
    RedeemRequest,
    DecisionRequest,
    QuestionRequest,
    RecipientLookup,
)
from app.services import verification as svc
from app.schemas.verification import (
    VerificationQuestionCreate,
    VerificationAnswerCreate,
    VerificationAnswerReview,
    TransactionConfirmation,
)
from app.services import verification_flow as flow

from app.services.verification_ai import suggest_questions, AnalysisUnavailable

router = APIRouter(tags=["verification"])


@router.post("/sessions/recipient")
def recipient_lookup(
    p: RecipientLookup,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    from sqlalchemy import select
    from app.models.user import User

    enforce(request, settings.rate_limit_session, "recipient_lookup:" + str(user.id))
    email = str(p.email).strip().lower()
    # Creating the session would be refused anyway ("Người nhận phải khác người
    # gửi."), so do not promise direct delivery to the caller's own account.
    if email == (user.email or "").strip().lower():
        return {"available": False}
    available = db.scalar(
        select(User.id).where(
            User.email == email,
            User.deleted_at.is_(None),
            User.is_active.is_(True),
        )
    )
    return {"available": available is not None}


def credential(x_session_guest: str | None = Header(default=None)):
    if x_session_guest and len(x_session_guest) > 200:
        raise HTTPException(400, "Quyền tham gia không hợp lệ.")
    return x_session_guest


@router.post("/sessions/questions")
def questions(p: QuestionRequest, request: Request, user=Depends(get_current_user)):
    enforce(request, settings.rate_limit_ai, "questions:" + str(user.id))
    try:
        return suggest_questions(p.purpose, p.relation, p.variant)
    except AnalysisUnavailable as exc:
        raise HTTPException(503, str(exc))


@router.post("/sessions", status_code=201)
def create(
    p: SessionCreate,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    enforce(request, settings.rate_limit_session, "sessions:" + str(user.id))
    return svc.create(db, p, user)


@router.post("/sessions/{sid}/publish")
def publish(
    sid: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    enforce(request, settings.rate_limit_session, "publish:" + str(user.id))
    return svc.publish(db, sid, user)


@router.post("/invitations/redeem")
def redeem(
    p: RedeemRequest,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
):
    enforce(request, "10/minute", "redeem")
    return svc.redeem(db, p.token, user)


@router.get("/sessions/{sid}")
def detail(
    sid: uuid.UUID,
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
    guest=Depends(credential),
):
    s = svc.get_locked(db, sid)
    role = svc.access(db, s, user, guest)
    return svc.snapshot(db, s, role)


@router.post("/sessions/{sid}/responses")
def responses(
    sid: uuid.UUID,
    p: ResponseCreate,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
    guest=Depends(credential),
):
    enforce(request, settings.rate_limit_session, "responses")
    return svc.respond(db, sid, p, user, guest)


@router.post("/sessions/{sid}/analyze")
def analyze(
    sid: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    enforce(request, settings.rate_limit_ai, "analyze:" + str(user.id))
    return svc.analyze(db, sid, user)


@router.post("/sessions/{sid}/decision")
def decision(
    sid: uuid.UUID,
    p: DecisionRequest,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    return svc.decide(db, sid, p.decision, user, **p.model_dump(exclude={"decision"}))


@router.post("/sessions/{sid}/cancel")
def cancel(
    sid: uuid.UUID, db: Session = Depends(get_db), user=Depends(get_current_user)
):
    return svc.cancel(db, sid, user)


@router.post("/sessions/{sid}/qr")
def invitation_qr(
    sid: uuid.UUID,
    p: RedeemRequest,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    import qrcode
    import qrcode.image.svg
    from fastapi.responses import Response
    from sqlalchemy import select
    from app.models.verification import Invitation

    s = svc.get_locked(db, sid)
    if svc.access(db, s, user, None) != "sender":
        raise HTTPException(403, "Chỉ người gửi được chia sẻ.")
    svc.fresh(db, s)
    inv = db.scalar(
        select(Invitation).where(
            Invitation.session_id == sid,
            Invitation.token_hash == svc.digest(p.token),
            Invitation.revoked_at.is_(None),
            Invitation.redeemed_at.is_(None),
        )
    )
    if not inv or s.status != "OPEN":
        raise HTTPException(409, "Link không còn hiệu lực.")
    img = qrcode.make(
        settings.public_web_url.rstrip("/") + "/join#" + p.token,
        image_factory=qrcode.image.svg.SvgPathImage,
    )
    return Response(
        img.to_string(),
        media_type="image/svg+xml",
        headers={"Cache-Control": "no-store"},
    )


@router.patch("/sessions/{sid}")
def edit_draft(
    sid: uuid.UUID,
    p: SessionCreate,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    return svc.edit_draft(db, sid, p, user)


@router.post("/sessions/{sid}/questions")
def ask_in_room(
    sid: uuid.UUID,
    p: VerificationQuestionCreate,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
    guest=Depends(credential),
):
    enforce(request, "30/minute", "verification_questions")
    return flow.ask(db, sid, p, user, guest)


@router.post("/sessions/{sid}/questions/{qid}/answer")
def answer_in_room(
    sid: uuid.UUID,
    qid: uuid.UUID,
    p: VerificationAnswerCreate,
    request: Request,
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
    guest=Depends(credential),
):
    enforce(request, "60/minute", "verification_answers")
    return flow.answer(db, sid, qid, p, user, guest)


@router.post("/sessions/{sid}/questions/{qid}/review")
def review_in_room(
    sid: uuid.UUID,
    qid: uuid.UUID,
    p: VerificationAnswerReview,
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
    guest=Depends(credential),
):
    return flow.review(db, sid, qid, p, user, guest)


@router.post("/sessions/{sid}/confirm-transaction")
def confirm_transaction(
    sid: uuid.UUID,
    p: TransactionConfirmation,
    db: Session = Depends(get_db),
    user=Depends(get_current_user_optional),
    guest=Depends(credential),
):
    return flow.confirm(db, sid, p, user, guest)
