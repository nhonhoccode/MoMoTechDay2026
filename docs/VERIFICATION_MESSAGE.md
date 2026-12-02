# Một yêu cầu xác thực, một lần trả lời

Luồng hiện hành theo điều chỉnh mới nhất ngày 02/12/2026: gợi ý câu hỏi trước; gửi một yêu cầu cố định; nhận một phản hồi; người gửi tự quyết định chuyển hay không. Phiên không phải chat tự do.

## Sử dụng

1. Người gửi nhập người nhận, số tiền, mục đích rồi bấm **Gợi ý câu hỏi**. Gợi ý xuất hiện trước khi tạo/phát hành yêu cầu. Chọn một câu, có thể chỉnh nội dung, rồi bấm **Gửi yêu cầu xác thực**.
2. Gửi riêng link mời cho người nhận. Người nhận mở yêu cầu, nhập câu trả lời và bấm **Gửi câu trả lời** đúng một lần. Không có nút hỏi lại, bổ sung hay gửi tin nhắn tiếp.
3. Phản hồi hiện ngay qua WS/WSS ở phía người gửi. Người gửi đọc và chọn **Chuyển khoản / Không chuyển**. AI chỉ hỗ trợ tùy chọn; ứng dụng ghi nhận lựa chọn, không thực hiện thanh toán.

Câu hỏi sau khi gửi bị khóa. Sau khi trả lời, ô nhập biến mất ở mọi cửa sổ và sau reload. Trạng thái vẫn cập nhật realtime để hai bên xem kết quả cuối. Thông tin/QR/AI mở trong menu, không thêm bảng hoặc tiến độ vào màn chính.

## Quy tắc server

- `POST /sessions/questions` gợi ý ban đầu; chưa tạo phiên hoặc gửi nội dung cho người nhận.
- `POST /sessions` lưu draft; `/publish` khóa giao dịch/câu hỏi, tạo yêu cầu. Không phát hành nếu chưa có câu hỏi. Các lần cấp lại link chỉ thay credential mời, không thêm yêu cầu/câu hỏi.
- `POST /sessions/{id}/responses` nhận toàn bộ `{answers:[...]}` trong **một transaction dưới khóa row phiên**. UI mới chọn một câu; các phiên/API cũ có tối đa 5 câu phải trả lời đủ một lần.
- Chỉ người nhận được trả lời. Câu trả lời, bản ghi liên kết, trạng thái SUBMITTED và một event được commit cùng nhau. Sau đó nội dung bất biến.
- Retry có cùng toàn bộ câu trả lời trả về trạng thái đã lưu, không thêm event/tin và không tăng version. Nội dung lần hai khác bị `409`; hai request đồng thời khác nội dung chỉ một request thắng. Hai retry giống nhau cũng chỉ có một phản hồi thực tế.
- `/questions`, `/questions/{qid}/answer`, `/review`, `/confirm-transaction` không còn là các mutation được dùng để trao đổi tiếp. Server chặn chúng; gọi endpoint câu trả lời riêng không vượt qua được giới hạn một lần.
- Frame WebSocket `message` bị `409` cho cả hai vai trò. Socket giữ authentication, snapshot, presence/typing, ping và thông báo kết thúc; không dùng để chat.
- Không còn yêu cầu câu hỏi ngược, review, xác nhận riêng từng bên hoặc AI trước quyết định. Version và xác nhận lựa chọn của người gửi vẫn bảo vệ quyết định khi phản hồi vừa tới.

Snapshot có `verification_exchange: {questions, answers, submitted, can_respond}`. Các trường cũ giữ để đọc dữ liệu/AI. Không cần migration; dùng dữ liệu `responses`, câu hỏi và transcript hiện có. Phản hồi từ UI trước đã lưu cũng khóa lượt trả lời khi nâng cấp; không xóa dữ liệu cũ.

## Kiểm chứng

**78 test backend PASS**, có kiểm tra đề xuất theo mục đích, câu hỏi bị khóa, phản hồi nguyên tử, retry, gửi khác nội dung, đồng thời, các đường bypass, quyền/hạn, WSS, lịch sử riêng/xóa nội dung và quyết định người gửi không cần AI. Các test chat nhiều lượt và review/câu hỏi ngược đã được thay bằng test từ chối các thao tác đó theo yêu cầu mới.

Frontend build và TypeScript thành công. Browser QA **16 mục PASS**, người gửi tại localhost:8080 qua WS, người nhận mobile qua WSS/TLS loopback. Đã kiểm tra gợi ý trước khi gửi, không có composer bên gửi, gửi một lần, reload vẫn khóa, retry không tăng version, từ chối sửa và chat qua WS, quyết định cũ khi có phản hồi, cả hai lựa chọn của người gửi và viewport 390×844/390×530. 0 GET polling, 0 gọi AI phân tích bắt buộc, 0 page error. Ảnh/báo cáo ở `artifacts/single-exchange/`.

Gợi ý demo mặc định là mẫu nội bộ; cấu hình provider ngoài chỉ ở server. HTTPS public tiếp tục chờ chủ dự án cấu hình.
