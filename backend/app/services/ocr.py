"""OCR for the Image Scam Analyzer (Tesseract with the Vietnamese pack)."""
from __future__ import annotations

import io
import logging
from dataclasses import dataclass

from PIL import Image, ImageOps

log = logging.getLogger(__name__)


@dataclass
class OcrResult:
    status: str          # ok | empty | unavailable | error
    text: str
    confidence: float
    engine: str
    language: str
    detail: str = ""


def _preprocess(image: Image.Image) -> Image.Image:
    image = ImageOps.exif_transpose(image)
    if image.mode != "L":
        image = image.convert("L")
    image = ImageOps.autocontrast(image)
    w, h = image.size
    if max(w, h) < 1000:  # upscale small screenshots, helps Tesseract a lot
        scale = 1000 / max(w, h)
        image = image.resize((int(w * scale), int(h * scale)), Image.LANCZOS)
    return image


def extract_text(data: bytes, lang: str = "vie+eng") -> OcrResult:
    try:
        import pytesseract
    except ImportError:
        return OcrResult("unavailable", "", 0.0, "tesseract", lang, "pytesseract chưa được cài.")

    try:
        image = Image.open(io.BytesIO(data))
        if image.width * image.height > 20_000_000:
            raise ValueError("Ảnh vượt quá 20 triệu điểm ảnh.")
        image.verify()
        image = Image.open(io.BytesIO(data))  # verify() exhausts the file object
        image = _preprocess(image)
    except Exception as exc:
        return OcrResult("error", "", 0.0, "tesseract", lang, f"Không đọc được ảnh: {exc}")

    try:
        df = pytesseract.image_to_data(
            image, lang=lang, output_type=pytesseract.Output.DICT, config="--psm 6", timeout=20
        )
    except pytesseract.TesseractNotFoundError:
        return OcrResult("unavailable", "", 0.0, "tesseract", lang, "Không tìm thấy binary tesseract.")
    except Exception as exc:
        if "Failed loading language" in str(exc):
            try:
                df = pytesseract.image_to_data(
                    image, lang="eng", output_type=pytesseract.Output.DICT, config="--psm 6", timeout=20
                )
                lang = "eng"
            except Exception as exc2:
                return OcrResult("error", "", 0.0, "tesseract", lang, str(exc2))
        else:
            return OcrResult("error", "", 0.0, "tesseract", lang, str(exc))

    words, confs = [], []
    for token, conf in zip(df.get("text", []), df.get("conf", [])):
        token = (token or "").strip()
        try:
            conf_v = float(conf)
        except (TypeError, ValueError):
            conf_v = -1.0
        if token and conf_v >= 0:
            words.append(token)
            confs.append(conf_v)
    text = " ".join(words)
    avg = sum(confs) / len(confs) if confs else 0.0
    if not text:
        return OcrResult("empty", "", 0.0, "tesseract", lang,
                         "Không trích xuất được văn bản nào từ ảnh.")
    return OcrResult("ok", text, round(avg, 2), "tesseract", lang)
