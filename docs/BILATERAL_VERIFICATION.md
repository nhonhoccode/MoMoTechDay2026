# Phiên xác minh chuyển khoản hai bên

Thực hiện theo chỉnh sửa của chủ dự án ngày 02/12/2026. Trọng tâm là hỏi–đáp và đối chiếu trong cùng phiên realtime, người gửi tự quyết định cuối cùng.

## Trải nghiệm

- Form tạo phiên tập trung vào người nhận, số tiền, mục đích và hạn. Email liên kết tài khoản, câu hỏi gửi trước và tùy chọn lịch sử đặt trong phần phụ. Tạo và phát hành thực hiện liên tiếp, không buộc người dùng qua thêm một màn hình nháp. Nếu phát hành lỗi, bản nháp được giữ để thử lại.
- Link mời được giữ trong sessionStorage của tab người gửi để reload không cần tạo lại link. Link hết hiệu lực sau một lần đổi, khi hết hạn, hủy hoặc được cấp lại. Khi bên kia đã vào, UI xóa link lưu tạm.
- Ba bước rõ ràng: mời vào phiên; hỏi và đối chiếu; người gửi quyết định. Mỗi vai trò có việc tiếp theo cụ thể và nút tới đúng câu hỏi hoặc phần đối chiếu.
- “Cần tôi trả lời” chỉ câu hỏi của bên kia; “Tôi đã hỏi” chứa các câu hỏi mình đặt. Trạng thái gồm chờ trả lời, chờ người hỏi xem, khớp theo đánh giá của người hỏi, hoặc cần làm rõ.
- Có yêu cầu làm rõ và câu trả lời bổ sung. Một câu trả lời mới phải được người hỏi xem lại, kể cả câu trước đã khớp.
- Mỗi bên tự đối chiếu tên người nhận, số tiền và mục đích; không xác nhận thay bên kia. Trạng thái này thể hiện việc đối chiếu trong phiên, không chứng minh danh tính thực tế.
- Chat tự do còn trong “Trao đổi thêm”, có thông báo tin mới, typing/presence và reconnect. Thẻ hỏi–đáp độc lập với cửa sổ 100 tin gần nhất nên câu hỏi cũ vẫn nhìn thấy.
- Câu trả lời đang soạn được giữ khi đổi tab câu hỏi hoặc qua chat bổ sung; bản chưa gửi chỉ nằm trong bộ nhớ của trang, không được hứa giữ sau reload.

## Quyết định của người gửi

Người gửi có hai lựa chọn: **tôi sẽ chuyển khoản** hoặc **tôi không chuyển khoản**. AI là phần hỗ trợ tùy chọn và không cấp quyền quyết định. Chọn chuyển không đòi phiên REVIEW_READY hoặc phải có kết quả AI.

Hộp quyết định hiển thị lại người nhận, số tiền, mục đích và toàn bộ mục chưa hoàn tất. Chọn chuyển khi còn mục thiếu cần xác nhận đã xem và vẫn chọn sau khi tự xác minh. Người dùng xác nhận hiểu đây là quyết định của mình. Mọi cập nhật trong lúc hộp mở làm version cũ không hợp lệ và yêu cầu xem lại. Lựa chọn không chuyển cũng có xác nhận UI, có thể thực hiện trước khi hai bên hoàn tất.

Server chỉ cho người gửi quyết định. Ghi `decided_by`, thời điểm và `decision_context`: version đã xem, có dùng AI không, các mục chưa xong mà người gửi đã biết và ghi chú tùy chọn. `transfer_decision` là `will_transfer` hoặc `will_not_transfer`; đây là ý định được lưu, không phải trạng thái đã thực hiện giao dịch ngân hàng.

Các câu trả lời đều được đánh dấu khớp và hai bên đã đối chiếu chỉ tạo `verification_progress.ready=true` để UI hướng dẫn. Không tự chấp thuận, không ngăn người gửi chọn không chuyển và không tự thực hiện thanh toán.

## Dữ liệu và API

Migration `0005_bilateral_verification` bổ sung:

- `verification_questions`: session, vai trò người hỏi, client ID chống lặp, câu hỏi, câu trả lời hiện tại, revision, đánh giá/ghi chú/thời điểm. Các câu mở đầu và câu trả lời legacy có sẵn được giữ khi nâng cấp.
- `verification_messages.kind`, `question_id`, `details`: liên kết diễn biến chat với câu hỏi/đáp/đánh giá/xác nhận. Lịch sử giữ các lần bổ sung; thẻ câu hỏi thể hiện bản mới nhất.
- `verification_sessions.participant_confirmations` và `decision_context`.

Các mutation theo câu hỏi dùng HTTP có auth hoặc guest credential, sau commit phát invalidation trên Redis/local broker cho các socket. Snapshot cùng phòng chứa đầy đủ câu hỏi, tiến độ từng vai trò, việc tiếp theo và lựa chọn cuối. Không có polling REST trạng thái phiên.

Chỉ người được hỏi trả lời, chỉ người hỏi đánh giá. `expected_answer_revision` bảo vệ việc bổ sung và xem xét câu trả lời. Mọi ghi lấy khóa session và kiểm tra quyền/trạng thái/hạn trong cùng transaction. Client IDs giúp retry không tạo bản sao; các thao tác đồng thời không làm mất xác nhận của một bên hoặc đánh dấu khớp một câu trả lời mới chưa được đọc.

Câu hỏi giới hạn 5 mỗi bên, 500 ký tự; câu trả lời 2000 ký tự; ghi chú 500 ký tự. Có giới hạn tốc độ và tổng số tin như room hiện hành. Từ khóa OTP/mật khẩu/giấy tờ/thông tin bí mật bị từ chối trong câu hỏi.

Xóa nội dung phiên xóa câu hỏi, câu trả lời, diễn biến chat, xác nhận và ngữ cảnh quyết định; chỉ giữ audit tối thiểu. Các thao tác kết thúc/hết hạn khóa cả chat lẫn hỏi–đáp và đối chiếu. Khách vẫn có giới hạn quyền theo thời hạn lời mời.

## Kiểm tra

Bộ test đầy đủ: 76 PASS, gồm 18 test mới cho quy trình hai bên, quyết định không dùng AI, chọn chuyển có xác nhận khi còn mục thiếu, từ chối sớm, quyền giữa hai bên, revision cũ, replay, giới hạn, riêng tư/xóa nội dung, push trạng thái và các race khi xác nhận/đánh giá/quyết định.

Browser QA dùng hai context độc lập, một context mobile 390×844, qua WSS/TLS local. Đã đi qua tạo/mời một bước, giữ bản đang soạn khi đổi tab, hai bên hỏi và trả lời, yêu cầu làm rõ/bổ sung, đánh giá của người hỏi, hai xác nhận riêng, reconnect/reload, quyết định của người gửi không gọi AI, người nhận chỉ đọc kết quả, từ chối trước khi hoàn tất và lựa chọn có biết các mục thiếu. Không có page error, tràn ngang hoặc REST polling trạng thái; số lần gọi AI bằng 0 trong bài thử. Ảnh và báo cáo ở `artifacts/verification-flow/`.

HTTPS public chưa triển khai, theo yêu cầu chờ cấu hình VPS/DNS của chủ dự án. Proxy TLS local chỉ dùng kiểm chứng, không phải hosting production.
