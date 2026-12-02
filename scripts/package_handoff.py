#!/usr/bin/env python3
"""Build submission drafts from actual QA screenshots; no credentials included.
Optional tools: reportlab, Pillow, imageio-ffmpeg. Run after browser QA.
"""

import json, subprocess, zipfile, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "artifacts"
OUT.mkdir(exist_ok=True)


def source_archive():
    files = (
        subprocess.check_output(
            ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"],
            cwd=ROOT,
        )
        .decode()
        .split("\0")
    )
    with zipfile.ZipFile(
        OUT / "An_Tam_AI_Source.zip", "w", compression=zipfile.ZIP_DEFLATED
    ) as archive:
        for name in files:
            if (
                not name
                or name.startswith(
                    ("artifacts/", "node_modules/", "frontend/node_modules/", ".git/")
                )
                or Path(name).name in (".env", ".env.production")
            ):
                continue
            path = ROOT / name
            if path.is_file():
                archive.write(path, name)


if "--source-only" in sys.argv:
    source_archive()
    print("Source archive refreshed.")
    raise SystemExit(0)

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
pdfmetrics.registerFont(TTFont("VN", FONT))


def paragraph(c, text, x, y, width, size=12, leading=19):
    c.setFont("VN", size)
    words = text.split()
    line = ""
    for word in words:
        trial = (line + " " + word).strip()
        if pdfmetrics.stringWidth(trial, "VN", size) > width:
            c.drawString(x, y, line)
            y -= leading
            line = word
        else:
            line = trial
    if line:
        c.drawString(x, y, line)
        y -= leading
    return y


c = canvas.Canvas(str(OUT / "An_Tam_AI_Huong_dan_1_trang.pdf"), pagesize=A4)
w, h = A4
c.setFillColorRGB(0.64, 0, 0.4)
c.setFont("VN", 23)
c.drawString(42, h - 60, "An Tâm AI")
c.setFillColorRGB(0.1, 0.06, 0.1)
y = paragraph(c, "Xác minh trước, chuyển tiền sau.", 42, h - 95, w - 84, 16, 24)
steps = [
    (
        "1. Mở ứng dụng",
        "Bản local: http://localhost:8080. Khi dùng hai thiết bị, nhà vận hành phải đặt PUBLIC_WEB_URL thành URL HTTPS cả hai bên mở được.",
    ),
    (
        "2. Đăng nhập và tạo phiên",
        "Tài khoản demo: demo@trustlens.demo, mật khẩu TrustLens#2026. Chọn người nhận, số tiền, mục đích và hạn; có thể sửa câu hỏi mở đầu.",
    ),
    (
        "3. Mời người nhận",
        "Bấm Gợi ý câu hỏi, chọn/chỉnh một câu rồi Gửi yêu cầu xác thực. Chia sẻ riêng link mời. Người nhận mở link bằng cửa sổ ẩn danh hoặc trình duyệt khác.",
    ),
    (
        "4. Trả lời và gửi phản hồi",
        "Người nhận trả lời và bấm Gửi câu trả lời đúng một lần. Gửi xong ô nhập biến mất; không sửa, hỏi bổ sung hoặc gửi chat tiếp. Người gửi thấy phản hồi ngay qua WS/WSS.",
    ),
    (
        "5. Người gửi tự quyết định",
        "Người gửi đọc phản hồi, tự chọn Chuyển khoản hoặc Không chuyển rồi Xác nhận. Chi tiết, QR và AI là tùy chọn trong menu. Thử nội dung khác bằng một yêu cầu mới.",
    ),
    (
        "6. Kết quả và lịch sử",
        "Hai bên thấy lựa chọn cuối và phiên chuyển sang chỉ đọc. Ứng dụng không chuyển tiền; người gửi thao tác riêng tại ngân hàng/ví. Có thể xem lịch sử hoặc hủy phiên mở trước khi xóa nội dung.",
    ),
]
for title, body in steps:
    y -= 14
    c.setFont("VN", 12)
    c.drawString(42, y, title)
    y -= 22
    y = paragraph(c, body, 42, y, w - 84, 10.5, 16)
y -= 12
paragraph(
    c,
    "Không nhập OTP, mật khẩu hoặc bí mật. Bộ phân tích mặc định offline có giới hạn; không xác minh danh tính, không giữ tiền và không thực hiện thanh toán. Dữ liệu demo là giả lập.",
    42,
    y,
    w - 84,
    10,
    15,
)
c.setFont("VN", 8)
c.drawString(
    42,
    25,
    "Bản hướng dẫn demo • 02/12/2026 • Cần cập nhật URL và thông tin nhóm trước khi nộp.",
)
c.save()
slides = [
    (
        "An Tâm AI",
        "Người nhận gửi câu trả lời realtime; người gửi đọc và tự chọn chuyển hay không.",
        "single-exchange/04-sender-response",
    ),
    (
        "Vì sao cần xác minh theo ngữ cảnh?",
        "Người dùng có thể chuyển tiền do bị thao túng. Một câu trả lời đúng chưa đủ xác nhận danh tính. Công cụ đưa câu hỏi, bằng chứng và quyết định về cùng một phiên.",
        None,
    ),
    (
        "Gợi ý trước khi gửi",
        "Nhập thông tin khoản tiền để nhận gợi ý. Chọn hoặc chỉnh một câu hỏi trước khi bấm Gửi yêu cầu xác thực. Nội dung được khóa sau khi gửi.",
        "single-exchange/01-suggested-questions",
    ),
    (
        "Link dùng một lần, hai thiết bị",
        "Link/QR có thời hạn. Người nhận dùng tài khoản được liên kết hoặc tham gia như khách chưa xác minh danh tính.",
        "single-exchange/02-request-sent",
    ),
    (
        "Trả lời rồi gửi lại",
        "Một message xác thực: người gửi chọn câu gợi ý trước, người nhận trả lời một lần. WS/WSS chỉ đẩy trạng thái; server chặn mọi lượt chat hoặc phản hồi bổ sung.",
        "single-exchange/03-recipient-answer",
    ),
    (
        "Con người quyết định",
        "Người gửi đọc câu trả lời rồi chọn chuyển hoặc không chuyển. AI là tùy chọn; không có checklist xác minh bắt buộc. Ứng dụng ghi nhận lựa chọn, không thực hiện thanh toán.",
        "single-exchange/06-sender-decision",
    ),
    (
        "Kiểm tra, học và ghi nhớ",
        "Scanner thụ động; lịch sử riêng có quyền xóa; liên kết phiên có đồng ý; bài học và quiz giả lập.",
        "08-scanner",
    ),
    (
        "Kiểm chứng và giới hạn",
        "16 mục browser QA và 78 test backend PASS, gồm gửi lặp và đồng thời. Thử trực tiếp cổng 8080 và WSS/TLS local, mobile, reconnect và quyết định không gọi AI. Câu trả lời trong phiên không tự chứng minh danh tính. HTTPS public và LLM ngoài chưa nghiệm thu.",
        None,
    ),
]
c = canvas.Canvas(str(OUT / "An_Tam_AI_Slides_8_trang.pdf"), pagesize=(960, 540))
for title, body, shot in slides:
    c.setFillColorRGB(1, 0.98, 0.99)
    c.rect(0, 0, 960, 540, fill=1, stroke=0)
    c.setFillColorRGB(0.64, 0, 0.4)
    c.setFont("VN", 28)
    c.drawString(40, 475, title)
    c.setFillColorRGB(0.15, 0.1, 0.15)
    paragraph(c, body, 40, 425, 400 if shot else 860, 16, 26)
    if shot:
        image = Image.open(OUT / f"{shot}.png")
        image.thumbnail((450, 350))
        c.drawImage(
            ImageReader(image),
            485,
            90,
            width=image.width,
            height=image.height,
            preserveAspectRatio=True,
        )
    c.setFont("VN", 11)
    c.drawString(40, 30, "An Tâm AI • Demo với dữ liệu giả lập • 02/12/2026")
    c.showPage()
c.save()
# An annotated walkthrough from real QA screens, 112 seconds, no external voice service.
scenes = [
    ("single-exchange/01-suggested-questions", "Chọn câu hỏi gợi ý trước rồi gửi yêu cầu một lần", 12),
    ("single-exchange/02-request-sent", "Người nhận vào phiên qua link hoặc QR riêng", 16),
    (
        "single-exchange/03-recipient-answer",
        "Người nhận gửi câu trả lời một lần; phản hồi realtime",
        16,
    ),
    ("single-exchange/05-response-locked", "Mobile: gửi xong bị khóa, không có ô chat tiếp", 16),
    (
        "single-exchange/04-sender-response",
        "Người gửi đọc phản hồi và tự cân nhắc chuyển hay không",
        20,
    ),
    ("single-exchange/06-sender-decision", "Chỉ người gửi quyết định chuyển hoặc không chuyển", 12),
    ("single-exchange/07-decision-recorded", "Hai bên xem kết quả; ứng dụng không thực hiện chuyển tiền", 10),
    ("08-scanner", "AI và Scanner hỗ trợ; quyết định cuối vẫn của người gửi", 10),
]

font = ImageFont.truetype(FONT, 25)
small = ImageFont.truetype(FONT, 18)
writer = imageio_ffmpeg.write_frames(
    str(OUT / "An_Tam_AI_Demo_walkthrough.mp4"),
    (1280, 720),
    fps=4,
    codec="libx264",
    pix_fmt_in="rgb24",
    output_params=["-movflags", "+faststart"],
    ffmpeg_log_level="error",
)
writer.send(None)
for name, title, duration in scenes:
    source = Image.open(OUT / f"{name}.png").convert("RGB")
    scale = min(1180 / source.width, 1.1)
    source = source.resize((int(source.width * scale), int(source.height * scale)))
    for index in range(duration * 4):
        frame = Image.new("RGB", (1280, 720), "#fff8fc")
        draw = ImageDraw.Draw(frame)
        draw.rectangle((0, 0, 1280, 76), fill="#a50064")
        draw.text((32, 22), title, font=font, fill="white")
        top = int(max(0, source.height - 580) * index / max(1, duration * 4 - 1))
        crop = source.crop((0, top, source.width, min(source.height, top + 580)))
        frame.paste(crop, ((1280 - source.width) // 2, 85))
        draw.rectangle((0, 674, 1280, 720), fill="#fff8fc")
        draw.text(
            (28, 685),
            "Demo từ màn hình chạy thật • dữ liệu giả lập • AI không xác minh danh tính hoặc thực hiện chuyển tiền",
            font=small,
            fill="#512c45",
        )
        writer.send(frame.tobytes())
writer.close()
source_archive()
print(
    "Handoff updated for bilateral verification: guide, 8 slides, 112-second walkthrough, source ZIP."
)
