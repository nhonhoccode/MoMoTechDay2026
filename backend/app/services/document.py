"""Bounded local text and QR extraction. Never follows decoded destinations."""

import io
from PIL import Image
from fastapi import HTTPException


def decode_qr(data: bytes):
    import cv2
    import numpy as np

    try:
        im = Image.open(io.BytesIO(data))
        if im.width * im.height > 20_000_000:
            raise ValueError("Ảnh quá nhiều điểm ảnh.")
        im.thumbnail((2000, 2000))
        pixels = cv2.cvtColor(np.array(im.convert("RGB")), cv2.COLOR_RGB2BGR)
        text, _, _ = cv2.QRCodeDetector().detectAndDecode(pixels)
    except Exception as exc:
        raise HTTPException(400, "Không đọc được ảnh QR hợp lệ.") from exc
    if not text:
        raise HTTPException(422, "Không tìm thấy QR đọc được. Thử ảnh rõ hơn.")
    if len(text) > 4000:
        raise HTTPException(422, "Nội dung QR vượt quá 4000 ký tự.")
    return text


def extract_document(data: bytes, mime: str):
    if mime == "text/plain":
        try:
            return data.decode("utf-8")[:20000]
        except UnicodeDecodeError as exc:
            raise HTTPException(422, "Tệp TXT cần mã hóa UTF-8.") from exc
    from pypdf import PdfReader

    try:
        reader = PdfReader(io.BytesIO(data), strict=True)
        if reader.is_encrypted:
            raise ValueError("Tệp có mật khẩu.")
        if len(reader.pages) > 10:
            raise ValueError("Tối đa 10 trang.")
        parts = []
        for page in reader.pages:
            stream = page.get_contents()
            if stream and len(stream.get_data()) > 2_000_000:
                raise ValueError("Trang PDF quá lớn.")
            parts.append(page.extract_text()[:20000])
        text = "\n".join(parts)[:20000]
    except Exception as exc:
        raise HTTPException(
            422,
            "Không đọc được PDF; tối đa 10 trang, không mã hóa, mỗi trang tối đa 2MB nội dung.",
        ) from exc
    if not text.strip():
        raise HTTPException(422, "PDF không có lớp chữ. Hãy tải ảnh chụp trang để OCR.")
    return text
