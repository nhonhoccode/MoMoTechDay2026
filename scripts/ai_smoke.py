"""Exercise the configured external model using synthetic inputs only."""

import json
import os
import sys
import time
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
sys.path.insert(0, str(ROOT / "backend"))

from app.core.config import settings  # noqa: E402
from app.schemas.assistant import AssistantRequest  # noqa: E402
from app.services.assistant import chat  # noqa: E402
from app.services.verification_ai import analyze_session, suggest_questions  # noqa: E402


def main():
    if settings.llm_provider == "template" or not settings.llm_api_key:
        raise SystemExit(
            "Configure LLM_PROVIDER and credentials in the ignored .env first."
        )
    output = ROOT / "artifacts" / "ai-integration"
    output.mkdir(parents=True, exist_ok=True)
    cases = []

    def check(name, callback):
        start = time.monotonic()
        result = callback()
        assert result.get("provider") != "template", (
            "External AI unexpectedly fell back."
        )
        cases.append(
            {
                "case": name,
                "seconds": round(time.monotonic() - start, 2),
                "result": result,
            }
        )
        print(name, "seconds=" + str(cases[-1]["seconds"]), flush=True)
        return result

    def authenticated_api():
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker
        from sqlalchemy.pool import StaticPool
        from app.api.v1.routers import assistant as assistant_router
        from app.core import rate_limit
        from app.core.security import create_access_token
        from app.db.session import get_db
        from app.models.user import User

        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        User.__table__.create(engine)
        factory = sessionmaker(bind=engine, expire_on_commit=False)
        with factory() as db:
            user = User(
                email="synthetic-ai-smoke@example.com",
                display_name="AI smoke demo",
                password_hash="unused",
                role="user",
            )
            db.add(user)
            db.commit()
            token = create_access_token(str(user.id), user.role)
        app = FastAPI()
        app.include_router(assistant_router.router, prefix="/api/v1")

        def database():
            with factory() as db:
                yield db

        app.dependency_overrides[get_db] = database
        old_redis = rate_limit._redis
        rate_limit._redis = False
        try:
            with TestClient(app) as client:
                response = client.post(
                    "/api/v1/assistant/chat",
                    headers={"Authorization": "Bearer " + token},
                    json={
                        "messages": [
                            {
                                "role": "user",
                                "content": "Tình huống giả lập: người tuyển cộng tác viên yêu cầu đóng tiền làm nhiệm vụ. Tôi nên đối chiếu điều gì?",
                            }
                        ]
                    },
                )
                assert response.status_code == 200, (
                    "Authenticated assistant API did not succeed."
                )
                return response.json()
        finally:
            rate_limit._redis = old_redis
            engine.dispose()

    check(
        "initial_questions",
        lambda: suggest_questions(
            "Chuyển viện phí cho mẹ; cần đối chiếu qua kênh liên lạc đã biết.",
            "gia_dinh",
        ),
    )
    first = check(
        "assistant_initial_turn",
        lambda: chat(
            AssistantRequest(
                messages=[
                    {
                        "role": "user",
                        "content": "Tôi định đặt cọc mua điện thoại từ người mới quen qua mạng. Gợi ý câu hỏi xác thực ban đầu giúp tôi.",
                    }
                ]
            )
        ),
    )
    assert first["suggested_questions"], "No initial question returned."
    check(
        "assistant_follow_up",
        lambda: chat(
            AssistantRequest(
                messages=[
                    {
                        "role": "user",
                        "content": "Tôi định đặt cọc mua điện thoại qua mạng.",
                    },
                    {"role": "assistant", "content": first["reply"]},
                    {
                        "role": "user",
                        "content": "Người bán không chịu gọi lại và giục tôi chuyển ngay. Tôi nên đối chiếu điều gì?",
                    },
                ]
            )
        ),
    )
    session = SimpleNamespace(
        purpose="Mua sách theo thỏa thuận 500.000 VND",
        amount_vnd=500000,
        questions=["Khoản tiền dùng cho việc gì?"],
        responses={"recipient": ["Mua sách theo thỏa thuận, số tiền 500.000 VND."]},
        counter_questions=[],
        chat_messages=[],
        verification_questions=[],
    )
    check("session_assessment", lambda: analyze_session(session))
    check("authenticated_assistant_api", authenticated_api)
    (output / "live-model-smoke.json").write_text(
        json.dumps(
            {
                "model": settings.llm_model,
                "data": "synthetic demo only",
                "cases": cases,
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    print("All external model checks passed. No credential values were displayed.")


if __name__ == "__main__":
    main()
