from datetime import datetime, timedelta, timezone

from app.models.analysis import ScanHistory
from app.models.verification import VerificationSession
from .test_verification import env  # noqa: F401


def test_mixed_history_has_one_stable_page_and_no_other_accounts(env):  # noqa: F811
    client, db, users, headers = env
    ScanHistory.__table__.create(db.bind)
    start = datetime.now(timezone.utc)
    expected = []
    for i in range(8):
        stamp = start + timedelta(seconds=i)
        if i % 2:
            row = ScanHistory(
                user_id=users[0].id,
                scan_type="message",
                input_preview=f"fake scan {i}",
                created_at=stamp,
            )
        else:
            row = VerificationSession(
                sender_id=users[0].id,
                recipient_label=f"Demo {i}",
                amount_vnd=1000,
                purpose="Mua sách demo",
                questions=[],
                status="DRAFT",
                created_at=stamp,
            )
        db.add(row)
        db.flush()
        expected.insert(0, str(row.id))
    outsider = ScanHistory(
        user_id=users[1].id,
        scan_type="message",
        input_preview="other account",
        created_at=start + timedelta(days=1),
    )
    db.add(outsider)
    db.commit()
    found = []
    for offset in (0, 3, 6):
        response = client.get(
            f"/api/v1/history?limit=3&offset={offset}", headers=headers[0]
        )
        assert response.status_code == 200, response.text
        body = response.json()
        assert len(body["items"]) <= 3
        assert body["has_more"] is (offset < 6)
        found.extend(item["id"] for item in body["items"])
    assert found == expected
    assert str(outsider.id) not in found


def test_recipient_delivery_checks_existing_account_without_exposing_profile(env):  # noqa: F811
    client, db, users, headers = env
    result = client.post(
        "/api/v1/sessions/recipient", json={"email": users[1].email}, headers=headers[0]
    )
    assert result.status_code == 200
    assert result.json() == {"available": True}
    missing = client.post(
        "/api/v1/sessions/recipient",
        json={"email": "unregistered@example.com"},
        headers=headers[0],
    )
    assert missing.json() == {"available": False}
