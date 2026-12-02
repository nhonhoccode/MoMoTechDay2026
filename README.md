# An Tâm AI — Xác minh trước, chuyển tiền sau

Tạo phiên xác minh có thời hạn, mời người nhận qua link/QR, gợi ý câu hỏi trước khi gửi yêu cầu; người nhận gửi một lần và phản hồi được cập nhật realtime. Người gửi tự chọn chuyển hoặc không chuyển; AI hỗ trợ tùy chọn. Bao gồm scanner thụ động cho tin nhắn/URL/ảnh/QR/tài liệu, lịch sử riêng, kho kiến thức và Academy.

- [Hướng dẫn triển khai, API mới và đối chiếu PRD](docs/AN_TAM_IMPLEMENTATION.md)
- [Luồng hiện hành: gợi ý trước, yêu cầu và trả lời một lần](docs/VERIFICATION_MESSAGE.md)
- [Trợ lý AI, API sinh câu hỏi và cấu hình model](docs/AI_ASSISTANT.md)
- [Dữ liệu hỏi–đáp và quyền quyết định của người gửi](docs/BILATERAL_VERIFICATION.md)
- [Phòng chat realtime: protocol, vận hành và kiểm thử](docs/REALTIME_CHAT.md)
- [PRD](docs/An_Tam_AI_PRD.md)
- [Kết quả đánh giá offline 30 tình huống giả lập](docs/verification_evaluation.json)

Chạy: tạo `.env` từ `.env.example`, đổi secrets và mật khẩu DB, đặt `PUBLIC_WEB_URL` theo URL người nhận mở được, rồi `docker compose up -d --build`. Truy cập `http://localhost:8080`.

`LLM_PROVIDER=template` chạy offline, có giới hạn ngữ nghĩa; có adapter LLM cấu hình ở server. Phân tích lỗi giữ phiên ở SUBMITTED. Công cụ không giữ tiền, không tự thanh toán và không xác minh danh tính chỉ từ câu trả lời.

Trang `/assistant` hỗ trợ hỏi đáp nhiều lượt và gợi ý câu hỏi trước khi tạo phiên. Chọn một câu để mang sang `/transfer`; request gợi ý/AI lỗi được ghi rõ và giữ nội dung đang soạn. Đặt `LLM_PROVIDER=openai`, `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` ở backend để dùng model thật; API key không đi vào frontend.

Các tài liệu TrustLens phía dưới mô tả nền tảng scanner ban đầu. Hành vi mới: URL không tự truy cập; lịch sử scan bảo vệ theo chủ sở hữu; dữ liệu riêng không đưa vào campaign công khai.

---

# TrustLens AI — Verify Before You Trust

> Nền tảng AI phát hiện, giải thích và cảnh báo lừa đảo trực tuyến cho người dùng Việt Nam.
> Quét tin nhắn, đường dẫn, số điện thoại và ảnh chụp màn hình — trả lời ba câu hỏi:
> **phát hiện dấu hiệu gì**, **bằng chứng từ đâu**, **nên làm gì tiếp theo**.

Chủ đề dự thi: **Chống lừa đảo** · **An ninh mạng** · **Trợ lý AI**

---

## 1. Chạy toàn bộ sản phẩm bằng 3 lệnh

Yêu cầu duy nhất: **Docker + Docker Compose**. Không cần cài Python, Node hay PostgreSQL.

```bash
cp .env.example .env            # (1) tạo file cấu hình
#  → mở .env và thay mọi giá trị CHANGE_ME (xem mục 4)
docker compose up -d --build    # (2) build + chạy 5 container
docker compose logs -f backend  # (3) theo dõi tới khi thấy "Application startup complete"
```

Lần đầu mất khoảng 3–5 phút để build image. Sau đó:

| Địa chỉ | Nội dung |
|---|---|
| **http://localhost:8080** | Giao diện TrustLens (điểm vào chính) |
| http://localhost:8080/docs | Swagger UI — thử API trực tiếp |
| http://localhost:8080/api/v1/health | Health check từng thành phần |
| http://localhost:3000 | Frontend trực tiếp (bỏ qua nginx) |
| http://localhost:8000/docs | Backend trực tiếp (bỏ qua nginx) |
| localhost:5433 | PostgreSQL (cho công cụ bên ngoài) |

Dừng: `docker compose down` · Xóa sạch kể cả dữ liệu: `docker compose down -v`

### Tài khoản demo (được tạo sẵn)

| Email | Mật khẩu | Vai trò |
|---|---|---|
| `admin@trustlens.demo` | `TrustLens#2026` | admin — vào được trang Quản trị |
| `analyst@trustlens.demo` | `TrustLens#2026` | analyst — kiểm duyệt báo cáo |
| `demo@trustlens.demo` | `TrustLens#2026` | user |

**Quét và gửi báo cáo không cần đăng nhập.** Tài khoản chỉ cần cho lịch sử cá nhân và trang quản trị.

---

## 2. Code được map volume vào container

Sửa code trên máy host là container tự nạp lại, **không cần build lại image**:

```yaml
backend:
  volumes:
    - ./backend:/app              # uvicorn --reload nạp lại ngay
    - modelcache:/app/models      # mô hình đã train, giữ qua các lần restart
frontend:
  volumes:
    - ./frontend:/app             # next dev hot-reload
    - /app/node_modules           # giữ node_modules của container
    - /app/.next
```

Thử ngay: sửa một chuỗi trong `frontend/app/page.tsx` → tải lại trình duyệt, thay đổi hiện lập tức.
Sửa `backend/app/services/rules.py` → uvicorn tự khởi động lại trong ~2 giây.

---

## 3. Sản phẩm làm được gì

### 4 loại kiểm tra

| | Đầu vào | TrustLens làm gì |
|---|---|---|
| 💬 **Tin nhắn** | SMS, email, tin nhắn mạng xã hội, nội dung tuyển dụng | Phát hiện mẫu thao túng, phân loại bằng ML, trích xuất và quét mọi URL/số điện thoại bên trong |
| 🔗 **URL / Website** | Đường dẫn bất kỳ | Đối chiếu threat intelligence, phân tích cấu trúc tên miền, theo dấu chuyển hướng trong môi trường cách ly |
| 📞 **Số điện thoại** | Số Việt Nam hoặc quốc tế | Tra cứu báo cáo cộng đồng đã kiểm duyệt, kèm cảnh báo giả mạo số gọi đến |
| 🖼️ **Ảnh chụp màn hình** | PNG / JPEG / WebP ≤ 5MB | OCR tiếng Việt rồi chạy toàn bộ phân tích trên văn bản đọc được |

### Kiến trúc AI 4 tầng

```
Tầng 1  Rule-based      17 nhóm dấu hiệu tiếng Việt, trả về đúng đoạn văn bản đã kích hoạt
Tầng 2  Machine Learning TF-IDF (word + char n-gram) → Logistic Regression, 8 nhãn
Tầng 3  Threat Intel     OpenPhish · URLhaus · PhishTank · Safe Browsing · dữ liệu cộng đồng
Tầng 4  LLM Explanation  Diễn giải bằng chứng — không được phép bịa bằng chứng mới
        ↓
   Risk Scoring Engine   khử trùng lặp bằng chứng + kết hợp giảm dần + chặn trần khi bằng chứng yếu
```

Thêm: **Scam Campaign Intelligence** — nhóm các mẫu thuộc cùng một chiến dịch bằng pgvector
(cosine similarity) **kết hợp** thực thể dùng chung; mỗi liên kết đều lưu lý do cụ thể.

### Điều làm TrustLens khác một chatbot

1. **Mọi điểm số đều truy vết được.** `score_breakdown` cho biết từng bằng chứng đóng góp bao
   nhiêu điểm, từ nguồn nào, và vì sao. Bằng chứng trùng nhóm bị loại và được liệt kê rõ.
2. **Thiếu dữ liệu không phải là an toàn.** Khi không có bằng chứng, hệ thống trả
   `insufficient_evidence` — không bao giờ gắn nhãn "an toàn".
3. **Trạng thái nguồn dữ liệu luôn minh bạch.** Nguồn thiếu API key hiện `unconfigured`,
   nguồn lỗi mạng hiện `unavailable`. Không sinh dữ liệu giả để lấp chỗ trống.
4. **Điểm rủi ro ≠ xác suất.** `score_is_calibrated_probability: false` trong mọi response,
   và `model_confidence` được tách bạch khỏi `risk_score`.
5. **Tín hiệu ngôn ngữ đơn thuần không bao giờ đạt mức "nghiêm trọng"** — phải có bằng chứng từ
   nguồn độc lập. Có unit test chốt hành vi này.

---

## 4. Cấu hình

Mọi secret lấy từ biến môi trường, không hardcode. Chỉnh trong `.env`:

```bash
# Bắt buộc đổi trước khi deploy
JWT_SECRET=$(openssl rand -hex 32)
PHONE_HMAC_KEY=$(openssl rand -hex 32)
POSTGRES_PASSWORD=...

# Tùy chọn — không có vẫn chạy đầy đủ
URLHAUS_AUTH_KEY=              # miễn phí tại https://auth.abuse.ch/
PHISHTANK_APP_KEY=             # https://phishtank.org/
GOOGLE_SAFE_BROWSING_API_KEY=  # https://developers.google.com/safe-browsing
LLM_PROVIDER=template          # template (mặc định, offline) | anthropic | openai
LLM_API_KEY=
```

**Sản phẩm chạy đầy đủ mà không cần bất kỳ API key nào.** Provider LLM mặc định là `template`,
một bộ diễn giải xác định chạy offline — nó chỉ sắp xếp lại bằng chứng mà các tầng trước tạo ra,
nên về nguyên tắc không thể bịa. Cấu hình `LLM_PROVIDER=anthropic` + `LLM_API_KEY` để chuyển sang
diễn giải bằng LLM thật (khi đó nội dung người dùng vẫn được bọc trong ranh giới chống prompt injection).

---

## 5. Công nghệ sử dụng

**Backend:** Python 3.11 · FastAPI 0.115 · Pydantic 2 · SQLAlchemy 2 · Alembic · uvicorn
**AI/ML:** scikit-learn 1.6 (TF-IDF, LogisticRegression, TruncatedSVD) · NumPy · Tesseract OCR 5.5 (`vie`+`eng`) qua pytesseract
**Dữ liệu:** PostgreSQL 16 + **pgvector** · Redis 7
**Frontend:** Next.js 14 (App Router) · React 18 · TypeScript · TailwindCSS 3 · Recharts
**Hạ tầng:** Docker · Docker Compose · Nginx 1.27
**Thư viện mã nguồn mở khác:** httpx, phonenumbers, tldextract, passlib+bcrypt, PyJWT, Pillow, joblib, pytest

**Tài sản có sẵn / nguồn bên ngoài:**
- OpenPhish Community Feed — URL phishing (miễn phí, phi thương mại)
- URLhaus by abuse.ch — URL mã độc (cần Auth-Key miễn phí từ 2025)
- PhishTank — URL phishing (cần application key)
- Google Safe Browsing v4 — kiểm tra URL (cần API key)
- Tesseract OCR + gói ngôn ngữ tiếng Việt (Apache 2.0)
- Corpus tiếng Việt 119 mẫu — **do nhóm tự viết**, mô phỏng kịch bản đã công bố công khai

**Công cụ AI đã dùng trong quá trình phát triển:** Claude (Anthropic) hỗ trợ viết code và tài liệu.

---

## 6. Tài liệu

| Tệp | Nội dung |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Sơ đồ kiến trúc + sequence diagram (Mermaid), cấu trúc thư mục |
| [docs/ERD.md](docs/ERD.md) | Sơ đồ quan hệ 13 bảng (Mermaid) + ghi chú thiết kế |
| [docs/API.md](docs/API.md) | Toàn bộ endpoint, request/response, mã lỗi |
| [docs/AI_MODEL.md](docs/AI_MODEL.md) | Chi tiết 4 tầng AI, chỉ số mô hình thật, risk scoring |
| [docs/DATASET.md](docs/DATASET.md) | Nguồn dữ liệu, giấy phép, quyền riêng tư, dữ liệu DEMO |
| [docs/TEST_REPORT.md](docs/TEST_REPORT.md) | 22 unit test + 14 kịch bản đầu-cuối, số liệu đo thật |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Đưa lên Internet, HTTPS, backup, monitoring |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | Hướng dẫn sử dụng cho người dùng cuối |

---

## 7. Kiểm thử

```bash
docker compose exec backend pytest -q     # 22 unit test, không cần DB
python3 scripts/acceptance_test.py        # 14 kịch bản đầu-cuối trên API thật
```

Kết quả đo ngày 2026-12-01: **22 PASS / 0 FAIL** và **14 PASS / 0 FAIL**.
Phát hiện lừa đảo (nhị phân) trên tập test tách riêng: Precision 1.000 · Recall 0.850 ·
F1 0.919 · FPR 0.000 (n=30). Chi tiết và **hạn chế đã biết** trong [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

---

## 8. Lệnh thường dùng

```bash
docker compose ps                                        # trạng thái container
docker compose logs -f backend                           # log backend
docker compose restart backend                           # khởi động lại API
docker compose exec backend alembic upgrade head         # chạy migration
docker compose exec backend python -m app.seeds.seed     # seed lại dữ liệu
docker compose exec backend python -m app.seeds.seed --purge-demo   # xóa dữ liệu DEMO
docker compose exec db psql -U trustlens -d trustlens    # mở psql
docker compose down -v                                   # xóa sạch, bao gồm dữ liệu
```

---

## 9. Lưu ý quan trọng

TrustLens **hỗ trợ cảnh báo**, không thay thế kênh xác minh chính thức của ngân hàng hoặc cơ
quan chức năng. Điểm rủi ro là chỉ số xếp hạng nội bộ chưa hiệu chuẩn thống kê, không phải xác
suất lừa đảo. Việc một số điện thoại bị báo cáo **không** đồng nghĩa chủ thuê bao là kẻ lừa đảo
— số gọi đến hoàn toàn có thể bị giả mạo.

Phản ánh tin nhắn/cuộc gọi rác tới tổng đài **156** hoặc **5656**.
Cảnh báo lừa đảo tại **canhbao.khonggianmang.vn** (NCSC) và **nospam.vncert.vn** (VNCERT).
