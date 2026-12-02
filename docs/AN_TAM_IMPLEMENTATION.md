# An Tâm AI — triển khai và bàn giao

Đối chiếu với `An_Tam_AI_PRD.md` ngày 02/12/2026. Stack tiếp tục dùng Next.js, FastAPI, PostgreSQL/pgvector, Redis. Không cần Supabase hoặc API thanh toán.

## Giao diện mới nhất

Một màn chat vừa viewport, một ô nhập/nút Gửi, hai nút quyết định riêng của người gửi sau phản hồi; các thông tin phụ mở trong menu. Đã dựng lại frontend ở cổng 8080 với cache/dependencies mới. Chi tiết và kiểm thử: [CONVERSATION_UI.md](CONVERSATION_UI.md).

## Dữ liệu hỏi–đáp

Hiện dùng một danh sách câu hỏi–phản hồi. Người nhận trả lời rồi gửi lại; người gửi đọc và chọn chuyển hoặc không chuyển. Đã bỏ đánh dấu khớp, xác nhận hai phía và yêu cầu phải hỏi lại. Tạo/mở phiên chỉ cần một lần gửi; người gửi chọn chuyển/không chuyển bằng hộp xác nhận, không phụ thuộc AI. Xem [BILATERAL_VERIFICATION.md](BILATERAL_VERIFICATION.md).

## Phòng chat realtime — cập nhật theo yêu cầu

Luồng chính là hỏi–đáp có thẻ liên kết trong phiên WebSocket/WSS giữa hai bên, có chat bổ sung, typing/presence, lưu lịch sử, reconnect và chống tin lặp. Không polling trạng thái. AI phân tích transcript là tùy chọn và kết quả được vô hiệu hóa khi có nội dung mới. Cấu hình và protocol: [REALTIME_CHAT.md](REALTIME_CHAT.md).

## Phạm vi đã triển khai

| PRD | Triển khai |
| --- | --- |
| SV-01–08 | Tạo/phát hành một bước, khóa giao dịch, link/QR, tài khoản nhận hoặc khách, hỏi–đáp liên kết, phân tích tùy chọn, quyết định của người gửi, hủy, hạn server, timeline |
| SV-09 | Chỉ bên được hỏi trả lời; hỏi thêm/hỏi lại/bổ sung là tùy chọn, tối đa 5 câu mỗi bên. Không yêu cầu review, hai xác nhận hay AI để người gửi quyết định |
| AI-01–04 | Tái dùng scanner/risk engine; phân tích phiên theo schema có mâu thuẫn, trích dẫn, tuyên bố chưa xác minh, 1–3 hành động và giới hạn |
| AI-05 | Truy xuất từ kho tài liệu nhỏ, gồm hướng dẫn nội bộ và tóm tắt cảnh báo công khai có nhà xuất bản/ngày/URL; gửi tài liệu tìm được vào gói phân tích |
| SC-01–03 | Tin nhắn, URL thụ động, ảnh OCR, QR không mở đích, PDF có lớp chữ/TXT, nhập giọng nói và đọc kết quả tùy trình duyệt |
| AG-01 | Hướng dẫn hành động trong kết quả phiên và scanner |
| UX-01–04 | Hai CTA ở trang chủ; màn hình gửi/nhận, hạn, nhãn danh tính, xác nhận trước quyết định, nội dung mới chữ lớn/nút 44px |
| MM-01–02 | Lịch sử riêng tài khoản, xóa nội dung tại nguồn, liên kết các phiên người gửi đã đồng ý lưu; không giám sát thiết bị |
| AC-01 | Bài học, tình huống giả lập/quiz chấm ở server, chọn chủ đề ưu tiên |

Các module bị loại trong PRD vẫn ngoài phạm vi. Academy cá nhân hóa bằng chủ đề người dùng tự chọn, không có hồ sơ hành vi ngầm. Kho tài liệu là bản biên tập có nguồn, không phải dịch vụ tra cứu cảnh báo trực tiếp.

## Vận hành

1. `cp .env.example .env`, đổi `JWT_SECRET`, `PHONE_HMAC_KEY`, mật khẩu DB và URL kết nối tương ứng.
2. `PUBLIC_WEB_URL` phải là URL người nhận mở được. Khi deploy dùng HTTPS, không đặt localhost.
3. Đặt `NEXT_PUBLIC_API_BASE_URL=/api/v1` để hai thiết bị gọi cùng máy chủ. Nginx chuyển API đến backend; Next có rewrite cho môi trường chạy trực tiếp.
4. `docker compose up -d --build`: entrypoint tự chạy migration đến `head` (hiện là `0005_bilateral_verification`).
5. Mặc định `LLM_PROVIDER=template`: offline, gợi ý câu hỏi theo mẫu, phát hiện bằng quy tắc và đối chiếu số tiền. Muốn phân tích ngữ nghĩa phong phú cần cấu hình nhà cung cấp, model và key ở server. Gọi LLM lỗi/sai schema thì phiên giữ SUBMITTED, không tự duyệt.
6. Kiểm tra điều khoản dữ liệu/quota của nhà cung cấp đã chọn. Chưa đo LLM ngoài và chưa có cam kết chi phí 0 đồng. Chỉ sử dụng nội dung giả lập khi demo.
7. Production: `APP_ENV=production`, `SEED_ON_STARTUP=false`, secrets ngẫu nhiên, HTTPS reverse proxy; không công khai cổng DB/backend, cấu hình backup và luân chuyển bản sao lưu theo chính sách đã công bố.

## API bổ sung

- `POST /api/v1/sessions/questions`: gợi ý câu hỏi ban đầu, người gửi duyệt/sửa.
- `POST /api/v1/sessions`; `PATCH /api/v1/sessions/{id}`: tạo/sửa DRAFT.
- `POST /api/v1/sessions/{id}/publish`: phát hành hoặc xoay link khi chưa ai đổi link.
- `POST /api/v1/sessions/{id}/qr`: SVG QR cho link còn hiệu lực; token chỉ trong body.
- `POST /api/v1/invitations/redeem`: đổi token một lần. Khách nhận credential riêng; trình duyệt giữ sessionStorage, gửi header `X-Session-Guest`.
- `GET /api/v1/sessions/{id}`: dữ liệu theo quyền; server_now cho đồng hồ. UI nhận cập nhật qua `WS /api/v1/sessions/{id}/ws`, không polling.
- `POST /api/v1/sessions/{id}/questions`, `/questions/{qid}/answer`, `/questions/{qid}/review`, `/confirm-transaction`: câu hỏi, trả lời; hai endpoint cuối chỉ giữ tương thích client cũ, UI không gọi. Snapshot mới được đẩy qua socket sau commit.
- `POST /api/v1/sessions/{id}/analyze`, `/decision`, `/cancel`. `/responses` còn để tương thích client cũ, không dùng trong UI hiện hành.
- `GET /api/v1/history`; `DELETE /api/v1/history/{session|scan}/{id}`.
- `GET /api/v1/sessions/{id}/related`: chỉ người gửi và chỉ các phiên đã đồng ý lưu.
- `POST /api/v1/scan/qr`, `/scan/document`: upload tối đa 5MB; PDF có lớp chữ tối đa 10 trang. PDF chỉ có ảnh cần dùng scanner ảnh để OCR từng trang.
- `GET /api/v1/knowledge?q=...`; `GET /academy?category=...`; `POST /academy/grade`.

## Bảo mật và tính nhất quán

Các ghi trạng thái lấy khóa row PostgreSQL. Hạn được kiểm tra sau khi lấy khóa theo đồng hồ DB. Phân tích chạy ngoài khóa để không chặn hủy; khi ghi kết quả phải lấy lại khóa, kiểm tra hạn/trạng thái/version. Kết quả đến sau hủy/hết hạn bị loại. Phản hồi và quyết định gửi lặp giống nhau trả lại trạng thái; dữ liệu khác bị từ chối. Token mời và credential khách lưu SHA-256; link dùng fragment để tránh access log. Nhật ký không lưu câu trả lời hay token.

Đã sửa đọc chi tiết scan theo chủ sở hữu. Khách scan dùng cookie ngẫu nhiên HttpOnly thay vì lấy IP/User-Agent làm quyền truy cập. Dashboard công khai che preview thật; campaign công khai chỉ hiển thị dữ liệu DEMO. Scan riêng không được đưa vào cụm công khai. Mẫu tương tự chỉ truy vấn trong tài khoản.

Xóa nội dung phiên chỉ do người gửi thực hiện; phiên đang mở cần hủy trước. Xóa tại nguồn làm trống nội dung và kết quả, thu hồi lời mời, giữ nhật ký tối thiểu. Người nhận đã liên kết cũng không còn xem được nội dung đã xóa. Backup cần chính sách riêng của đơn vị vận hành.

## Kiểm chứng

- Unit/API phiên: `cd backend && pytest tests/test_verification.py`.
- Tích hợp PostgreSQL: migration trên DB **riêng**, đặt `DATABASE_URL` và `ANTAM_TEST_DATABASE_URL` cùng trỏ vào DB đó, `REDIS_URL` trỏ Redis thử nghiệm rồi chạy `pytest`. Bộ test này tạo dữ liệu, không dùng DB production. Bộ đầy đủ hiện có 77 test, gồm `test_bilateral_verification.py` và `test_bilateral_realtime.py`.
- `pytest` chạy toàn bộ unit/API; test PostgreSQL tự skip nếu chưa chỉ định DB riêng.
- Frontend: `npm run build`, TypeScript không bỏ qua lỗi build.
- Đánh giá AI offline: `python scripts/evaluate_verification.py`, dữ liệu và kết quả thật trong `docs/verification_evaluation.json`. Tập 30 tình huống giả lập nhỏ, không phải benchmark thực tế. Lưu ý false positive khi lời khuyên chứa từ khóa rủi ro.

## Phần cần môi trường bên ngoài để nghiệm thu

HTTPS public/domain, cấu hình provider và kiểm tra điều khoản/quota, chạy thử LLM thật, thử mic/TTS trên thiết bị đích, kiểm tra thể lệ/cổng nộp hiện hành và nộp bài. Không có tích hợp MoMo/ngân hàng và không thực hiện chuyển tiền. Các file bàn giao tạo trong `artifacts/` chỉ chứa dữ liệu giả lập; review thông tin nhóm và URL trước khi nộp.

## Kiểm tra trình duyệt và file dự thi

`scripts/browser_qa.cjs` dùng Playwright Core và Chrome có sẵn. Có thể cài công cụ vào thư mục riêng, không đưa trình duyệt vào source. Đặt `PLAYWRIGHT_MODULE` tới package Playwright Core, `CHROME_EXECUTABLE` nếu Chrome khác đường dẫn mặc định và `QA_WEB_URL` khớp `PUBLIC_WEB_URL`; chạy `node scripts/browser_qa.cjs`. Script tự tạo tài khoản QA riêng và dùng hai browser context độc lập, có một context mobile 390×844; lưu ảnh và `browser-qa.json` vào `artifacts/conversation-ui/`. Tài khoản QA riêng giúp không trộn các phiên thử nghiệm vào lịch sử của tài khoản demo dùng chung.

Sau đó chạy `python scripts/package_handoff.py` (cần reportlab, Pillow, imageio-ffmpeg). Tạo hướng dẫn một trang A4, slide tám trang, walkthrough MP4 112 giây dựng từ màn hình QA thật có chú thích, và source ZIP bỏ `.env`/Git/dependencies/cache. Video không có thuyết minh và chưa phải video ghi thao tác liên tục; review/cá nhân hóa trước khi nộp. Các công cụ đóng gói này không phải dependency để chạy ứng dụng.


## Production cho momo-techday.kindredlattice.com

Dùng `docker-compose.production.yml`: frontend build production, API không reload, DB/Redis/backend không mở cổng host, nginx chỉ bind loopback `127.0.0.1:18080`. Tạo `.env.production` từ `.env.production.example` và sinh secrets ngẫu nhiên; file thật bị loại khỏi Git/ZIP. Dùng project Compose riêng `antam` để không đụng dịch vụ khác trên VPS.

Nếu host có reverse proxy, thêm virtual host cho domain trỏ `http://127.0.0.1:18080` và cấp TLS ở proxy đó. Nếu project được quyền sở hữu cổng 80/443, profile `edge` cung cấp Caddy tự cấp TLS sau khi DNS trỏ đúng máy: `docker compose -p antam --env-file .env.production -f docker-compose.production.yml --profile edge up -d --build`.

Chỉ bật `SEED_ON_STARTUP=true` trên môi trường demo có chủ đích vì tài khoản mẫu được công bố. Production secrets placeholder hoặc dưới 32 ký tự bị từ chối ngay lúc khởi động. Chưa triển khai lên VPS cho đến khi xác định được SSH host và đích DNS.

Cập nhật cuối: người dùng yêu cầu để lại phần deploy để tự cài VPS/DNS. URL dự kiến là `momo-techday.kindredlattice.com`; chưa kết nối hay thay đổi VPS nào. Bản vá Next.js 14.2.35 được chọn theo [thông báo bảo mật Next.js](https://nextjs.org/blog/security-update-2025-12-11). Các bài cảnh báo trong kho kiến thức dẫn về bài gốc của Bộ Công an, có ngày xuất bản và ghi rõ là tóm tắt biên tập.
