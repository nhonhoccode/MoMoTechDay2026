import io
import pytest
from fastapi import HTTPException
from pypdf import PdfWriter
from pydantic import ValidationError
from app.services.document import extract_document
from app.core.config import Settings


def test_document_preserves_vietnamese_and_rejects_bad_encoding():
    assert (
        extract_document("Nội dung tiếng Việt".encode(), "text/plain")
        == "Nội dung tiếng Việt"
    )
    with pytest.raises(HTTPException) as exc:
        extract_document(b"\xff\xfe", "text/plain")
    assert exc.value.status_code == 422


def test_pdf_page_limit_and_no_text_are_explicit_errors():
    writer = PdfWriter()
    for _ in range(11):
        writer.add_blank_page(width=100, height=100)
    data = io.BytesIO()
    writer.write(data)
    with pytest.raises(HTTPException) as exc:
        extract_document(data.getvalue(), "application/pdf")
    assert exc.value.status_code == 422


def test_production_refuses_default_secrets():
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            app_env="production",
            jwt_secret="CHANGE_ME",
            phone_hmac_key="x" * 40,
        )
    settings = Settings(
        _env_file=None,
        app_env="production",
        jwt_secret="x" * 40,
        phone_hmac_key="y" * 40,
    )
    assert settings.app_env == "production"
