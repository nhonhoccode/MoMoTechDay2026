# Trợ lý AI và câu hỏi xác thực

## Những luồng đã nối

- `/assistant`: chatbot nhiều lượt, có gợi ý mở đầu, lịch sử lưu cục bộ theo tài khoản trong trình duyệt, lỗi/thử lại, dừng trả lời và nút bắt đầu chủ đề mới. Cần đăng nhập để gửi nội dung. Câu trả lời được stream thật từ model tới giao diện qua SSE; trong lúc chờ, giao diện báo đang đọc tình huống, tra cứu hướng dẫn hoặc suy nghĩ câu trả lời.
- Trợ lý có thể gợi ý tối đa 3 câu hỏi ban đầu. Chọn “Dùng câu hỏi này” sẽ mang câu hỏi sang màn hình chuyển tiền; thông tin đang soạn được giữ khi đi từ màn hình chuyển tiền sang trợ lý.
- `/transfer`: chọn quan hệ → gọi model để gợi ý câu hỏi theo mục đích → người gửi chọn/sửa một câu → chọn thời hạn → gửi một yêu cầu. Không gửi tên, ngân hàng hoặc số tài khoản trong request gợi ý.
- Khi model không trả lời được, câu hỏi mẫu được ghi rõ nhãn và có nút gợi ý lại. Người dùng vẫn tự nhập hoặc sửa được câu hỏi; hệ thống không hiển thị câu mẫu như kết quả AI thật.
- Trong phiên, “AI xem giúp” hiển thị kết quả, điểm chưa khớp, 1–3 hành động, trích dẫn và giới hạn. AI không chấp thuận hay chuyển tiền.
- Scanner có nút mang tình huống sang trợ lý; nội dung được đặt vào ô soạn để người dùng xem trước, không tự gửi.
- Chatbot có nút mở scanner tin nhắn, URL hoặc số điện thoại. Chỉ chuyển bản nháp sang tab scanner; người dùng phải bấm “Phân tích” mới gửi nội dung tới API quét. Sau đó có thể mang tóm tắt kết quả về hỏi AI.
- Trợ lý thấy được vài hoạt động gần nhất của chính tài khoản đang hỏi (lượt quét và phiên xác minh), nên trả lời được "tôi vừa quét cái gì?" mà người dùng không phải kể lại. Chỉ đọc dữ liệu của chính họ, không có dữ liệu người khác.
- Kho tri thức có 13 bài; xếp hạng theo IDF có trọng số trường, ưu tiên bài thật sự nói về chủ đề thay vì bài nhắc qua. Câu hỏi lạc đề trả về rỗng — thà không trích nguồn còn hơn gắn nguồn sai dưới câu trả lời.
- Lịch sử phiên và scan được phân trang chung theo thời gian, không lặp/bỏ sót do chia offset riêng từng loại.
- Danh bạ demo kiểm tra tài khoản trước khi gửi: có tài khoản thì liên kết người nhận; chưa có tài khoản thì tạo link mời và mở phần chia sẻ, không phụ thuộc bật seed production.

Phiên xác thực vẫn chỉ nhận một bộ câu trả lời. Chatbot là nơi chuẩn bị hoặc tìm hiểu tình huống, không mở lại phiên hoặc gửi thêm câu hỏi trong phiên đã phát hành.

## Cấu hình phía server

Trong `.env` hoặc `.env.production` (không đưa file thật vào Git):

```dotenv
LLM_PROVIDER=openai
LLM_API_KEY=<API key riêng>
LLM_BASE_URL=https://<host>/v1
LLM_MODEL=<model được nhà cung cấp cấp quyền>
LLM_ENABLE_THINKING=false
```

App cũng đọc `API_KEY`, `Base_URL`, `MODEL` để tương thích bộ biến cũ. `LLM_*` có giá trị được ưu tiên. URL thiếu scheme được thêm `https://`. Chọn provider rõ ràng; `template` tiếp tục là chế độ không gọi model.

Với model Qwen, request gửi `chat_template_kwargs.enable_thinking=false` mặc định để dành thời gian cho phản hồi JSON ngắn; có thể cấu hình lại bằng `LLM_ENABLE_THINKING`. Tham số theo [tài liệu triển khai Qwen](https://qwen.readthedocs.io/en/stable/deployment/vllm.html). API có timeout, giới hạn output và kiểm tra schema; nội dung bị cắt ngắn hoặc sai định dạng không được dùng làm kết quả phân tích.

Key chỉ được dùng ở backend. Sau khi đổi env production, lần deploy Compose tiếp theo sẽ áp dụng cấu hình mới. Không cần thêm API key vào GitHub Actions hoặc frontend.

## API

- `GET /api/v1/assistant/status`: thông báo cấu hình có sẵn, không trả key hoặc URL chứa thông tin xác thực. Đây là trạng thái cấu hình, không phải kiểm tra sức khỏe của nhà cung cấp.
- `POST /api/v1/sessions/recipient`: đăng nhập, nhận `{email}` và chỉ trả `{available}`; không trả ID/thông tin hồ sơ. Dùng để chọn gửi vào tài khoản hay tạo link mời.
- `POST /api/v1/assistant/chat`: Bearer token; `messages: [{role: "user" | "assistant", content: "..."}]`. Tối đa 16 tin nhắn, 12.000 ký tự tổng, 3.000 ký tự/tin; tin cuối phải của user. Rate limit dùng quota AI theo tài khoản và IP.
- `POST /api/v1/assistant/chat/stream`: cùng body, auth và giới hạn với `/chat`; trả `text/event-stream`. Các event là `status` (`message`), `delta` (`text`), `done` (đáp án có metadata/nguồn) hoặc `error` (`message`). Proxy không buffer response. Client dùng `fetch` stream để gửi Bearer token và có thể hủy request.
- Response: `reply`, `suggested_questions`, `action_guidance`, `sources`, `provider`, `model`. Link tham khảo chỉ lấy từ kho tri thức phía server.
- Khi AI chưa cấu hình/timeout/sai schema ở `/chat`: trả `503`; ở `/chat/stream`, lỗi được gửi bằng event `error`. Nội dung đang soạn vẫn còn để thử lại. Không tạo câu trả lời giả như đã gọi model thành công.
- Câu trả lời đòi OTP, mật khẩu, giấy tờ hoặc thông tin thẻ **về phía người nói** bị chặn ở cả hai route. Lời khuyên an toàn có nhắc các từ đó ("ngân hàng không bao giờ hỏi mã OTP") vẫn hiển thị bình thường — bộ lọc xét hướng của yêu cầu, không xét từ khóa.
- Trên `/chat/stream`, chữ rời máy chủ trước khi object được kiểm tra xong. Nếu kiểm tra thất bại sau khi đã gửi chữ, event `error` kèm `discard: true` và giao diện **xóa hẳn** lượt trả lời đó, không giữ lại như câu trả lời dở và không ghi vào lịch sử.
- Mỗi tài khoản tối đa 2 luồng trả lời đồng thời; quá sẽ nhận `429`. Hạn mức AI tính theo tài khoản, không theo địa chỉ IP, nên đổi mạng không cấp thêm lượt.
- Request gửi kèm `recent_activity`: tối đa 5 mục gần nhất của chính tài khoản đó. Mỗi lượt quét gồm loại, mức rủi ro, điểm và trích đoạn ≤160 ký tự đã che; mỗi phiên gồm trạng thái, số tiền, mục đích đã che và vai trò. **Không** gửi tên người nhận. Mục đã xóa (`deleted_at`) không được đọc. Lỗi truy vấn thì bỏ qua ngữ cảnh chứ không làm hỏng câu trả lời.

Chatbot không lưu hội thoại lên server. Trình duyệt lưu tối đa 20 cuộc trò chuyện dưới localStorage, tách theo ID tài khoản; người dùng có thể đổi tên, xóa từng cuộc hoặc xóa tất cả. Dữ liệu chỉ có trên trình duyệt hiện tại, không được mã hóa bởi ứng dụng và sẽ mất khi xóa dữ liệu trang. **Bấm Đăng xuất sẽ xóa luôn lịch sử chat trên thiết bị đó**, để máy dùng chung không giữ lại tình huống của người trước; phiên đăng nhập tự hết hạn thì giữ, vì vẫn là cùng một người sẽ đăng nhập lại. Nhà cung cấp AI có chính sách lưu giữ riêng. Nội dung gửi ra được che bớt mã xác thực, API key, token, khóa riêng và chuỗi số dài; che tự động không bảo đảm bắt được mọi dữ liệu nhạy cảm.

Lưu ý riêng về `recent_activity`: đây là dữ liệu vốn chỉ nằm trong cơ sở dữ liệu, nay được tóm tắt và gửi tới nhà cung cấp AI mỗi khi người dùng hỏi trợ lý. Phần trích đoạn trong đó là nội dung do **người khác** gửi tới người dùng, nên vừa được che như nội dung chat, vừa được system prompt tuyên bố rõ là dữ liệu không đáng tin và không được thi hành. Người dùng xóa một mục trong lịch sử thì mục đó không còn được gửi nữa.

## Kiểm tra

```bash
cd backend
pytest tests/test_assistant.py tests/test_history_pagination.py -q
```

`python scripts/ai_smoke.py` từ môi trường đã cài backend dependencies sẽ gọi model thật bằng dữ liệu giả lập và lưu kết quả/thời gian vào `artifacts/ai-integration/live-model-smoke.json` (Git ignore).

`scripts/assistant_browser_qa.cjs` kiểm tra UI với API mock: gửi có chủ đích, ngữ cảnh nhiều lượt, chuyển câu hỏi sang giao dịch, hạn tùy chỉnh, giữ bản nháp khi lỗi, retry, chủ đề mới, mobile/khung thu nhỏ và đăng nhập. Script không sửa DB người dùng. Biến chạy giống `browser_qa.cjs`: `PLAYWRIGHT_MODULE`, `QA_WEB_URL`, `CHROME_EXECUTABLE`.
