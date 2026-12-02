# Phiên hỏi–đáp trước khi chuyển khoản

**Phiên bản trước. Luồng hiện hành là [message xác thực một lượt](VERIFICATION_MESSAGE.md), đã bỏ chat tự do và mọi lượt gửi bổ sung.**

**Giao diện mới nhất:** [một màn chat, một ô nhập](CONVERSATION_UI.md). Bên dưới mô tả dữ liệu/quyền của phiên; các mô tả tab và nút Gửi phản hồi thuộc UI trước, đã thay bằng chat và nút Gửi.

Luồng hiện hành theo chỉnh sửa của chủ dự án ngày 02/12/2026: **người nhận trả lời và gửi phản hồi; người gửi đọc, thấy ổn thì tự chọn chuyển khoản**.

## Trải nghiệm

1. Người gửi nhập người nhận, số tiền, mục đích, hạn và câu hỏi. Bấm **Tạo phiên & lấy link mời**, gửi riêng link/QR cho người nhận.
2. Người nhận vào phiên, nhập câu trả lời và bấm **Gửi phản hồi**. Mỗi phản hồi gắn với câu hỏi và hiện ngay ở phía người gửi qua WebSocket/WSS.
3. Người gửi đọc phản hồi rồi chọn **Tôi sẽ chuyển khoản** hoặc **Tôi không chuyển khoản**. Hộp xác nhận chỉ cần một lần bấm ghi nhận lựa chọn.

Câu hỏi và câu trả lời nằm chung một danh sách. Không còn hai tab “Cần tôi trả lời / Tôi đã hỏi”, bước đánh dấu khớp, bước xác nhận giao dịch của từng bên hoặc checklist thiếu mục. Không bắt buộc người nhận phải hỏi lại. Người gửi có thể hỏi thêm và người nhận có thể bổ sung câu trả lời; hỏi lại phía người gửi là lựa chọn phụ. Mỗi bên vẫn được đặt tối đa 5 câu.

**Trao đổi thêm** giữ chat tự do, typing/presence và reconnect. Câu trả lời đang soạn được giữ khi đổi qua lại tab chat; bản chưa gửi chỉ nằm trong bộ nhớ trang, không cam kết giữ sau reload. Dữ liệu đã lưu được phục hồi khi mở lại phiên. Link mời được giữ trong sessionStorage của tab người gửi cho đến khi được dùng/hết hạn/đóng phiên.

## Quyết định của người gửi

Chỉ người gửi được quyết định. Không cần đánh giá câu trả lời, câu hỏi ngược, xác nhận của người nhận hay kết quả AI. Người gửi có thể chọn khi còn câu chưa trả lời; các số đếm tiến độ chỉ mô tả phản hồi, không cấp hoặc chặn quyền chuyển.

UI yêu cầu một lần xác nhận lựa chọn với số tiền và người nhận. Request mang `human_confirmed=true` và `expected_version` đã xem. Nếu có cập nhật trong khi hộp đang mở, nút ghi nhận bị khóa: đóng hộp, đọc phản hồi mới và chọn lại. Server kiểm tra version dưới khóa phiên nên không ghi quyết định dựa trên bản cũ.

`transfer_decision` là `will_transfer` hoặc `will_not_transfer`. `decision_context` giữ version, số phản hồi đã có tại lúc chọn, câu chưa trả lời và ghi chú tùy chọn; có actor và thời điểm quyết định. Ứng dụng chỉ ghi nhận lựa chọn; người gửi thực hiện chuyển tiền riêng tại ngân hàng/ví. Hết hạn/hủy/quyết định xong thì cả hai phía chỉ đọc.

## Dữ liệu, tương thích và transport

Tiếp tục dùng schema migration `0005_bilateral_verification`; không cần migration mới. Câu hỏi/câu trả lời lưu trong `verification_questions`, diễn biến liên kết trong `verification_messages`. Dữ liệu cũ không bị xóa khi đổi giao diện.

Các endpoint `/review` và `/confirm-transaction`, trường đánh giá/xác nhận cũ còn để tương thích. UI hiện hành không gọi chúng, và chúng không ảnh hưởng quyền quyết định. `acknowledge_incomplete` không còn là điều kiện để chọn chuyển. `verification_progress.ready` chỉ cho biết các câu hỏi của người gửi đã được trả lời, không đánh giá câu trả lời đúng hay chứng minh danh tính.

HTTP mutation cho câu hỏi/câu trả lời/quyết định được đẩy snapshot qua socket sau commit. Không polling REST trạng thái. Chỉ bên được hỏi trả lời; revision và client ID bảo vệ bổ sung/gửi lại. Mọi mutation kiểm tra quyền, hạn và trạng thái dưới khóa row phiên. Giới hạn độ dài, số câu, tốc độ, riêng tư và xóa nội dung giữ nguyên.

## Kiểm chứng

77 test backend PASS trên PostgreSQL/Redis thử nghiệm riêng. Gồm trường hợp chỉ có một phản hồi đã chọn được, không review/xác nhận/câu hỏi ngược/AI; người gửi vẫn tự chọn khi còn câu chưa trả lời; quyền, revision/version cũ, chống lặp, đồng thời, hết hạn và xóa nội dung.

Browser QA dùng tài khoản riêng, hai context độc lập với một context mobile 390×844, qua WSS/TLS local. Qua 15 mục: tạo/mời, câu hỏi–đáp chung danh sách, bản đang soạn khi đổi tab, gửi phản hồi live, không có bước đối chiếu cũ, hỏi lại tùy chọn, bổ sung khi hộp quyết định đang mở, reconnect không lặp, reload, chọn chuyển và chọn không chuyển sau phản hồi, kết quả chỉ đọc ở phía người nhận, quyền tự quyết khi còn câu chưa trả lời, người ngoài bị chặn và không tràn ngang. Đo được 0 gọi AI, 0 GET polling, 0 page error. Ảnh/báo cáo: `artifacts/simple-verification/`.

HTTPS public vẫn chờ chủ dự án cấu hình VPS/DNS. TLS local chỉ dùng kiểm chứng.
