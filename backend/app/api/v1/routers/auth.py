from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.rate_limit import auth_limit, client_fingerprint
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.db.session import get_db
from app.models.community import AuditLog
from app.models.user import User
from app.schemas.common import LoginRequest, RegisterRequest, TokenResponse

router = APIRouter(prefix="/auth", tags=["auth"])


def _user_dict(user: User) -> dict:
    return {
        "id": str(user.id),
        "email": user.email,
        "display_name": user.display_name,
        "role": user.role,
    }


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    auth_limit(request)
    email = payload.email.lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="Email đã được đăng ký.")
    user = User(
        email=email,
        display_name=payload.display_name or email.split("@")[0],
        password_hash=hash_password(payload.password),
        role="user",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    db.add(AuditLog(actor_id=user.id, actor_role=user.role, action="auth.register",
                    entity_type="user", entity_id=str(user.id),
                    ip_hash=client_fingerprint(request)))
    db.commit()
    return TokenResponse(
        access_token=create_access_token(str(user.id), user.role),
        expires_in=settings.jwt_expire_minutes * 60,
        user=_user_dict(user),
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    auth_limit(request)
    user = db.query(User).filter(User.email == payload.email.lower(), User.deleted_at.is_(None)).first()
    if not user or not verify_password(payload.password, user.password_hash) or not user.is_active:
        raise HTTPException(status_code=401, detail="Email hoặc mật khẩu không đúng.")
    db.add(AuditLog(actor_id=user.id, actor_role=user.role, action="auth.login",
                    entity_type="user", entity_id=str(user.id),
                    ip_hash=client_fingerprint(request)))
    db.commit()
    return TokenResponse(
        access_token=create_access_token(str(user.id), user.role),
        expires_in=settings.jwt_expire_minutes * 60,
        user=_user_dict(user),
    )


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return _user_dict(user)
