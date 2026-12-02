"""Idempotent seeding.

Two kinds of data are inserted and they are labelled differently:

  * TRAINING CORPUS (`message_samples`) — curated, human-written Vietnamese
    samples modelled on publicly reported scam patterns. `source` is recorded as
    `curated_synthetic`; they are NOT captured real victim data.
  * DEMO DATA (`is_demo = True`) — a demo admin account, a few community phone
    reports and demo URL records, so the judges see a populated UI. Everything
    demo-flagged is marked in the API responses and can be removed with
    `python -m app.seeds.seed --purge-demo`.
"""
from __future__ import annotations

import argparse
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.security import content_sha256, hash_password
from app.db.session import SessionLocal
from app.models.analysis import MessageSample
from app.models.community import UserReport
from app.models.intelligence import PhoneIntelligence, PhoneReport, UrlIntelligence
from app.models.user import User
from app.services import phone_service
from app.services.ml_classifier import load_corpus
from app.services.normalize import normalize_url

log = logging.getLogger(__name__)

DEMO_USERS = [
    ("admin@trustlens.demo", "TrustLens#2026", "Quản trị viên demo", "admin"),
    ("analyst@trustlens.demo", "TrustLens#2026", "Chuyên viên phân tích demo", "analyst"),
    ("demo@trustlens.demo", "TrustLens#2026", "Người dùng demo", "user"),
    # Ordinary users so the sender/receiver flow can be demonstrated with two
    # real logins side by side (e.g. one normal window, one incognito).
    # Each one backs an entry in the demo address book on /transfer, so a
    # verification request is delivered straight to their account instead of the
    # sender having to copy a link around.
    ("an@trustlens.demo", "TrustLens#2026", "Nguyễn Văn An", "user"),
    ("binh@trustlens.demo", "TrustLens#2026", "Trần Thị Bình", "user"),
    ("me@trustlens.demo", "TrustLens#2026", "Mẹ", "user"),
    ("shop@trustlens.demo", "TrustLens#2026", "Shop bán iPhone (Facebook)", "user"),
    ("ctv@trustlens.demo", "TrustLens#2026", "Người tuyển CTV (Zalo)", "user"),
]

# DEMO community phone reports (clearly fictional numbers in the +84 test range).
DEMO_PHONE_REPORTS = [
    ("+84900000111", "government_impersonation", "Gọi tự xưng cán bộ công an, yêu cầu chuyển tiền vào tài khoản tạm giữ.", "verified_threat", 3),
    ("+84900000111", "government_impersonation", "Giọng nam, đọc đúng tên và CCCD, dọa khởi tố nếu không hợp tác.", "suspicious", 1),
    ("+84900000222", "job_scam", "Mời làm cộng tác viên chốt đơn Shopee, yêu cầu nạp 300k nhiệm vụ đầu.", "suspicious", 2),
    ("+84900000333", "banking_phishing", "Tự xưng nhân viên ngân hàng, yêu cầu đọc mã OTP để 'mở khóa' tài khoản.", "verified_threat", 2),
    ("+84900000444", "prize_scam", "Thông báo trúng xe máy, yêu cầu nộp phí hồ sơ 2 triệu.", "new_report", 1),
    ("+84900000555", "spam_call", "Gọi quảng cáo bất động sản nhiều lần trong ngày.", "unverified", 1),
]

DEMO_URLS = [
    ("http://vcb-capnhat-sinhtrac.top/login", "phishing", "phishing", 80),
    ("http://techcom-verify.online/secure", "phishing", "phishing", 78),
    ("http://nhanqua-trian2026.xyz/", "phishing", "prize_scam_landing", 70),
    ("http://csgt-nopphat.top/pay", "phishing", "government_impersonation", 76),
    ("http://update-app-banking.click/app.apk", "malware", "malware_distribution", 82),
]

DEMO_REPORTS = [
    ("url", "http://vcb-capnhat-sinhtrac.top/login", "banking_phishing",
     "Nhận được SMS kèm link này, giao diện giống hệt trang ngân hàng thật.", "verified_threat"),
    ("message", "Tai khoan cua ban se bi khoa trong 24h, dang nhap de xac thuc sinh trac hoc.",
     "banking_phishing", "Tin nhắn brandname giả, nội dung giục gấp.", "suspicious"),
    ("phone", "+84900000111", "government_impersonation",
     "Gọi dọa khởi tố, yêu cầu chuyển tiền vào 'tài khoản tạm giữ'.", "verified_threat"),
]


def seed_users(db: Session) -> int:
    created = 0
    for email, password, name, role in DEMO_USERS:
        if db.query(User).filter(User.email == email).first():
            continue
        db.add(User(email=email, display_name=name, password_hash=hash_password(password),
                    role=role, is_demo=True))
        created += 1
    db.commit()
    return created


def seed_corpus(db: Session) -> int:
    created = 0
    rows = load_corpus()
    total = len(rows)
    for idx, (text_value, label) in enumerate(rows):
        h = content_sha256(text_value)
        if db.query(MessageSample).filter(MessageSample.content_sha256 == h).first():
            continue
        db.add(MessageSample(
            content=text_value,
            content_sha256=h,
            label=label,
            language="vi",
            source="curated_synthetic",
            source_licence="TrustLens internal corpus — viết tay dựa trên mẫu lừa đảo đã được công bố công khai.",
            verified=True,
            confidence=100,
            split="test" if idx % 4 == 3 else "train",
            is_demo=False,
        ))
        created += 1
    db.commit()
    if created:
        log.info("Seeded %s/%s corpus samples.", created, total)
    return created


def seed_demo_phones(db: Session) -> int:
    created = 0
    now = datetime.now(timezone.utc)
    for idx, (number, category, description, status, days_ago) in enumerate(DEMO_PHONE_REPORTS):
        info, phone = phone_service.get_or_create_phone(db, number)
        if not phone:
            continue
        phone.is_demo = True
        existing = (
            db.query(PhoneReport)
            .filter(
                PhoneReport.phone_id == phone.id,
                PhoneReport.description_sha256 == content_sha256(description),
            )
            .first()
        )
        if existing:
            continue
        report = PhoneReport(
            phone_id=phone.id,
            reporter_fingerprint=f"demo-reporter-{idx}",
            scam_category=category,
            description=description,
            description_sha256=content_sha256(description),
            status=status,
            is_demo=True,
            trust_weight=50,
            created_at=now - timedelta(days=days_ago),
        )
        db.add(report)
        created += 1
        db.commit()
        phone_service.recompute(db, phone)
    return created


def seed_demo_urls(db: Session) -> int:
    created = 0
    now = datetime.now(timezone.utc)
    for url, verdict, threat_type, confidence in DEMO_URLS:
        info = normalize_url(url)
        if not info:
            continue
        h = content_sha256(info["normalized"])
        import hashlib

        sha = hashlib.sha256(info["normalized"].encode()).hexdigest()
        exists = (
            db.query(UrlIntelligence)
            .filter(UrlIntelligence.url_sha256 == sha, UrlIntelligence.source_slug == "trustlens_community")
            .first()
        )
        if exists:
            continue
        db.add(UrlIntelligence(
            url=info["normalized"],
            url_sha256=sha,
            host=info["host"],
            registered_domain=info["registered_domain"],
            source_slug="trustlens_community",
            verdict=verdict,
            threat_type=threat_type,
            confidence=confidence,
            evidence={"origin": "DEMO DATA — do nhóm TrustLens tạo để minh họa, không phải URL thu thập thật."},
            first_seen=now - timedelta(days=5),
            last_seen=now,
            is_demo=True,
        ))
        created += 1
    db.commit()
    return created


def seed_demo_reports(db: Session) -> int:
    created = 0
    admin = db.query(User).filter(User.role == "admin").first()
    for entity_type, value, category, description, status in DEMO_REPORTS:
        entity_hash = content_sha256(f"{entity_type}:{value}")
        if db.query(UserReport).filter(UserReport.entity_hash == entity_hash).first():
            continue
        db.add(UserReport(
            reporter_fingerprint="demo-reporter",
            entity_type=entity_type,
            entity_value=value,
            entity_hash=entity_hash,
            scam_category=category,
            description=description,
            status=status,
            is_public=True,
            moderated_by=admin.id if admin else None,
            moderated_at=datetime.now(timezone.utc),
            moderation_note="DEMO DATA — đã duyệt sẵn để minh họa giao diện.",
            is_demo=True,
        ))
        created += 1
    db.commit()
    return created


def load_training_pairs(db: Session) -> list[tuple[str, str]]:
    rows = db.query(MessageSample).filter(MessageSample.deleted_at.is_(None)).all()
    return [(r.content, r.label) for r in rows]


def run_seed(db: Session) -> dict:
    result = {
        "users": seed_users(db),
        "corpus_samples": seed_corpus(db),
        "demo_phone_reports": seed_demo_phones(db),
        "demo_urls": seed_demo_urls(db),
        "demo_reports": seed_demo_reports(db),
    }
    log.info("Seed result: %s", result)
    return result


def purge_demo(db: Session) -> dict:
    counts = {
        "url_intelligence": db.query(UrlIntelligence).filter(UrlIntelligence.is_demo.is_(True)).delete(),
        "phone_reports": db.query(PhoneReport).filter(PhoneReport.is_demo.is_(True)).delete(),
        "user_reports": db.query(UserReport).filter(UserReport.is_demo.is_(True)).delete(),
        "phone_intelligence": db.query(PhoneIntelligence).filter(PhoneIntelligence.is_demo.is_(True)).delete(),
        "users": db.query(User).filter(User.is_demo.is_(True)).delete(),
    }
    db.commit()
    return counts


if __name__ == "__main__":
    from app.core.logging import configure_logging

    configure_logging()
    parser = argparse.ArgumentParser(description="TrustLens seeding")
    parser.add_argument("--purge-demo", action="store_true", help="Xóa toàn bộ dữ liệu DEMO")
    args = parser.parse_args()
    session = SessionLocal()
    try:
        print(purge_demo(session) if args.purge_demo else run_seed(session))
    finally:
        session.close()
