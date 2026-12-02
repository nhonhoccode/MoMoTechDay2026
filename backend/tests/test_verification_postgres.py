"""Real DB concurrency and privacy. Opt in only on an isolated database."""

import os
import uuid
import io
from concurrent.futures import ThreadPoolExecutor
from threading import Event
import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.skipif(
    not os.getenv("ANTAM_TEST_DATABASE_URL"), reason="requires isolated PostgreSQL"
)


@pytest.fixture
def env():
    from app.main import app
    from app.db.session import SessionLocal
    from app.integrations.feeds import ensure_sources
    from app.services.ml_classifier import classifier
    from app.core import rate_limit

    assert os.environ["ANTAM_TEST_DATABASE_URL"] == os.environ["DATABASE_URL"]
    rate_limit._redis = False
    rate_limit._memory.clear()
    with SessionLocal() as db:
        ensure_sources(db)
    if not classifier.is_ready:
        classifier.load_or_train()
    clients = [TestClient(app) for _ in range(3)]
    headers = []
    for client in clients:
        r = client.post(
            "/api/v1/auth/register",
            json={
                "email": f"{uuid.uuid4().hex}@example.com",
                "password": "Example#2026",
                "display_name": "Demo test",
            },
        )
        assert r.status_code == 201, r.text
        headers.append({"Authorization": "Bearer " + r.json()["access_token"]})
    return *clients, headers


def opened(env):
    a, b, c, h = env
    r = a.post(
        "/api/v1/sessions",
        headers=h[0],
        json={
            "recipient_label": "Demo",
            "amount_vnd": 500000,
            "purpose": "Mua sách",
            "questions": ["Khoản tiền dùng cho việc gì?"],
        },
    )
    assert r.status_code == 201, r.text
    sid = r.json()["id"]
    r = a.post(f"/api/v1/sessions/{sid}/publish", headers=h[0])
    assert r.status_code == 200, r.text
    return sid, r.json()["invitation_url"].split("#")[1]


def submitted(env):
    a, b, c, h = env
    sid, t = opened(env)
    r = b.post("/api/v1/invitations/redeem", json={"token": t})
    assert r.status_code == 200, r.text
    g = {"X-Session-Guest": r.json()["guest_credential"]}
    r = b.post(
        f"/api/v1/sessions/{sid}/responses",
        headers=g,
        json={"answers": ["Mua sách theo thỏa thuận."]},
    )
    assert r.status_code == 200, r.text
    return sid, g


def test_concurrent_redeem(env):
    a, b, c, h = env
    sid, t = opened(env)
    with ThreadPoolExecutor(2) as pool:
        results = list(
            pool.map(
                lambda client: client.post(
                    "/api/v1/invitations/redeem", json={"token": t}
                ).status_code,
                (b, c),
            )
        )
    assert sorted(results) == [200, 409]


def test_concurrent_decisions(env):
    a, b, c, h = env
    sid, g = submitted(env)
    r = a.post(f"/api/v1/sessions/{sid}/analyze", headers=h[0])
    assert r.status_code == 200, r.text

    def decide(value):
        return (
            TestClient(a.app)
            .post(
                f"/api/v1/sessions/{sid}/decision",
                headers=h[0],
                json={
                    "decision": value,
                    "expected_version": r.json()["version"],
                    "human_confirmed": True,
                    "acknowledge_incomplete": True,
                },
            )
            .status_code
        )

    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(decide, ("APPROVED", "REJECTED")))
    assert sorted(results) == [200, 409]


def test_cancel_during_analysis(env, monkeypatch):
    from app.services import verification as svc

    a, b, c, h = env
    sid, g = submitted(env)
    started = Event()
    release = Event()

    def slow(s):
        started.set()
        assert release.wait(10)
        return {"risk_level": "low", "summary_vi": "late"}

    monkeypatch.setattr(svc, "analyze_session", slow)
    with ThreadPoolExecutor(2) as pool:
        future = pool.submit(
            lambda: TestClient(a.app).post(
                f"/api/v1/sessions/{sid}/analyze", headers=h[0]
            )
        )
        assert started.wait(10)
        r = a.post(f"/api/v1/sessions/{sid}/cancel", headers=h[0])
        assert r.status_code == 200, r.text
        release.set()
        assert future.result().status_code == 409
    r = a.get(f"/api/v1/sessions/{sid}", headers=h[0]).json()
    assert r["status"] == "CANCELLED" and not r["analysis"]


def test_scan_owner_and_erasure(env, monkeypatch):
    from app.services import scanner

    def forbidden(*args, **kwargs):
        raise AssertionError("must not open URL")

    monkeypatch.setattr(scanner, "inspect_live", forbidden)
    a, b, c, h = env
    r = a.post(
        "/api/v1/scan/message",
        headers=h[0],
        json={"content": "Nội dung thử http://example.com"},
    )
    assert r.status_code == 200, r.text
    sid = r.json()["scan_id"]
    assert b.get("/api/v1/scan/" + sid, headers=h[1]).status_code == 404
    assert c.get("/api/v1/scan/" + sid).status_code == 404
    assert a.get("/api/v1/scan/" + sid, headers=h[0]).status_code == 200
    assert a.delete("/api/v1/history/scan/" + sid, headers=h[0]).status_code == 204
    assert a.get("/api/v1/scan/" + sid, headers=h[0]).status_code == 404


def test_guest_scan_cookie(env):
    a, b, c, h = env
    r = a.post("/api/v1/scan/message", json={"content": "Nội dung riêng tư."})
    assert r.status_code == 200, r.text
    sid = r.json()["scan_id"]
    assert a.get("/api/v1/scan/" + sid).status_code == 200
    assert b.get("/api/v1/scan/" + sid).status_code == 404
    assert not b.get("/api/v1/scan/history").json()["items"]


def test_qr_and_document_passive(env, monkeypatch):
    import qrcode
    from app.services import scanner

    monkeypatch.setattr(
        scanner, "inspect_live", lambda *args: pytest.fail("must not open QR URL")
    )
    a, b, c, h = env
    image = qrcode.make("https://example.com/qr")
    out = io.BytesIO()
    image.save(out, format="PNG")
    r = a.post(
        "/api/v1/scan/qr",
        headers=h[0],
        files={"file": ("qr.png", out.getvalue(), "image/png")},
    )
    assert r.status_code == 200, r.text
    assert (
        r.json()["decoded_qr"]["text"] == "https://example.com/qr"
        and not r.json()["decoded_qr"]["destination_opened"]
    )
    r = a.post(
        "/api/v1/scan/document",
        headers=h[0],
        files={"file": ("note.txt", "Mua sách 500.000 đồng".encode(), "text/plain")},
    )
    assert r.status_code == 200, r.text
    assert r.json()["document"]["text"] == "Mua sách 500.000 đồng"


def test_published_draft_and_private_history(env):
    a, b, c, h = env
    sid, t = opened(env)
    p = {
        "recipient_label": "Changed",
        "amount_vnd": 1000,
        "purpose": "New purpose",
        "questions": ["Mục đích gì?"],
    }
    assert a.patch(f"/api/v1/sessions/{sid}", json=p, headers=h[0]).status_code == 409
    assert all(
        row["id"] != sid
        for row in b.get("/api/v1/history", headers=h[1]).json()["items"]
    )
