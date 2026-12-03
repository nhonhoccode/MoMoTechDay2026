# TrustLens AI — API Documentation

Base URL (local qua nginx): `http://localhost:8080/api/v1`
OpenAPI tương tác: `http://localhost:8080/docs` · OpenAPI JSON: `/openapi.json`

Xác thực tài khoản: `Authorization: Bearer <JWT>`. Admin, lịch sử riêng, tạo phiên và quyết định chuyển khoản yêu cầu đăng nhập và đúng quyền. Người nhận khách dùng `X-Session-Guest` cho HTTP và khung auth đầu tiên cho WebSocket. Quét và gửi báo cáo không cần đăng nhập.

Rate limit (mặc định, cấu hình trong `.env`): quét 30/phút, báo cáo 10/phút, auth 10/phút.
Vượt giới hạn trả về `429` kèm `detail` tiếng Việt.

---

## Trường dùng chung trong mọi kết quả quét

| Trường | Ý nghĩa |
|---|---|
| `risk_score` | 0–100, chỉ số xếp hạng nội bộ |
| `risk_level` | `low` \| `moderate` \| `high` \| `critical` \| `insufficient_evidence` |
| `evidence_sufficiency` | `confirmed` \| `strong` \| `moderate` \| `weak` \| `insufficient` |
| `model_confidence` | Độ tin cậy của mô hình ML — **khác** `risk_score` |
| `score_is_calibrated_probability` | Luôn `false`: điểm không phải xác suất đã hiệu chuẩn |
| `score_breakdown[]` | Từng bằng chứng: `label`, `source`, `family`, `points_applied`, `running_score`, `basis` |
| `discarded_duplicate_evidence[]` | Tín hiệu bị loại vì trùng nhóm bằng chứng |
| `threat_intelligence[]` | Mỗi nguồn: `source`, `status`, `verdict`, `detail`, `checked_at` |
| `explanation` | `summary`, `indicators[]`, `verification_steps[]`, `recommended_actions[]`, `uncertainty`, `provider` |

---

## System

### `GET /health`
Trạng thái từng thành phần (database, redis, OCR, classifier, LLM provider).

### `GET /system/model`
Chỉ số mô hình đo trên tập test tách riêng tại thời điểm huấn luyện: `macro_f1`, `accuracy`,
`binary_scam_detection` (precision/recall/F1/false_positive_rate + TP/FP/FN/TN), `per_label`,
`confusion_matrix`, `caveat`.

### `GET /system/sources`
Trạng thái thật của từng nguồn bằng chứng, kèm số bản ghi đã lập chỉ mục và ghi chú giấy phép.

---

## Auth

### `POST /auth/register`
```json
{ "email": "ban@vidu.com", "password": "ít nhất 8 ký tự", "display_name": "Tên" }
```
→ `201` `{ access_token, token_type, expires_in, user }`

### `POST /auth/login` → `200` cùng dạng trên
### `GET /auth/me` → thông tin tài khoản hiện tại (cần Bearer)

---

## Scan

### `POST /scan/message`
```json
{ "content": "nội dung tin nhắn…", "deep_url_check": true }
```
Ngoài các trường chung, trả thêm:
`rule_signals[]` (mỗi tín hiệu kèm `matches[]` là đoạn văn bản đã kích hoạt),
`ml_result`, `extracted_urls[]`, `extracted_phones[]`, `campaign`, `similar_samples[]`.

### `POST /scan/url`
```json
{ "url": "http://ten-mien-can-kiem-tra.top/login", "deep": true }
```
Trả thêm `url` (đã chuẩn hóa), `live_inspection` (trạng thái, chuỗi chuyển hướng, IP phân giải,
tiêu đề trang, có ô nhập mật khẩu hay không), `classification_note`.

Phân loại: `phishing_url` \| `malware_url` \| `suspicious_url` \| `no_known_threat` \| `unknown`.
**`no_known_threat` không có nghĩa là an toàn.**

### `POST /scan/phone`
```json
{ "phone": "0901234567" }
```
Trả `phone` (chỉ dạng che), `community` (số báo cáo, số đã xác minh, số người báo cáo riêng biệt,
độ tin cậy), `spoofing_warning`, `official_channels`, `data_note`.

### `POST /scan/image` — `multipart/form-data`, field `file`
PNG/JPEG/WebP, tối đa 5MB. Trả thêm `ocr` (`status`, `engine`, `language`, `confidence`, `text`, `note`).
Nếu OCR không đọc được chữ, hệ thống trả `insufficient_evidence` thay vì đoán.

### `GET /scan/history?limit=20&offset=0&scan_type=message`
Lịch sử theo tài khoản (nếu đăng nhập) hoặc theo session fingerprint.

### `GET /scan/{scan_id}` — chi tiết đầy đủ một lượt quét đã lưu.

---

## Community reports

### `GET /reports/categories` — danh sách loại hình lừa đảo
### `POST /reports`
```json
{ "entity_type": "phone|url|message|other", "entity_value": "...",
  "scam_category": "banking_phishing", "description": "..." }
```
Trả `status: "new_report"` + `duplicate_detected`. Với `entity_type=phone`, response chỉ chứa
`masked_number` và kèm cảnh báo caller-ID spoofing.

### `GET /reports?limit=20&entity_type=url`
Chỉ trả báo cáo **đã kiểm duyệt và đặt công khai**. Số điện thoại luôn ở dạng che,
URL chỉ hiện hostname, danh tính người báo cáo không bao giờ được trả về.

---

## Threat intelligence

| Endpoint | Mô tả |
|---|---|
| `GET /intelligence/url?url=...` | Tra cứu URL trong dữ liệu đã đồng bộ (không gọi ra ngoài) |
| `GET /intelligence/url/feed?limit&source&verdict` | Duyệt kho URL đang lưu |
| `GET /intelligence/phone?phone=...` | Tổng hợp báo cáo cộng đồng cho một số |
| `GET /intelligence/phone/top?limit` | Các số bị báo cáo nhiều nhất (đã ẩn danh) |

## Campaigns

| Endpoint | Mô tả |
|---|---|
| `GET /campaigns` | Danh sách chiến dịch, kèm `caveat` về giới hạn suy luận |
| `GET /campaigns/{id}` | Thực thể liên quan (kèm **lý do liên kết**) + các mẫu thuộc cụm |

## Dashboard

`GET /dashboard/stats?days=14` → `totals`, `trends[]`, `by_category[]`, `by_risk_level[]`,
`recent_activity[]`, `sources[]`, `model`.

## Admin (cần vai trò `admin` hoặc `analyst`)

| Endpoint | Mô tả |
|---|---|
| `GET /admin/reports?status=` | Hàng đợi kiểm duyệt |
| `PATCH /admin/reports/{id}` | `{ status, moderation_note, is_public }` |
| `GET /admin/phone-reports` · `PATCH /admin/phone-reports/{id}` | Kiểm duyệt báo cáo số điện thoại (tự động tính lại trạng thái số) |
| `POST /admin/sources/refresh` | Đồng bộ lại threat feed (chạy nền) |
| `POST /admin/model/retrain` | Huấn luyện lại classifier từ `message_samples`, trả về chỉ số mới |
| `GET /admin/users` · `GET /admin/audit-logs` | Quản lý người dùng · nhật ký hệ thống |

---

## Mã lỗi

| Mã | Khi nào |
|---|---|
| `400` | Dữ liệu đầu vào không hợp lệ (URL/số điện thoại sai định dạng) |
| `401` | Thiếu hoặc sai token |
| `403` | Không đủ quyền (endpoint admin) |
| `404` | Không tìm thấy bản ghi |
| `409` | Email đã được đăng ký |
| `413` | Ảnh vượt quá giới hạn dung lượng |
| `415` | Định dạng ảnh không được hỗ trợ |
| `422` | Lỗi validate của Pydantic |
| `429` | Vượt rate limit |

## An Tâm AI — API phiên xác minh

Danh sách endpoint mới và quy tắc quyền/hạn/token: [AN_TAM_IMPLEMENTATION.md](AN_TAM_IMPLEMENTATION.md). Các endpoint nằm cùng base `/api/v1`; schema chi tiết có tại Swagger `/docs`.

Lịch sử scan và `GET /scan/{scan_id}` hiện yêu cầu chủ tài khoản hoặc cookie phiên trình duyệt tương ứng. Scan không đăng nhập không còn dùng IP/User-Agent làm quyền đọc dữ liệu. Quét URL mặc định thụ động; `URL_FETCH_ENABLED=false` ngăn fetch trực tiếp dù client gửi `deep=true`.


## Realtime cập nhật phiên

- `WS(S) /api/v1/sessions/{id}/ws`: phòng chat xác thực bằng frame đầu tiên, không đặt JWT/guest credential trong URL.
- `GET /api/v1/sessions/{id}/messages?before_sequence=...&limit=50`: tải tin nhắn cũ theo cursor, tối đa 100/lần, có kiểm tra quyền.
- Snapshot phiên có thêm `messages`, `chat_sequence`, `has_more_messages`, `recipient_joined`.
- Draft có thể chưa có câu hỏi; phát hành bắt buộc có câu hỏi. UI hiện hành gửi nguyên bộ phản hồi một lần, không có chat tự do.

Protocol đầy đủ, quy tắc reconnect và vô hiệu hóa kết quả AI: [REALTIME_CHAT.md](REALTIME_CHAT.md).


## Yêu cầu xác thực một lượt

- `POST /sessions/questions`: `{purpose}` → gợi ý ban đầu, không tạo/gửi yêu cầu.
- Tạo draft và `/publish` gửi bộ câu hỏi cố định; phải có ít nhất một câu. UI chọn/chỉnh một câu trước khi gửi.
- `POST /sessions/{id}/responses`: `{answers:[...]}`. Chỉ người nhận, trả lời đủ một lần. Retry giống nhau idempotent; nội dung khác lần hai `409`. Không nhận câu hỏi ngược.
- Các mutation `/sessions/{id}/questions`, `/questions/{qid}/answer`, `/review`, `/confirm-transaction` bị chặn để không vượt quy tắc một lượt. Không gửi chat qua WebSocket (`message` → `409`).
- `POST /sessions/{id}/decision`: `{decision: APPROVED|REJECTED, expected_version, human_confirmed}`. Chỉ người gửi; không cần AI hoặc xác nhận của bên kia.
- Snapshot có `verification_exchange: {questions, answers, submitted, can_respond}`. WS/WSS push sau commit; không polling REST.

[Luồng và quy tắc đồng thời](VERIFICATION_MESSAGE.md). API lịch sử vẫn đọc được dữ liệu cũ theo quyền.

## Trợ lý AI

- `GET /assistant/status`: trạng thái cấu hình AI, không trả key.
- `POST /assistant/chat`: yêu cầu đăng nhập, body `{messages:[{role:"user"|"assistant",content:"..."}]}`, tối đa 16 tin/12.000 ký tự tổng. Response gồm `reply`, `suggested_questions`, `action_guidance`, `sources`, `provider`, `model`.
- `POST /assistant/chat/stream`: cùng xác thực và body; trả SSE với `status`, các mảnh `delta`, `done` có metadata đầy đủ, hoặc `error`. Dùng `fetch` streaming để gửi Bearer token; hủy request sẽ đóng luồng.
- `/sessions/questions` trả thêm `provider_status` (`ok`, `fallback`, `offline`), `note`, và `model` nếu gọi model thành công. Fallback câu mẫu có nhãn; không giả lập AI thành công.
- `/history` phân trang chung scan/phiên, trả `has_more`.

[Cấu hình, quyền và kiểm tra AI](AI_ASSISTANT.md).
