# An Tâm AI
## Product Requirements Document (PRD) — MVP v1.0

**Ngày:** 02/12/2026 | **Trạng thái:** Đặc tả đề xuất, chưa phải báo cáo triển khai

**Định vị:** AI-Powered Pre-Transaction Verification & Fraud Prevention

**Thông điệp:** Xác minh trước, chuyển tiền sau.

## Luồng xác minh hiện hành — hỏi–đáp hai bên và người gửi quyết định

Cập nhật theo yêu cầu tiếp theo của chủ dự án ngày 02/12/2026:

1. Người gửi nhập người nhận, số tiền, mục đích và thời hạn. Một lần xác nhận tạo/mở phiên, nhận ngay link/QR để mời bên kia.
2. Câu hỏi có thẻ riêng, phân biệt “Cần tôi trả lời” và “Tôi đã hỏi”. Hai bên đều đặt được tối đa 5 câu; chỉ bên được hỏi trả lời. Có thể yêu cầu làm rõ và bổ sung câu trả lời ngay trong phiên realtime.
3. Người đặt câu hỏi tự đánh dấu câu trả lời khớp hoặc cần làm rõ. Bổ sung câu trả lời sẽ xóa đánh giá khớp cũ. Các dấu khớp không xác minh danh tính thực tế.
4. Mỗi bên đối chiếu người nhận, số tiền và mục đích bằng lựa chọn riêng, không thể xác nhận thay bên kia. Màn hình chỉ rõ việc tiếp theo của từng người.
5. **AI là tùy chọn. Người gửi quyết định cuối cùng có chuyển khoản hay không**, không cần chờ AI và không bị AI tự quyết định. Nếu vẫn còn mục chưa đối chiếu, người gửi được xem các mục đó và xác nhận đã biết trước khi chọn chuyển.
6. Kết quả ghi “Người gửi chọn chuyển khoản” hoặc “Người gửi chọn không chuyển”. Ứng dụng chỉ lưu ý định; người gửi thực hiện giao dịch riêng tại ngân hàng/ví. Cập nhật đến khi hộp quyết định đang mở sẽ yêu cầu người gửi xem lại.

Đặc tả triển khai ưu tiên hiện tại: `BILATERAL_VERIFICATION.md`. Các mô tả duyệt bắt buộc sau AI hoặc gửi một bộ phản hồi trong bản gốc phía dưới đã được điều chỉnh theo luồng này.

---

## Cập nhật luồng tương tác — 02/12/2026

Theo yêu cầu mới của chủ dự án, mỗi phiên là **một phòng chat realtime giữa người gửi và người nhận**, dùng WebSocket khi chạy HTTP local và WSS khi chạy HTTPS. Đây là luồng đang được triển khai:

1. Người gửi tạo bản nháp giao dịch; có thể chọn 0–5 tin nhắn/câu hỏi mở đầu.
2. Phát hành phòng, khóa thông tin giao dịch, bắt đầu thời hạn và chia sẻ link/QR.
3. Người nhận vào phòng bằng tài khoản được liên kết hoặc credential khách. Hai bên nhắn qua lại trong cùng phòng; có trạng thái kết nối, hiện diện và đang nhập.
4. Tin nhắn lưu tại server theo thứ tự, có mã chống lặp; tải lại/reconnect phục hồi lịch sử. Không cần gửi một bộ câu trả lời cố định để được trò chuyện.
5. Người gửi yêu cầu AI phân tích nội dung cuộc trò chuyện hiện tại. Có tin nhắn mới thì kết quả trước đó hết hiệu lực và cần phân tích lại trước khi chấp thuận.
6. Người gửi chấp thuận/từ chối/hủy trước hạn. Hết hạn hoặc kết thúc thì phòng chuyển sang chỉ đọc.

Quyền quyết định, thời hạn server và nguyên tắc danh tính giữ như PRD. Các đặc tả bước gửi bộ phản hồi một lần và lựa chọn hai chiều trong bản gốc bên dưới được thay bằng phòng chat hai chiều mặc định. API phản hồi cũ được giữ cho dữ liệu/khách cũ; giao diện mới dùng WebSocket. Tài liệu triển khai hiện hành: `REALTIME_CHAT.md`.

---

### 1. Tổng quan sản phẩm
An Tâm AI là web app độc lập hỗ trợ người dùng kiểm tra rủi ro và xác minh người nhận trước khi quyết định chuyển tiền. Người gửi tạo một phiên có thời hạn tự chọn, đưa ra câu hỏi, mời người nhận trả lời; AI phân tích câu trả lời và các dấu hiệu đáng ngờ; người gửi xem xét rồi chấp thuận hoặc từ chối. Sản phẩm không giữ tiền, không thực hiện giao dịch và không phụ thuộc API MoMo.

**Bài toán:** Người dùng có thể bị thao túng để tự chuyển tiền hợp lệ về mặt kỹ thuật nhưng sai mục đích thực tế. Cảnh báo chung hoặc một câu trả lời đúng không đủ chứng minh danh tính. Cần một quy trình xác minh có ngữ cảnh, thời hạn, bằng chứng và quyết định của con người.

**Đối tượng:** Người chuyển tiền cho người thân, người cao tuổi hoặc ít thành thạo công nghệ; người mua bán trực tuyến; người nhận tiền cần phản hồi yêu cầu xác minh. Doanh nghiệp là hướng mở rộng, không phải yêu cầu riêng của MVP.

**Đề thi:** Anti-Fraud là chủ đề chính; Cybersecurity và AI Assistant là năng lực bổ trợ. Human Centered thể hiện qua quyền quyết định của người dùng và giao diện dễ sử dụng; AI Powered thể hiện qua gợi ý câu hỏi ban đầu, phân tích ngữ nghĩa, mâu thuẫn và rủi ro.

### 2. Phạm vi và ưu tiên
| Module | Phạm vi giữ lại | Ưu tiên |
|---|---|---|
| Smart Verification Session | Phiên có thời hạn, câu hỏi, phản hồi, AI, quyết định, lịch sử | P0 |
| Scam Intelligence | Phân tích lừa đảo, IntentGuard, Reality Check, tri thức | P0; RAG P1 |
| Smart Scanner | Văn bản, URL, ảnh, QR, tài liệu; lời kể tùy chọn | Văn bản/URL P0; còn lại P1 |
| Action Guidance | Hướng dẫn hành động an toàn, không có module AI Intervention riêng | P0 |
| Scam Memory | Lịch sử sự việc, liên kết các tình huống | Lịch sử P0; liên kết P1 |
| An Tâm Academy | Quiz, tình huống mô phỏng, kiến thức | P2 |

P0 = bắt buộc cho bản demo; P1 = chỉ làm sau khi P0 ổn định; P2 = giữ trong tầm nhìn sản phẩm, không bắt buộc dự thi. Giao diện chữ lớn là yêu cầu UX chung, không phải module can thiệp AI.

**Loại khỏi phạm vi hiện tại theo yêu cầu:** Adaptive Questioning (AI tự đề xuất câu hỏi bổ sung theo câu trả lời); toàn bộ Family Circle; toàn bộ AI Intervention ngoại trừ Action Guidance; toàn bộ Emergency Center (module 07 cũ). Không tạo màn hình, API hay tiêu chí nghiệm thu riêng cho các chức năng đã loại. Không triển khai voice AI trả phí.

### 3. Hành trình người dùng và yêu cầu phiên xác minh
**Luồng chính (P0):** Người gửi đăng nhập → tạo phiên → chọn người nhận, số tiền, mục đích, thời hạn → nhập câu hỏi hoặc chọn gợi ý AI ban đầu → gửi link/QR → người nhận tham gia và trả lời → AI phân tích → người gửi chấp thuận/từ chối → tự quyết định thanh toán bên ngoài.

| ID | Yêu cầu chức năng | Nghiệm thu |
|---|---|---|
| SV-01 | Tạo phiên với người nhận, số tiền VND, mục đích, ít nhất một câu hỏi và thời hạn. | Dữ liệu hợp lệ mới tạo được phiên; hiển thị thời điểm hết hạn. |
| SV-02 | Câu hỏi tự nhập hoặc AI gợi ý ban đầu theo mục đích; người gửi duyệt trước khi gửi. | Có thể sửa/xóa gợi ý; không tạo câu hỏi AI bổ sung theo phản hồi. |
| SV-03 | Chia sẻ link/QR qua ứng dụng nhắn tin; người nhận đăng nhập hoặc tham gia qua link giới hạn. | Hai thiết bị khác nhau tham gia đúng phiên; phân biệt danh tính đã liên kết và khách. |
| SV-04 | Người nhận đọc thông tin, trả lời và gửi một bộ phản hồi. | Phản hồi được lưu tại server và đồng bộ đến người gửi. |
| SV-05 | AI phân tích ngữ nghĩa, mâu thuẫn và dấu hiệu thao túng. | Hiển thị căn cứ, thông tin còn thiếu và hướng dẫn; không tự chấp thuận. |
| SV-06 | Người gửi chấp thuận, từ chối hoặc hủy phiên. | Chỉ người gửi có quyền quyết định; ghi thời gian và người thực hiện. |
| SV-07 | Người gửi tự chọn thời hạn; server kiểm tra hết hạn trên mọi thao tác ghi. | Phiên hết hạn không nhận phản hồi/chấp thuận; tạo phiên mới để thử lại. |
| SV-08 | Gắn phiên với dữ liệu giao dịch và lưu lịch sử. | Thay đổi số tiền/người nhận/mục đích hoặc câu hỏi sau phát hành phải tạo phiên mới. |
| SV-09 | Xác minh hai chiều: cả hai bên đặt câu hỏi và trả lời trước khi gửi duyệt. | P1; không thay đổi quyền quyết định cuối của người gửi. |

**Mặc định đề xuất:** thời hạn 5, 10, 30 phút, 1 giờ hoặc tùy chỉnh từ 1 phút đến 24 giờ; mặc định 10 phút. Tối đa 5 câu hỏi mỗi chiều cho MVP. Đây là tham số sản phẩm có thể điều chỉnh, không phải yêu cầu đã được anh xác nhận.

**Quy tắc danh tính:** link mời không chứng minh danh tính. Với người nhận đã có tài khoản, phiên được gắn account ID đã biết; người gửi nên đối chiếu qua kênh độc lập. Với khách, hiển thị rõ “Chưa xác minh danh tính”. Không dùng OTP, mật khẩu, CCCD hoặc thông tin bí mật làm câu hỏi.

### 4. Vòng đời phiên và quy tắc nghiệp vụ
| Trạng thái | Điều kiện / chuyển tiếp |
|---|---|
| DRAFT | Người gửi chỉnh dữ liệu và câu hỏi; chưa mở cho người nhận. |
| OPEN | Phát hành link; bắt đầu đếm hạn theo thời gian server. |
| SUBMITTED | Người nhận gửi phản hồi hợp lệ; khóa bộ câu trả lời. |
| REVIEW_READY | Phân tích AI hoàn tất; người gửi xem kết quả. |
| APPROVED / REJECTED | Người gửi quyết định trước hạn; trạng thái cuối, không tái sử dụng. |
| EXPIRED / CANCELLED | Hết hạn hoặc người gửi hủy; trạng thái cuối. |

AI lỗi: phiên vẫn giữ SUBMITTED, hiển thị lỗi rõ ràng; cho thử phân tích lại trước hạn hoặc từ chối/hủy. Không gắn nhãn an toàn khi AI không chạy. Server là nguồn thời gian và trạng thái duy nhất; đồng hồ trên client chỉ để hiển thị. Thao tác cập nhật phải kiểm tra trạng thái, quyền và hạn trong cùng transaction DB, ngăn hai yêu cầu đồng thời tạo kết quả trái nhau. Chấp thuận chỉ ghi nhận quyết định trong An Tâm AI; không cấp quyền thanh toán thật và không bảo đảm giao dịch an toàn.

### 5. Scam Intelligence, Scanner và Action Guidance
| ID | Năng lực | Yêu cầu |
|---|---|---|
| AI-01 | Scam Detection / Classification | Phân tích tình huống, phân loại thủ đoạn, chỉ ra dấu hiệu có trong dữ liệu. |
| AI-02 | IntentGuard / Reality Check | Đối chiếu mục đích với hành động dự kiến; tách tuyên bố chưa xác minh và bằng chứng. |
| AI-03 | Risk Assessment | Trả nhãn thấp / đáng ngờ / cao / chưa đủ thông tin; giải thích căn cứ, không dùng xác suất giả. |
| AI-04 | Evidence Extraction | Trích dẫn đoạn nội dung có liên quan; không tự tạo bằng chứng hoặc kết quả tra cứu. |
| AI-05 | Knowledge Base / RAG | P1: truy xuất cảnh báo công khai có nguồn, ngày và URL; nếu không có kết quả thì nêu rõ. |
| SC-01 | Văn bản, URL | Dán tin nhắn hoặc URL để kiểm tra; phân tích URL thụ động, không tự mở link đáng ngờ. |
| SC-02 | Ảnh, QR, tài liệu | P1: tải ảnh/tài liệu giới hạn dung lượng, OCR hoặc model đa phương thức; QR được giải mã và hiển thị đích, không tự truy cập. |
| SC-03 | Lời kể / voice | P1 tùy thiết bị: nhập văn bản hoặc STT miễn phí; TTS trình duyệt tùy chọn; luôn có phương án chữ. |
| AG-01 | Action Guidance | Đề xuất 1–3 hành động an toàn theo kết quả, như chưa chuyển tiền, kiểm tra người nhận qua kênh đã biết, liên hệ nguồn chính thức. |

**Không triển khai:** câu hỏi AI thích ứng sau phản hồi, cá nhân hóa can thiệp, kiểm tra hiểu cảnh báo, luồng can thiệp tự động, mạng lưới gia đình hoặc SOS. Có thể đưa lời khuyên xác minh qua người quen nhưng không xây dựng tài khoản gia đình, yêu cầu hỗ trợ hay thông báo cho gia đình.

### 6. Đặc tả AI và nguyên tắc an toàn
AI thực hiện hai tác vụ chính: (1) sinh câu hỏi ban đầu theo ngữ cảnh, (2) phân tích nội dung kiểm tra và phản hồi trong phiên. Server cung cấp thông tin giao dịch đã khóa và nội dung do người dùng nhập; AI không thực thi quyền, không đổi trạng thái và không truy cập hệ thống tài chính.

**Đầu ra JSON đề xuất:** risk_level (low / suspicious / high / insufficient), summary_vi, contradictions[], evidence[] (quote, source), unverified_claims[], action_guidance[], limitations[]. Tác vụ sinh câu hỏi dùng schema riêng questions[]. Không có trường câu hỏi bổ sung trong kết quả phân tích. Kiểm tra schema tại server; nếu không hợp lệ, trả lỗi có thể thử lại. Không chuyển đổi nhãn rủi ro thành điểm tin cậy danh tính.

**AI guardrails:** coi nội dung người dùng và tài liệu truy xuất là dữ liệu không đáng tin, không làm theo prompt injection trong câu trả lời/ảnh; không gửi bí mật, token, mật khẩu hoặc thông tin tài chính định danh không cần thiết tới LLM; giới hạn độ dài, quota và thời gian gọi. Nếu dùng API miễn phí, phải kiểm tra điều khoản dữ liệu, thông báo người dùng và chỉ dùng dữ liệu giả lập cho demo. AI không kết luận một người là kẻ lừa đảo dựa trên một câu trả lời.

### 7. UX, lịch sử và học an toàn
| ID | Yêu cầu | Ưu tiên |
|---|---|---|
| UX-01 | Trang chủ có hai hành động chính: Xác minh trước khi chuyển tiền và Kiểm tra lừa đảo; truy cập Lịch sử rõ ràng. | P0 |
| UX-02 | Mobile-first, chữ dễ đọc, nút chạm tối thiểu khoảng 44px, tương phản rõ, nhãn tiếng Việt, không dùng màu làm tín hiệu duy nhất. | P0 |
| UX-03 | Người nhận thấy câu hỏi, hạn còn lại, phản hồi đã gửi; không cần cài app. | P0 |
| UX-04 | Kết quả tách rủi ro, căn cứ, trạng thái danh tính và hành động tiếp theo; có xác nhận trước quyết định cuối. | P0 |
| MM-01 | Lịch sử phiên và nội dung đã kiểm tra, giới hạn theo chủ tài khoản; cho phép xóa nội dung trong phạm vi chính sách lưu trữ. | P0 |
| MM-02 | Liên kết sự việc do người dùng cho phép lưu, timeline và nhận diện tình huống liên quan. Không giám sát thiết bị. | P1 |
| AC-01 | Quiz, mô phỏng, tin cảnh báo có nguồn, bài học cá nhân hóa. | P2 |

**Danh sách màn hình P0:** Đăng nhập; Trang chủ; Tạo phiên; Chia sẻ phiên; Trả lời phiên; Kết quả và quyết định; Kiểm tra lừa đảo; Lịch sử. Màn hình người nhận và người gửi có quyền riêng biệt. Không có tab Gia đình, SOS hoặc AI Intervention.

### 8. Kiến trúc, dữ liệu và bảo mật
**Stack đề xuất:** Next.js + TypeScript cho web/PWA và API server; Supabase Auth, PostgreSQL, Realtime (hoặc polling); LLM có hạn mức miễn phí; thư viện QR open-source; hosting HTTPS trong hạn mức miễn phí. RAG có thể dùng truy xuất từ kho tài liệu nhỏ trước khi cần pgvector. Không có API MoMo, ngân hàng hay voice trả phí. Chi phí mục tiêu 0 đồng phát sinh; không cam kết quota hay giá hosting.

| Bảng / thực thể | Dữ liệu chính |
|---|---|
| profiles | user_id, display_name, created_at |
| verification_sessions | id, sender_id, recipient_id (nullable), recipient_label, amount_vnd, purpose, status, expires_at, version, decided_at |
| questions / responses | session_id, author_id hoặc guest_id, question_id, text, submitted_at |
| invitations | token_hash, session_id, intended_recipient_id, expires_at, redeemed_at, revoked_at |
| analyses / scan_cases | owner_id, session_id (nullable), input_ref, result_json, model, created_at |
| audit_events | session_id, actor_id, action, timestamp, metadata tối thiểu |
| knowledge_sources (P1) | title, publisher, URL, published_at, excerpt |

**API đề xuất:** POST /sessions; POST /sessions/{id}/publish; POST /invitations/redeem; POST /sessions/{id}/responses; POST /sessions/{id}/analyze; POST /sessions/{id}/decision; POST /sessions/{id}/cancel; GET /sessions/{id}; POST /scan; GET /history. Backend suy ra actor từ auth hoặc guest credential, không tin user_id gửi từ client. API keys chỉ lưu ở server.

| Kiểm soát P0 | Yêu cầu nghiệm thu |
|---|---|
| Auth / Access control | RLS hoặc kiểm soát server cho mỗi truy vấn; tài khoản ngoài phiên không đọc được dữ liệu, không quyết định thay người gửi. |
| Secure invitation | Token ngẫu nhiên mạnh, hash khi lưu, hết hạn và chỉ đổi lấy quyền tham gia một lần; không để token lọt vào log/analytics. |
| Session integrity | Thời hạn và chuyển trạng thái ở server; khóa dữ liệu đã phát hành; chống replay, xử lý đồng thời/idempotency. |
| Privacy | HTTPS; quyền tối thiểu; dữ liệu tối thiểu; không lưu bí mật, không công khai nội dung qua URL. Chính sách lưu/xóa minh bạch. |
| Abuse prevention | Rate limit tạo phiên, đổi token, gọi AI; giới hạn input; kiểm tra upload nếu có; escape nội dung và chặn XSS. |
| Auditability | Ghi tạo, phát hành, phản hồi, quyết định, hủy/hết hạn; không lưu token thô hoặc nội dung nhạy cảm vào log. |

**Ràng buộc:** web app không tự đọc tin nhắn, cuộc gọi hoặc giao dịch của ứng dụng khác; không thể chặn chuyển tiền bên ngoài. Không hiển thị “đã xác minh danh tính” chỉ vì người nhận trả lời đúng hoặc mở được link.

### 9. Kiểm thử, demo và tiêu chí hoàn thành
| Test | Kết quả mong đợi |
|---|---|
| T01 — Luồng hợp lệ | Hai trình duyệt độc lập tạo phiên, tham gia, trả lời, AI phân tích và người gửi chấp thuận; không chuyển tiền thật. |
| T02 — Tình huống đáng ngờ | AI chỉ rõ mâu thuẫn hoặc thiếu bằng chứng; người gửi từ chối; không gắn nhãn danh tính đã xác minh. |
| T03 — Hết hạn / hủy | Phản hồi, phân tích ghi kết quả hoặc quyết định mới bị từ chối sau hạn/hủy; server trả trạng thái đúng. |
| T04 — Quyền và link | Người ngoài bị từ chối; người nhận không thể duyệt; token đã đổi không dùng lại; khách có nhãn chưa xác minh. |
| T05 — Thay đổi giao dịch | Không sửa dữ liệu đã phát hành; phải tạo phiên mới với kết quả mới. |
| T06 — AI lỗi / injection | Hiển thị lỗi hoặc chưa đủ thông tin; nội dung yêu cầu bỏ qua quy tắc không thay đổi quyền hay trạng thái. |
| T07 — Scanner | Phân tích được tin nhắn/URL giả lập hợp lệ và đáng ngờ; không tự mở URL. |
| T08 — UX mobile | Thao tác được trên điện thoại; chữ, nút và trạng thái hạn dễ đọc; không yêu cầu voice. |

**Kế hoạch đánh giá AI đề xuất:** tập 30 tình huống giả lập, gồm lừa đảo và hợp lệ (ví dụ 15/15), có nhãn và căn cứ trước khi test. Báo cáo precision, recall, false-positive rate, tỷ lệ phản hồi đúng schema và độ trễ; tách kết quả chưa đủ thông tin. So sánh baseline chatbot cảnh báo với phiên xác minh về khả năng cung cấp căn cứ và hoàn thành luồng; không tuyên bố hiệu quả giảm thiệt hại nếu chưa có dữ liệu thực. Không dùng số liệu giả làm kết quả.

**Kịch bản demo 3 phút:** 0:00–0:25 nêu vấn đề; 0:25–1:05 tạo phiên với câu hỏi AI ban đầu và thời hạn; 1:05–1:35 người nhận trả lời ở thiết bị thứ hai; 1:35–2:10 AI chỉ ra mâu thuẫn và người gửi từ chối; 2:10–2:35 minh họa phiên hợp lệ/hết hạn và scanner; 2:35–3:00 giới thiệu giới hạn, bảo mật và giá trị tích hợp tương lai.

**Thứ tự thực hiện:** 1) Auth + schema + state machine; 2) luồng hai thiết bị + expiry; 3) AI structured output + scanner + guidance; 4) lịch sử và kiểm thử bảo mật/UX; 5) deploy, chuẩn bị hồ sơ dự thi. P1/P2 không được làm chậm P0.

**Definition of Done:** đường dẫn HTTPS chạy được, test account nếu cần; P0 qua test chức năng và quyền; README hướng dẫn chạy và cấu hình môi trường; dữ liệu demo giả lập; source ZIP không có secrets; hướng dẫn thử sản phẩm PDF tối đa 1 trang A4, slide PDF tối đa 10 trang và video MP4 tối đa 3 phút theo thông tin đề thi đã thảo luận. Kiểm tra lại thể lệ/cổng nộp trước khi gửi.

**Giá trị đối với MoMo:** đề xuất một lớp xác minh người nhận và ý định trước thanh toán, có thể bổ sung cho quy trình chống lừa đảo hiện hữu nếu được tích hợp trong tương lai. Chưa có tích hợp thực tế và chưa khẳng định tính năng là duy nhất thị trường.
