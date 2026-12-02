# Realtime cho yêu cầu xác thực

Luồng hiện hành là [một yêu cầu, một phản hồi](VERIFICATION_MESSAGE.md). WS/WSS đẩy trạng thái ngay giữa hai phía; không có chat tự do hoặc nhiều lượt gửi.

## Transport và quyền

`/api/v1/sessions/{id}/ws`: HTTP local dùng WS, HTTPS dùng WSS. Không polling REST trạng thái. Socket kiểm tra Origin; frame đầu phải tới trong 8 giây:

```json
{"type":"authenticate","access_token":"JWT hoặc bỏ trống","guest_credential":"credential khách hoặc bỏ trống"}
```

Không đặt credential trong query/history/access log. Vai trò được xác định ở server. Quyền, tài khoản hoạt động và thời hạn được kiểm tra lại; credential bị thu hồi hoặc phiên kết thúc thì ngừng ghi/truy cập theo quyền.

Client còn dùng `ping` và `typing`. Frame `message` trả lỗi `409` và không được lưu. Câu trả lời gửi nguyên bộ qua HTTP `/responses`; sau commit cả hai socket nhận snapshot.

Server gửi `snapshot`, `typing`, `presence`, `error`, `closed`, `unavailable`. Snapshot có version, server_now, thời hạn, `verification_exchange` và quyết định cuối. Typing/presence không chứng minh danh tính. Heartbeat mỗi 15 giây kiểm tra lại quyền/trạng thái; commit được push ngay qua broker.

Mất kết nối thì retry với khoảng chờ tăng tới 10 giây. Reconnect/reload đọc trạng thái đã lưu, không mở lại quyền trả lời. Nếu phản hồi HTTP bị mất sau commit, cùng bộ answers có thể retry an toàn: server trả lại trạng thái cũ và không tạo lượt gửi mới.

## Lưu trữ và đồng bộ

`verification_sessions.responses` giữ bộ phản hồi bị khóa. `verification_questions` và `verification_messages` lưu câu hỏi/câu trả lời liên kết. Một transaction cập nhật tất cả câu trả lời, transcript và event dưới khóa phiên. Giữ schema 0005, không cần migration mới.

Notify chỉ phát sau commit. Local queues phục vụ cùng worker; Redis Pub/Sub chuyển invalidation/presence/typing giữa worker, không chứa nội dung hoặc credential. Snapshot đọc lại PostgreSQL theo quyền. Nếu Redis lỗi, cùng worker vẫn được cập nhật; kết nối khác worker cần reconnect sau khi Redis hồi phục.

Endpoint lịch sử `/sessions/{id}/messages?before_sequence=...&limit=50` giữ để đọc dữ liệu cũ, có quyền và cursor sequence. Đây không phải endpoint cho phép chat. Xóa nội dung xóa câu hỏi, phản hồi, transcript và thu hồi lời mời; audit tối thiểu không có nội dung.

AI phân tích là tùy chọn. Thực thi ngoài khóa, kiểm tra lại version/trạng thái/hạn trước ghi. AI không mở lại lượt trả lời và không quyết định thay người gửi.

## Proxy và local

Nginx chuyển tiếp Upgrade/Connection/Host có port qua HTTP/1.1; Caddy production hỗ trợ upgrade/TLS. Dùng `NEXT_PUBLIC_API_BASE_URL=/api/v1` và `PUBLIC_WEB_URL` là URL người nhận mở được.

Browser QA thử người gửi **http://localhost:8080** qua WS và người nhận qua WSS/TLS loopback cùng backend; 16 mục qua, không GET polling. Test backend 78 PASS, gồm các race gửi khác/giống nhau và phản hồi đua với quyết định. Xem `artifacts/single-exchange/` và [VERIFICATION_MESSAGE.md](VERIFICATION_MESSAGE.md). TLS loopback không phải deploy domain public.
