"""Authenticated room WebSocket: credentials travel in its first frame, never URL."""

import asyncio
import json
import time
import uuid
from collections import deque
from contextlib import suppress
from datetime import datetime, timezone
from urllib.parse import urlsplit
import jwt
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    WebSocket,
    WebSocketDisconnect,
)
from pydantic import ValidationError
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool
from app.core.config import settings
from app.core.security import decode_token, get_current_user_optional
from app.db.session import SessionLocal, get_db
from app.models.user import User
from app.models.verification import VerificationSession
from app.schemas.verification import ChatMessageCreate
from app.services import chat, verification as svc, room_broker as broker
from app.api.v1.routers.verification import credential

router = APIRouter(tags=["room"])


def room_session_factory():
    return SessionLocal


def actor(db, token, guest):
    if token:
        try:
            payload = decode_token(token)
            uid = uuid.UUID(payload.get("sub", ""))
        except (jwt.PyJWTError, ValueError, TypeError, AttributeError):
            if guest:
                return None
            raise HTTPException(401, "Phiên đăng nhập đã hết hạn.")
        user = db.scalar(
            select(User).where(
                User.id == uid, User.is_active.is_(True), User.deleted_at.is_(None)
            )
        )
        if not user:
            raise HTTPException(401, "Tài khoản không còn quyền truy cập.")
        return user
    if not guest:
        raise HTTPException(401, "Cần đăng nhập hoặc quyền tham gia phòng.")
    return None


def origin_allowed(ws):
    origin = ws.headers.get("origin")
    if not origin:
        return settings.app_env != "production"
    allowed = set(settings.cors_origins) | {settings.public_web_url.rstrip("/")}
    # Same-origin requests through an explicitly addressed reverse proxy.
    host = ws.headers.get("host", "")
    parsed = urlsplit(origin)
    return origin.rstrip("/") in allowed or (
        parsed.scheme in ("http", "https") and parsed.netloc == host
    )


@router.get("/sessions/{sid}/messages")
def messages(
    sid: uuid.UUID,
    before_sequence: int | None = Query(default=None, ge=1),
    limit: int = Query(default=50, ge=1, le=100),
    db=Depends(get_db),
    user=Depends(get_current_user_optional),
    guest=Depends(credential),
):
    s = svc.get_locked(db, sid)
    svc.access(db, s, user, guest)
    items = chat.recent(db, sid, limit, before_sequence)
    return {"items": items, "has_more": bool(items and items[0]["sequence"] > 1)}


@router.websocket("/sessions/{sid}/ws")
async def room(ws: WebSocket, sid: uuid.UUID, factory=Depends(room_session_factory)):
    if not origin_allowed(ws):
        await ws.close(code=1008)
        return
    await ws.accept()
    token = None
    guest = None
    role = None
    connection_id = str(uuid.uuid4())
    send_lock = asyncio.Lock()
    tasks = []

    async def send(payload):
        async with send_lock:
            await ws.send_json(payload)

    def operation(kind, payload=None):
        with factory() as db:
            user = actor(db, token, guest)
            if kind == "message":
                return chat.send(db, sid, payload, user, guest)
            s = svc.get_locked(db, sid)
            member_role = svc.access(db, s, user, guest)
            return svc.snapshot(db, s, member_role)

    async def announce(online=True):
        await run_in_threadpool(
            broker.publish,
            sid,
            {
                "type": "presence",
                "role": role,
                "connection_id": connection_id,
                "online": online,
            },
        )

    try:
        raw = await asyncio.wait_for(ws.receive_text(), timeout=8)
        if len(raw) > 8192:
            raise HTTPException(401, "Thông tin kết nối không hợp lệ.")
        auth = json.loads(raw)
        if not isinstance(auth, dict) or auth.get("type") != "authenticate":
            raise HTTPException(401, "Cần xác thực kết nối.")
        token = auth.get("access_token")
        guest = auth.get("guest_credential")
        if token is not None and (not isinstance(token, str) or len(token) > 4096):
            raise HTTPException(401, "Token không hợp lệ.")
        if guest is not None and (
            not isinstance(guest, str) or not 32 <= len(guest) <= 200
        ):
            raise HTTPException(401, "Quyền tham gia không hợp lệ.")
        # Subscribe before loading so a commit racing the initial snapshot is replayed.
        with broker.subscribe(sid) as subscription:
            initial = await run_in_threadpool(operation, "snapshot")
            role = initial["role"]
            await send({"type": "snapshot", "session": initial})
            if initial["status"] in svc.FINAL:
                await ws.close(code=1000)
                return
            await announce()
            await run_in_threadpool(
                broker.publish,
                sid,
                {"type": "presence_request", "connection_id": connection_id},
            )

            async def outgoing():
                seen = set()
                order = deque()
                last_check = time.monotonic()
                expires = initial.get("expires_at")
                while True:
                    update = await run_in_threadpool(broker.receive, subscription)
                    refresh = False
                    if update:
                        eid = update.get("event_id")
                        if eid in seen:
                            continue
                        seen.add(eid)
                        order.append(eid)
                        if len(order) > 256:
                            seen.discard(order.popleft())
                        kind = update.get("type")
                        if kind == "session_changed":
                            refresh = True
                        elif (
                            kind == "presence_request"
                            and update.get("connection_id") != connection_id
                        ):
                            await announce()
                        elif (
                            kind in ("presence", "typing")
                            and update.get("connection_id") != connection_id
                        ):
                            await send(update)
                    deadline = expires and datetime.now(
                        timezone.utc
                    ) >= datetime.fromisoformat(expires)
                    if refresh or deadline or time.monotonic() - last_check >= 15:
                        current = await run_in_threadpool(operation, "snapshot")
                        expires = current.get("expires_at")
                        await send({"type": "snapshot", "session": current})
                        last_check = time.monotonic()
                        if current["status"] in svc.FINAL:
                            await send({"type": "closed", "status": current["status"]})
                            return
                        await announce()

            async def incoming():
                ticks = deque()
                last_typing = 0.0
                while True:
                    raw = await ws.receive_text()
                    if len(raw) > 8192:
                        raise HTTPException(413, "Tin nhắn vượt quá giới hạn.")
                    stamp = time.monotonic()
                    while ticks and ticks[0] < stamp - 60:
                        ticks.popleft()
                    ticks.append(stamp)
                    if len(ticks) > 180:
                        raise HTTPException(429, "Quá nhiều thao tác trong phòng chat.")
                    client_id = None
                    try:
                        body = json.loads(raw)
                        if not isinstance(body, dict):
                            raise ValueError("Invalid frame")
                        kind = body.get("type")
                        client_id = body.get("client_message_id")
                        if kind == "message":
                            p = ChatMessageCreate.model_validate(body)
                            saved = await run_in_threadpool(operation, "message", p)
                            await send({"type": "message_ack", "message": saved})
                        elif kind == "typing":
                            if stamp - last_typing >= 1:
                                # Recheck access/hard expiry before publishing even ephemeral events.
                                current = await run_in_threadpool(operation, "snapshot")
                                if current["status"] not in svc.FINAL:
                                    await run_in_threadpool(
                                        broker.publish,
                                        sid,
                                        {
                                            "type": "typing",
                                            "role": role,
                                            "connection_id": connection_id,
                                        },
                                    )
                                last_typing = stamp
                        elif kind == "ping":
                            current = await run_in_threadpool(operation, "snapshot")
                            await send({"type": "snapshot", "session": current})
                            if current["status"] in svc.FINAL:
                                await send(
                                    {"type": "closed", "status": current["status"]}
                                )
                                return
                        else:
                            raise ValueError("Unknown event")
                    except (ValueError, ValidationError):
                        await send(
                            {
                                "type": "error",
                                "code": 422,
                                "detail": "Tin nhắn không đúng định dạng.",
                                "client_message_id": client_id
                                if isinstance(client_id, str) and len(client_id) <= 36
                                else None,
                            }
                        )
                    except HTTPException as exc:
                        if exc.status_code in (401, 403, 404):
                            raise
                        await send(
                            {
                                "type": "error",
                                "code": exc.status_code,
                                "detail": exc.detail,
                                "client_message_id": client_id,
                            }
                        )

            tasks = [asyncio.create_task(outgoing()), asyncio.create_task(incoming())]
            done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                task.result()
    except (WebSocketDisconnect, RuntimeError):
        pass
    except (HTTPException, asyncio.TimeoutError, ValueError) as exc:
        code = exc.status_code if isinstance(exc, HTTPException) else 401
        detail = (
            exc.detail
            if isinstance(exc, HTTPException)
            else "Không thể xác thực phòng chat."
        )
        closed_status = None
        if role:

            def closure():
                with factory() as db:
                    current = db.get(VerificationSession, sid)
                    if not current or current.deleted_at:
                        return None
                    if current.status in svc.FINAL:
                        return current.status
                    if current.expires_at and svc.now(db) >= svc.utc(
                        current.expires_at
                    ):
                        return "EXPIRED"
                    return None

            closed_status = await run_in_threadpool(closure)
        with suppress(RuntimeError, WebSocketDisconnect):
            await send(
                {"type": "closed", "status": closed_status}
                if closed_status
                else {"type": "unavailable", "code": code, "detail": detail}
            )
    finally:
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        if role:
            await announce(False)
        with suppress(RuntimeError, WebSocketDisconnect):
            await ws.close(code=1000 if role else 4401)
