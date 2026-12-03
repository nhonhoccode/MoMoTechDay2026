import os

import pytest

from app.core.config import settings

_PROVIDER_ENV = frozenset((
    "LLM_API_KEY",
    "LLM_BASE_URL",
    "LLM_MODEL",
    "LLM_PROVIDER",
    "API_KEY",
    "BASE_URL",
    "MODEL",
))


@pytest.fixture(autouse=True)
def offline_llm(monkeypatch):
    """No test may reach a real model.

    A deployed container is configured with a working provider, so running the
    suite there used to call the paid API for real: `suggest_questions` and
    `analyze_session` both branch on `llm_api_key` being set. That made four
    tests fail against live output, billed every run, and printed the live key
    into the assertion diff on failure.

    Tests that exercise a provider set these attributes themselves; because
    they share this function-scoped monkeypatch and run afterwards, their
    values still win.
    """
    monkeypatch.setattr(settings, "llm_provider", "template")
    monkeypatch.setattr(settings, "llm_api_key", "")
    monkeypatch.setattr(settings, "llm_base_url", "")
    # Settings() built inside a test reads the process environment too. Match
    # case-insensitively: pydantic-settings does, and a .env may well spell a
    # name "Base_URL", which os.environ keeps verbatim.
    for name in [k for k in os.environ if k.upper() in _PROVIDER_ENV]:
        monkeypatch.delenv(name, raising=False)
