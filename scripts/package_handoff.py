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
        "Tài khoản demo: demo@trustlens.demo, mật khẩu TrustLens#2026. Chọn người nhận, số tiền, mục đích và hạn. Tin nhắn mở đầu là tùy chọn.",
    ),
    (
        "3. Phát hành và chia sẻ",
        "Kiểm tra nháp rồi mở phòng. Chia sẻ riêng link/QR cho người nhận. Thông tin giao dịch được khóa.",
    ),
    (
        "4. Cùng vào phòng chat",
        "Người nhận mở link bằng trình duyệt khác và vào phòng chat. Hai bên trao đổi trực tiếp; tin đã lưu vẫn còn sau reload. Không gửi OTP hay mật khẩu.",
    ),
    (
        "5. Xem căn cứ và quyết định",
        "Người gửi phân tích cuộc trò chuyện, xem căn cứ và xác minh độc lập rồi quyết định. Tin mới yêu cầu phân tích lại trước khi chấp thuận.",
    ),
    (
        "6. Kiểm tra và quản lý lịch sử",
        "Scanner hỗ trợ tin nhắn/URL/ảnh/QR/PDF có chữ/TXT. URL không tự được mở. Lịch sử chỉ thuộc tài khoản; hủy phiên mở trước khi xóa nội dung.",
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
        "Phòng chat xác minh realtime. Xác minh trước, chuyển tiền sau.",
        "realtime/02-two-way-chat",
    ),
    (
        "Vì sao cần xác minh theo ngữ cảnh?",
        "Người dùng có thể chuyển tiền do bị thao túng. Một câu trả lời đúng chưa đủ xác nhận danh tính. Công cụ đưa câu hỏi, bằng chứng và quyết định về cùng một phiên.",
        None,
    ),
    (
        "Tạo phiên và khóa giao dịch",
        "Người gửi tạo phòng có số tiền, mục đích và hạn. Có thể thêm tin nhắn mở đầu hoặc bắt đầu bằng lời chào trong phòng.",
        "realtime/01-room-open",
    ),
    (
        "Link dùng một lần, hai thiết bị",
        "Link/QR có thời hạn. Người nhận dùng tài khoản được liên kết hoặc tham gia như khách chưa xác minh danh tính.",
        "realtime/01-room-open",
    ),
    (
        "Trò chuyện và phân tích có căn cứ",
        "Hai bên trao đổi trực tiếp qua WebSocket/WSS. AI phân tích transcript hiện tại, trích dẫn nội dung thật. Tin mới làm kết quả cũ hết hiệu lực.",
        "realtime/04-analysis",
    ),
    (
        "Con người quyết định",
        "Người gửi xem căn cứ và xác minh độc lập rồi chấp thuận, từ chối hoặc hủy. An Tâm AI không thực hiện thanh toán.",
        "realtime/05-closed",
    ),
    (
        "Kiểm tra, học và ghi nhớ",
        "Scanner thụ động; lịch sử riêng có quyền xóa; liên kết phiên có đồng ý; bài học và quiz giả lập.",
        "08-scanner",
    ),
    (
        "Đo thật, công bố giới hạn",
        "30 tình huống giả lập offline: precision 0,75; recall 1,0; FPR 0,3333. Bộ quy tắc còn cảnh báo nhầm lời khuyên có từ khóa. Chưa đo LLM ngoài, HTTPS public và thiết bị thật cần môi trường triển khai.",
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
    ("realtime/01-room-open", "Tạo phòng có giao dịch, thời hạn và link mời", 12),
    ("realtime/01-room-open", "Người nhận vào phòng qua link hoặc QR riêng", 16),
    (
        "realtime/02-two-way-chat",
        "Hai bên trò chuyện trực tiếp qua WebSocket / WSS",
        16,
    ),
    ("realtime/03-mobile-chat", "Mobile: đang nhập, hiện diện và lịch sử tin nhắn", 16),
    (
        "realtime/04-analysis",
        "AI đối chiếu transcript: 500.000đ và yêu cầu 2 triệu",
        20,
    ),
    ("realtime/05-closed", "Người gửi từ chối, cả hai bên ngừng gửi tin", 12),
    ("08-scanner", "Scanner thụ động hỗ trợ kiểm tra lừa đảo", 10),
    ("09-academy", "Bài học và quiz từ tình huống giả lập", 10),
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
    "Handoff updated for real-time rooms: guide, 8 slides, 112-second walkthrough, source ZIP."
)
