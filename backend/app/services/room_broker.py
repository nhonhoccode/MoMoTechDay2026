"""Commit notifications via local queues + Redis pub/sub across API workers.
Only invalidations/presence are published; private message content stays in DB.
"""

import json
import logging
import queue
import threading
import time
import uuid
from contextlib import contextmanager
import redis
from sqlalchemy import event
from sqlalchemy.orm import Session
from app.core.config import settings

log = logging.getLogger(__name__)
_lock = threading.RLock()
_rooms: dict[str, set[queue.Queue]] = {}
_client = None
_failed_until = 0.0


def redis_client():
    global _client
    if _client is None:
        _client = redis.Redis.from_url(
            settings.redis_url, socket_connect_timeout=0.3, socket_timeout=1
        )
    return _client


def publish(room_id, payload=None):
    global _failed_until
    room_id = str(room_id)
    message = {
        **(payload or {"type": "session_changed"}),
        "event_id": str(uuid.uuid4()),
    }
    with _lock:
        for channel in tuple(_rooms.get(room_id, ())):
            try:
                channel.put_nowait(message)
            except queue.Full:
                # Collapse a slow consumer's backlog to a full DB refresh.
                while True:
                    try:
                        channel.get_nowait()
                    except queue.Empty:
                        break
                channel.put_nowait(
                    {"type": "session_changed", "event_id": str(uuid.uuid4())}
                )
    if time.monotonic() < _failed_until:
        return
    try:
        redis_client().publish("antam:room:" + room_id, json.dumps(message))
    except (redis.RedisError, OSError):
        _failed_until = time.monotonic() + 5
        log.warning(
            "Room Redis unavailable; local live updates remain active until reconnect."
        )


@contextmanager
def subscribe(room_id):
    room_id = str(room_id)
    channel = queue.Queue(maxsize=128)
    pubsub = None
    with _lock:
        _rooms.setdefault(room_id, set()).add(channel)
    try:
        try:
            pubsub = redis_client().pubsub(ignore_subscribe_messages=True)
            pubsub.subscribe("antam:room:" + room_id)
        except (redis.RedisError, OSError):
            if pubsub:
                pubsub.close()
            pubsub = None
        yield channel, pubsub
    finally:
        if pubsub:
            pubsub.close()
        with _lock:
            peers = _rooms.get(room_id, set())
            peers.discard(channel)
            if not peers:
                _rooms.pop(room_id, None)


def receive(subscription):
    channel, pubsub = subscription
    try:
        return channel.get_nowait()
    except queue.Empty:
        pass
    if pubsub:
        try:
            item = pubsub.get_message(timeout=0.5)
            if item and item["type"] == "message":
                return json.loads(item["data"])
        except (redis.RedisError, OSError, ValueError):
            pass
    try:
        return channel.get(timeout=0.25)
    except queue.Empty:
        return None


@event.listens_for(Session, "after_commit")
def after_commit(db):
    for sid in db.info.pop("room_changes", set()):
        publish(sid)


@event.listens_for(Session, "after_rollback")
def after_rollback(db):
    db.info.pop("room_changes", None)
