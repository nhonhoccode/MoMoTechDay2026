# Phòng xác minh realtime

Giao diện mới nhất dùng một màn chat với một ô nhập, không chia tab hỏi–đáp/chat: [CONVERSATION_UI.md](CONVERSATION_UI.md). Transport/quyền bên dưới giữ nguyên.

Luồng hiện hành là người nhận trả lời và gửi phản hồi, người gửi đọc rồi tự quyết định; không có bước đánh dấu khớp hay xác nhận hai bên; xem [BILATERAL_VERIFICATION.md](BILATERAL_VERIFICATION.md). Người gửi tự quyết định chuyển hay không, không bắt buộc dùng AI.

Triển khai realtime theo điều chỉnh của chủ dự án ngày 02/12/2026. Mỗi phiên là phòng chat hai chiều có thông tin giao dịch và thời hạn, kèm công cụ AI và quyền quyết định của người gửi.

## Luồng sử dụng

Tạo phiên/lấy link mời trong một lần gửi → người nhận vào phiên, trả lời và gửi phản hồi → người gửi đọc, thấy ổn thì chọn chuyển hoặc chọn không chuyển. Chat và AI là tùy chọn. Câu hỏi mở đầu là tùy chọn (0–5), được gửi như thẻ câu hỏi của người gửi khi phòng mở. Cả hai phía có thể nhắn tiếp trong thời hạn. Kết thúc/hủy/hết hạn khóa gửi tin.

Thông tin giao dịch đã phát hành không thay đổi. Tài khoản hoặc quyền vào phòng không chứng minh danh tính thực tế. Không tự thực hiện thanh toán.

## Transport và quyền

Endpoint: `/api/v1/sessions/{id}/ws`. HTTP local dùng `ws://`, HTTPS dùng `wss://`; frontend suy ra từ URL API cùng origin. Không có vòng polling REST trạng thái phòng. Heartbeat trên socket mỗi 15 giây giữ kết nối và kiểm tra lại quyền/trạng thái; sự kiện commit được đẩy ngay qua pub/sub.

Socket kiểm tra Origin trước khi accept. Frame đầu phải tới trong 8 giây:

```json
{"type":"authenticate","access_token":"JWT hoặc bỏ trống","guest_credential":"credential khách hoặc bỏ trống"}
```

Credential không nằm trong query string, lịch sử URL hoặc access log. Actor và vai trò lấy tại server. Quyền/expiry được kiểm tra lại khi đọc snapshot, gửi tin và gửi typing; tài khoản bị khóa, khách bị thu hồi quyền hoặc hết hạn sẽ ngừng truy cập. Không nhận `sender_id` hoặc vai trò do client tự khai.

## Client gửi

```json
{"type":"message","client_message_id":"UUID tạo tại client","content":"Nội dung tối đa 2000 ký tự"}
{"type":"typing"}
{"type":"ping"}
```

Server giới hạn tốc độ, kích thước frame và tối đa 2000 tin/phiên. Typing chỉ là sự kiện tạm thời, không lưu DB. Mỗi tin có `sequence` tăng dưới khóa row PostgreSQL và UUID. Khóa duy nhất `(session_id,sender_role,client_message_id)` giúp retry không tạo bản sao; cùng mã nhưng khác nội dung bị từ chối.

## Server gửi

- `snapshot`: dữ liệu phiên theo quyền và tối đa 100 tin gần nhất. Có `version`, `chat_sequence`, `server_now`, thời hạn và các trường `verification_questions`, `verification_progress`, `participant_confirmations`, `transfer_decision`, `decision_context`.
- `message_ack`: tin đã commit tại DB, gồm ID, sequence, role, nội dung và thời điểm.
- `typing`, `presence`: đang nhập/hiện diện, gắn vai trò và connection ID server cấp; không phải dấu hiệu xác minh danh tính.
- `error`: thông báo từ chối và `client_message_id` để hiển thị/gửi lại đúng tin.
- `closed`: phòng kết thúc/hết hạn; chuyển sang chỉ đọc.
- `unavailable`: không còn quyền hoặc xác thực không hợp lệ; xóa nội dung phòng khỏi view.

Khi mất mạng, frontend retry với khoảng chờ tăng đến 10 giây, giữ các tin chưa xác nhận trong bộ nhớ tab. Snapshot lúc reconnect đối chiếu tin đã lưu; phần còn lại dùng lại client ID để retry. Tin được lưu server sẽ còn sau reload; tin chưa tới server không được cam kết giữ qua việc đóng/reload tab.

Tin cũ tải qua `GET /api/v1/sessions/{id}/messages?before_sequence=...&limit=50`; mỗi trang tối đa 100 tin. Cursor dựa vào sequence, không dựa vào đồng hồ client.

## Đồng bộ và AI

`verification_messages` lưu transcript. `verification_sessions.chat_sequence` đếm thứ tự. Migration `0004_session_chat` chạy sau `0003`. Migration 0003 được cố định schema cũ để cả database đã có lẫn cài mới đều nâng cấp đúng.

Notify chỉ phát sau transaction commit. Local queues phục vụ kết nối trong cùng worker; Redis Pub/Sub truyền invalidation/typing/presence giữa các worker. Redis channel không chứa nội dung tin hoặc credential. Nếu Redis lỗi, cùng worker vẫn có cập nhật local; kết nối cần reconnect sau khi Redis phục hồi để bảo đảm nhận cập nhật giữa các worker. Nội dung thật được đọc lại từ PostgreSQL theo quyền. Redis không phải nơi lưu lịch sử.

AI nhận một phần cuối transcript có giới hạn độ dài, các nguồn `chat:<sequence>:<role>` và thông tin giao dịch đã khóa. Bộ offline vẫn chỉ dùng rule/đối chiếu số tiền; LLM ngoài có schema và kiểm tra trích dẫn. Tin mới tăng version, xóa kết quả cũ, đưa phiên về đang trò chuyện. AI đang chạy mà có tin mới/hủy/hết hạn thì kết quả đến muộn không được ghi. Quyết định của người gửi không phụ thuộc vào phân tích AI. Thao tác quyết định dùng version hiện tại và một lần xác nhận lựa chọn của người gửi; không cần checklist hoặc xác nhận của người nhận.

Xóa nội dung phiên cũng xóa các tin nhắn trong DB và thu hồi lời mời. Nhật ký tối thiểu được giữ, không chứa nội dung chat.

## Nginx, WSS và chạy local

Nginx `/api/` chuyển tiếp `Upgrade`, `Connection` và Host có port, dùng HTTP/1.1, timeout 1 giờ, tắt buffering. Caddy production chuyển tiếp upgrade qua HTTPS. Chỉ đặt `NEXT_PUBLIC_API_BASE_URL=/api/v1` để tránh localhost hoặc mixed content trên thiết bị khác/HTTPS. `PUBLIC_WEB_URL` phải trỏ URL người nhận thực sự mở được.

Sau cập nhật source: `docker compose exec backend alembic upgrade head`; kiểm tra và reload Nginx. Nếu đổi biến môi trường frontend, recreate service. Bản demo hiện dùng http://localhost:8080; không thay đổi VPS/domain trong đợt chỉnh sửa này.

## Kiểm chứng

Luồng hỏi–đáp hiện tại đã qua 77 test backend và browser QA 15 mục qua WSS/TLS local, không gọi AI, không polling. Ảnh/báo cáo ở `artifacts/simple-verification/`. Xem [chi tiết](BILATERAL_VERIFICATION.md). Các kết quả dưới đây ghi lại đợt triển khai transport trước đó.

- 58 test PASS (49 test cũ và 9 test chat mới), gồm hai chiều, typing, reconnect history, deduplication, outsider/origin, expiry/cancel, vô hiệu hóa AI cũ, tin mới khi AI đang chạy, thứ tự đồng thời, phân trang và Redis publish từ nguồn ngoài local queue.
- Đã chạy migration từ DB rỗng đến 0004 và nâng cấp DB đã có.
- Frontend build và TypeScript thành công.
- Chrome headless qua proxy TLS local dùng WSS thật, hai browser context độc lập với một context mobile 390×844: không polling GET phòng, typing và tin hai chiều, cố tình ngắt socket khi gửi rồi reload không bị lặp, AI dựa vào chat, tin mới vô hiệu hóa phân tích, đóng phòng trên cả hai bên và chặn người ngoài.
- Kết quả browser và ảnh nằm tại `artifacts/realtime/`. TLS local dùng chứng chỉ test tự ký và được bỏ kiểm tra trust chỉ trong QA; chưa nghiệm thu domain HTTPS public.

Chạy test chat cần DB/Redis test riêng và `ANTAM_TEST_DATABASE_URL` bằng `DATABASE_URL`. CI đã có cả PostgreSQL và Redis service. `scripts/browser_qa.cjs` nhận `QA_WEB_URL`, `PLAYWRIGHT_MODULE`, `CHROME_EXECUTABLE` như hướng dẫn bàn giao.
