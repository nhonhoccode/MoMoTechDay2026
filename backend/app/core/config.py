"""Application configuration. All secrets come from environment variables."""

from __future__ import annotations

from functools import lru_cache
from typing import Annotated, List

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", extra="ignore", case_sensitive=False, populate_by_name=True
    )

    # --- App ---
    app_name: str = "TrustLens AI"
    app_env: str = Field(default="development")
    api_v1_prefix: str = "/api/v1"
    log_level: str = "INFO"

    # --- Database ---
    database_url: str = Field(
        default="postgresql+psycopg2://trustlens:trustlens@db:5432/trustlens"
    )
    redis_url: str = Field(default="redis://redis:6379/0")

    # --- Security ---
    jwt_secret: str = Field(default="CHANGE_ME_IN_ENV")
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 12
    # Keyed HMAC pepper used to index phone numbers without storing them in the clear.
    phone_hmac_key: str = Field(default="CHANGE_ME_IN_ENV")
    # NoDecode: these come from the env as comma-separated strings, not JSON.
    cors_origins: Annotated[List[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://localhost:8080"]
    )

    # --- Rate limiting ---
    rate_limit_scan: str = "30/minute"
    rate_limit_report: str = "10/minute"
    rate_limit_auth: str = "10/minute"

    # --- Uploads ---
    max_upload_bytes: int = 5 * 1024 * 1024  # 5 MB
    allowed_image_types: Annotated[List[str], NoDecode] = Field(
        default_factory=lambda: ["image/png", "image/jpeg", "image/webp"]
    )

    # --- Threat intelligence feeds (optional keys) ---
    # No key => the adapter reports status "unavailable" instead of inventing data.
    google_safe_browsing_api_key: str = ""
    phishtank_app_key: str = ""
    urlhaus_auth_key: str = ""
    openphish_feed_url: str = "https://openphish.com/feed.txt"
    urlhaus_feed_url: str = "https://urlhaus-api.abuse.ch/v1/urls/recent/"
    phishtank_feed_url: str = "http://data.phishtank.com/data/online-valid.json.gz"
    feed_refresh_seconds: int = 60 * 60 * 6
    feeds_enabled: bool = True
    feed_max_records: int = 20000

    # --- LLM provider ---
    # "template"  -> deterministic, offline, evidence-driven explainer (default, free)
    # "anthropic" -> Claude API (requires llm_api_key)
    # "openai"    -> OpenAI-compatible API (requires llm_api_key + llm_base_url)
    llm_provider: str = "template"
    llm_api_key: str = Field(default="", repr=False)
    llm_model: str = "claude-sonnet-5-5"
    llm_base_url: str = ""
    legacy_api_key: str = Field(
        default="", validation_alias="API_KEY", exclude=True, repr=False
    )
    legacy_base_url: str = Field(default="", validation_alias="BASE_URL", exclude=True)
    legacy_model: str = Field(default="", validation_alias="MODEL", exclude=True)
    llm_timeout_seconds: int = 30
    # A scan waits on the explanation; past this it answers with the deterministic
    # explainer instead of leaving the user on a spinner.
    llm_explain_timeout_seconds: int = 15
    llm_enable_thinking: bool = False

    # --- URL scanner safety ---
    url_fetch_enabled: bool = False
    url_fetch_timeout: int = 8
    url_max_redirects: int = 3

    public_web_url: str = "http://localhost:8080"
    rate_limit_session: str = "15/minute"
    rate_limit_ai: str = "10/minute"

    # --- Seed / demo ---
    seed_on_startup: bool = True

    @model_validator(mode="after")
    def nonempty_legacy_llm_settings(self):
        if not self.llm_api_key:
            self.llm_api_key = self.legacy_api_key
        if not self.llm_base_url:
            self.llm_base_url = self.legacy_base_url
        if (
            "llm_model" not in self.model_fields_set or not self.llm_model
        ) and self.legacy_model:
            self.llm_model = self.legacy_model
        return self

    @field_validator("llm_base_url", "legacy_base_url", mode="before")
    @classmethod
    def normalize_llm_url(cls, value):
        value = (value or "").strip().rstrip("/")
        if value and not value.startswith(("https://", "http://")):
            value = "https://" + value
        return value

    @model_validator(mode="after")
    def production_secrets(self):
        if self.app_env == "production":
            for name in ("jwt_secret", "phone_hmac_key"):
                value = getattr(self, name)
                if len(value) < 32 or "CHANGE_ME" in value:
                    raise ValueError(
                        f"{name} phải là secret ngẫu nhiên tối thiểu 32 ký tự trong production."
                    )
        return self

    @field_validator("cors_origins", "allowed_image_types", mode="before")
    @classmethod
    def _split_csv(cls, v):
        if isinstance(v, str):
            return [item.strip() for item in v.split(",") if item.strip()]
        return v


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
