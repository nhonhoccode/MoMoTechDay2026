# Giao diện phiên dạng cuộc trò chuyện

**Phiên bản trước. Luồng hiện hành là [message xác thực một lượt](VERIFICATION_MESSAGE.md), đã bỏ chat tự do và mọi lượt gửi bổ sung.**

Cập nhật theo phản hồi UI/UX ngày 02/12/2026: phiên xác minh là một màn chat, không phải bảng theo dõi quy trình.

## Màn hình chính

- Đầu màn hình chỉ có người đang trò chuyện, trạng thái gọn và một dòng số tiền/mục đích.
- Câu hỏi và câu trả lời nằm trong các bong bóng chat. Chỉ có **một ô nhập và nút Gửi**. Câu trả lời đầu tiên tự liên kết với câu hỏi đang chờ; nhiều câu hỏi vẫn dùng cùng ô nhập. Có thể bấm Trả lời trên câu hỏi để bổ sung sau đó, hoặc bỏ trích dẫn để nhắn bình thường.
- Sau khi người nhận phản hồi, phía người gửi hiện **Không chuyển / Chuyển khoản** ở dưới ô nhắn. Một hộp xác nhận ngắn ghi nhận lựa chọn. Chỉ người gửi quyết định; ứng dụng không thực hiện thanh toán.
- Link mời, QR, chi tiết phiên và AI được mở khi cần qua nút mời hoặc menu **···**. Không có sidebar, tab hỏi–đáp/chat, các thẻ đối chiếu, phần tiến độ, CTA scanner hoặc footer trong phòng chat.
- Trước phản hồi, người gửi vẫn có quyền quyết định trong menu. Hết hạn/hủy/quyết định xong thì phiên chỉ đọc.

Form tạo phiên chỉ hiện tên người nhận, số tiền, mục đích, câu hỏi và **Tạo phiên**. Thời hạn/email/câu hỏi thêm/liên kết lịch sử ở trong một mục tùy chọn. Người nhận mở link và bấm **Vào trò chuyện**.

## Triển khai

`AppShell` dành khung riêng cho tạo phiên/tham gia/phòng chat. `SessionChat` dùng transcript và câu hỏi đã lưu; không thêm schema hoặc xóa dữ liệu cũ. Một ô nhập gửi câu trả lời có liên kết qua HTTP mutation hoặc tin nhắn tự do qua socket. Snapshot được đẩy sau commit; không polling REST. Revision, chống lặp, quyền và version quyết định dùng cơ chế hiện hành. Phản hồi mới trong lúc xác nhận sẽ khóa lựa chọn cũ.

Khung chat có chiều cao theo viewport, cuộn riêng vùng tin nhắn và giữ ô nhập ở dưới. Khi bàn phím làm nhỏ viewport, khung được điều chỉnh theo `visualViewport`. Bản nháp không mất khi mở/đóng thông tin phiên. Nội dung lịch sử legacy vẫn đọc được.

Đã rebuild/recreate frontend tại localhost:8080 với dependencies và cache mới; runtime xác nhận Next.js 14.2.35. Khi đổi dependencies trong môi trường dev dùng volume ẩn danh, cần cập nhật cả volume dependencies thay vì chỉ rebuild image:

```sh
docker compose up -d --build --no-deps --force-recreate --renew-anon-volumes frontend
docker compose exec nginx nginx -s reload
```

Không thay đổi DB/Redis hoặc VPS/domain.

## Kiểm chứng

Build production frontend và TypeScript qua. Browser QA dùng tài khoản riêng, người gửi tại **http://localhost:8080** qua WS và người nhận mobile qua proxy TLS loopback/WSS, cùng backend. Qua **18 mục**: form gọn; một màn chat không nav/tab; một composer; mời/chi tiết phụ; bản đang soạn; phản hồi live; quyền quyết định; chat hai chiều; reconnect chống lặp; phản hồi mới khi xác nhận; chọn chuyển không AI; reload phiên đã đóng; nhiều câu hỏi; chọn không chuyển; dừng trước phản hồi; người ngoài; không tràn ngang/cuộn toàn trang; ô nhập vẫn nhìn thấy ở 390×530.

Báo cáo và ảnh ở `artifacts/conversation-ui/`; kiểm tra mobile 390×844 và 390×530. Đo được 0 page error, 0 GET polling và 0 gọi AI trong quy trình chính. Bộ 77 test backend trước đó không có thay đổi source trong lần sửa giao diện này. Chưa thử bàn phím/microphone trên thiết bị vật lý hoặc deploy HTTPS public.
