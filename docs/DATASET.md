# TrustLens AI — Mô tả dữ liệu

## 1. Corpus huấn luyện tiếng Việt

**Tệp:** `backend/app/data/vi_scam_corpus.jsonl` — 119 mẫu, định dạng `{"text": ..., "label": ...}`.

**Nguồn gốc (nói rõ ràng).** Đây là corpus **do nhóm tự viết tay**, mô phỏng theo các kịch bản
lừa đảo đã được công bố công khai trên báo chí và cảnh báo của cơ quan chức năng Việt Nam.
Trong database, mỗi mẫu được ghi `source = "curated_synthetic"`.

> **Đây KHÔNG phải dữ liệu lừa đảo thực tế thu thập từ nạn nhân.** Chúng tôi không thu thập,
> không mua, và không crawl tin nhắn của người dùng thật. Mọi số điện thoại, tên miền và số tài
> khoản xuất hiện trong corpus đều là hư cấu.

**Phân bố nhãn:**

| Nhãn | Số mẫu |
|---|---|
| normal | 40 |
| banking_phishing | 16 |
| government_impersonation | 13 |
| job_scam | 13 |
| investment_scam | 10 |
| fake_ecommerce | 10 |
| prize_scam | 9 |
| otp_scam | 8 |
| **Tổng** | **119** |

**Hạn chế đã biết.** 119 mẫu là quá nhỏ để huấn luyện một mô hình sản xuất. Các nhãn thiểu số
chỉ có 2–4 mẫu trong tập test, nên chỉ số theo nhãn có phương sai rất lớn. Corpus hiện viết chủ
yếu **không dấu** (giống SMS lừa đảo thực tế), và hàm `fold()` bỏ dấu mọi đầu vào trước khi xử
lý nên văn bản có dấu vẫn chạy được — nhưng phân bố vẫn lệch. Mở rộng corpus là việc quan trọng
nhất để cải thiện sản phẩm.

**Đường mở rộng.** Báo cáo cộng đồng sau khi được quản trị viên gắn nhãn và duyệt có thể đưa vào
`message_samples` với `source = "community_report"`, rồi huấn luyện lại qua
`POST /api/v1/admin/model/retrain`. Vòng lặp này đã hoạt động trong sản phẩm.

---

## 2. Nguồn threat intelligence bên ngoài

Trạng thái dưới đây là kết quả **kiểm tra thực tế ngày 2026-12-01**, không phải giả định.

| Nguồn | Dùng để | Cần key? | Trạng thái thực tế | Giấy phép / điều kiện |
|---|---|---|---|---|
| **OpenPhish Community Feed** | URL phishing | Không | ✅ **Hoạt động** — đã nạp 300 URL | Bản community miễn phí, chỉ dùng phi thương mại |
| **URLhaus (abuse.ch)** | URL phát tán mã độc | **Có** | ⚠️ Cần `URLHAUS_AUTH_KEY` | Từ 2025 abuse.ch yêu cầu Auth-Key cho **mọi** truy cập API; các feed ẩn danh cũ (`/downloads/text_recent/`) nay trả **HTTP 410 Gone**. Đăng ký miễn phí tại auth.abuse.ch |
| **PhishTank** | URL phishing | **Có** | ⚠️ Cần `PHISHTANK_APP_KEY` | Tải dữ liệu yêu cầu application key đã đăng ký |
| **Google Safe Browsing v4** | Kiểm tra URL | **Có** | ⚠️ Cần `GOOGLE_SAFE_BROWSING_API_KEY` | Theo điều khoản của Google; có hạn mức |
| **TrustLens Community** | Báo cáo người dùng | Không | ✅ Hoạt động | Dữ liệu nội bộ, đã kiểm duyệt |
| **TrustLens Heuristics** | Phân tích tên miền | Không | ✅ Hoạt động | Nội bộ, được gắn nhãn là heuristics |

Cấu hình key nào thì nguồn đó tự động chuyển sang `available` ở lần đồng bộ kế tiếp
(`POST /api/v1/admin/sources/refresh`). Không cấu hình thì nguồn báo `unconfigured` và UI
hiển thị rõ rằng bước kiểm tra đó **đã không chạy**.

### Về các nguồn Việt Nam (VNCERT / NCSC / tổng đài 156)

`https://nospam.vncert.vn/` và `https://canhbao.khonggianmang.vn/` là kênh **tiếp nhận phản ánh**
của cơ quan chức năng, **không công bố API công khai** để truy vấn dữ liệu.

TrustLens **không** crawl, **không** sao chép và **không** giả lập dữ liệu của các cơ quan này.
Chúng tôi chỉ **dẫn chiếu** chúng như kênh báo cáo chính thức trong kết quả quét số điện thoại
(trường `official_channels`), kèm ghi chú rõ ràng (`data_note`) rằng phần dữ liệu cộng đồng của
TrustLens hoàn toàn độc lập với các nguồn này.

### Về UCI SMS Spam Collection

Dataset này (`archive.ics.uci.edu/dataset/228`) là **tiếng Anh**, nhãn chỉ có `spam`/`ham`, và
nội dung phản ánh bối cảnh SMS Anh/Mỹ những năm 2000. Nó không ánh xạ sang 8 nhãn lừa đảo tiếng
Việt mà sản phẩm cần, nên **chúng tôi không dùng nó để huấn luyện mô hình đang chạy**. Nếu muốn
bổ sung như dữ liệu phụ trợ, có thể nạp vào `message_samples` với `source = "public_dataset"` và
`language = "en"` rồi retrain — schema đã sẵn sàng cho việc đó.

---

## 3. Dữ liệu DEMO

Để giám khảo thấy giao diện có dữ liệu ngay từ lần mở đầu tiên, `app/seeds/seed.py` tạo:

- **3 tài khoản demo** (admin / analyst / user) — xem `README.md`
- **6 báo cáo số điện thoại** trên 5 số hư cấu trong dải `+849000001xx`
- **5 bản ghi URL** trên các tên miền hư cấu
- **3 báo cáo cộng đồng** đã được duyệt sẵn

**Mọi bản ghi demo đều có `is_demo = true`**, được API trả về kèm cờ này, và UI hiển thị nhãn
`DEMO` màu cam bên cạnh. Không có dữ liệu giả nào được trộn lẫn vào kết quả như thể là dữ liệu
thật.

Xóa toàn bộ dữ liệu demo:

```bash
docker compose exec backend python -m app.seeds.seed --purge-demo
```

Tắt seeding hoàn toàn: đặt `SEED_ON_STARTUP=false` trong `.env`.

---

## 4. Dữ liệu người dùng và quyền riêng tư

| Loại dữ liệu | Cách xử lý |
|---|---|
| Số điện thoại | **Không lưu số thật.** Chỉ lưu `HMAC-SHA256(PHONE_HMAC_KEY, E164)` để đối chiếu, và dạng che `+8490***4567` để hiển thị |
| Địa chỉ IP | **Không lưu IP thô.** Chỉ lưu `ip_hash = SHA256(IP + User-Agent)`, dùng cho rate limit và chống báo cáo trùng |
| Danh tính người báo cáo | Không bao giờ hiển thị công khai |
| Nội dung quét | Lưu để hiển thị lịch sử và phát hiện chiến dịch; endpoint công khai chỉ trả bản xem trước 280 ký tự |
| Mật khẩu | Băm bằng bcrypt |
| OTP / số thẻ / thông tin ngân hàng | **Không bao giờ được lưu.** UI chủ động cảnh báo người dùng đừng gửi những thông tin này |
| Ảnh tải lên | Lưu metadata + văn bản OCR; `image_analysis.retained_until` phục vụ job dọn dẹp |

Soft delete (`deleted_at`) được mọi truy vấn đọc tôn trọng, nên yêu cầu xóa dữ liệu của người
dùng có thể xử lý mà không phá vỡ ràng buộc khóa ngoại.
