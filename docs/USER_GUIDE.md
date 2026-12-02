# Xác minh chuyển khoản cùng người nhận

1. Đăng nhập, vào **Xác minh**. Nhập tên người nhận, số tiền, mục đích và thời hạn; bấm **Tạo phiên & lấy link mời**. Có sẵn một câu hỏi mở đầu có thể sửa/bỏ.
2. Gửi riêng link cho người nhận. Người nhận mở link, bấm **Vào phiên xác minh**; không cần cài app, có thể tham gia như khách.
3. Trong **Cần tôi trả lời**, trả lời từng câu. Trong **Tôi đã hỏi**, xem phản hồi và tự chọn **Khớp thông tin tôi biết** hoặc **Cần làm rõ**. Cả hai bên đều đặt được câu hỏi; mọi thay đổi hiện ngay trong phiên.
4. Dùng **Thông tin đúng với tôi** sau khi tự đối chiếu người nhận, số tiền và mục đích. Không ai xác nhận thay bên kia được. Ô “Việc tiếp theo” hướng dẫn người đang thao tác.
5. Người gửi chọn **Tôi sẽ chuyển khoản** hoặc **Tôi không chuyển khoản**, xem lại và xác nhận. AI là tùy chọn; các mục đã khớp không buộc người gửi phải chuyển. Nếu vẫn chọn chuyển khi còn mục chưa rõ, người gửi cần xác nhận đã biết các mục đó.
6. Phiên ghi nhận lựa chọn và chuyển sang chỉ đọc. Tiền được chuyển riêng tại ứng dụng ngân hàng/ví do người gửi sử dụng.

**Thử local:** http://localhost:8080/login — `demo@trustlens.demo` / `TrustLens#2026`. Dùng cửa sổ thường cho người gửi, cửa sổ ẩn danh cho người nhận. **Trao đổi thêm** là chat tự do; câu hỏi xác minh nên dùng thẻ để theo dõi câu trả lời. Sau reload, dữ liệu đã lưu vẫn còn.

Dấu khớp là đánh giá của người hỏi, không phải xác minh danh tính độc lập. Không gửi OTP, mật khẩu hoặc bí mật. Link khách chỉ cấp quyền vào phiên. Domain public đang chờ chủ dự án cấu hình.

---

# TrustLens AI — Hướng dẫn sử dụng

> Dành cho người dùng cuối. Không cần tài khoản, không cần cài đặt gì — chỉ cần trình duyệt.

Mở **http://localhost:8080** (hoặc địa chỉ nhóm đã triển khai) và bấm **Quét ngay**.

---

## 1. Kiểm tra một tin nhắn đáng ngờ

1. Vào **AI Scanner** → chọn thẻ **Tin nhắn / Email**.
2. Dán toàn bộ nội dung tin nhắn vào ô văn bản. Dán nguyên văn, kể cả đường link.
3. Bấm **Phân tích ngay**.

Chưa có tin nhắn nào để thử? Bấm một trong các nút **Mẫu thử** ngay dưới ô nhập.

### Đọc kết quả

| Phần | Ý nghĩa |
|---|---|
| **Vòng tròn điểm số** | 0–100. 0–24 thấp · 25–49 trung bình · 50–74 cao · 75–100 nghiêm trọng |
| **Kết luận của hệ thống** | Một câu tóm tắt nên hiểu thế nào về kết quả |
| **Giải thích của AI** | Từng dấu hiệu, kèm **đúng đoạn chữ** trong tin nhắn đã kích hoạt nó |
| **Cách tính điểm rủi ro** | Mỗi bằng chứng cộng bao nhiêu điểm, từ nguồn nào, vì sao |
| **Nguồn dữ liệu đã kiểm tra** | Nguồn nào đã chạy, nguồn nào chưa (và vì sao chưa) |
| **Cách tự xác minh** | Việc bạn nên làm để tự kiểm chứng |
| **Khuyến nghị hành động** | Việc nên làm ngay |

---

## 2. Kiểm tra một đường dẫn

Chọn thẻ **URL / Website**, dán đường dẫn, bấm **Phân tích ngay**.

**Bạn không cần mở link đó.** TrustLens kiểm tra trên máy chủ trong môi trường cách ly:
không chạy JavaScript, không tải tệp, chặn mọi địa chỉ nội bộ. Link không bao giờ được mở
trên máy của bạn.

Kết quả cho biết: tên miền có giả mạo thương hiệu không, có trong danh sách phishing/mã độc đã
biết không, có chuyển hướng sang tên miền khác không, và trang có ô nhập mật khẩu không.

---

## 3. Tra cứu số điện thoại

Chọn thẻ **Số điện thoại**, nhập số (dạng `0901234567` hoặc `+84901234567`).

Kết quả dựa trên **báo cáo của cộng đồng TrustLens**: số báo cáo, bao nhiêu báo cáo đã được
quản trị viên xác minh, và bao nhiêu người khác nhau đã báo cáo.

> ⚠️ **Hai điều cần nhớ.**
> **Thứ nhất**, số hiển thị khi có cuộc gọi đến **có thể bị giả mạo**. Kẻ lừa đảo có thể làm
> màn hình bạn hiện số của ngân hàng hoặc cơ quan công an thật.
> **Thứ hai**, một số bị báo cáo **không** có nghĩa chủ thuê bao là kẻ lừa đảo — họ cũng có thể
> chính là nạn nhân bị mạo danh.

---

## 4. Phân tích ảnh chụp màn hình

Chọn thẻ **Ảnh chụp màn hình**, tải lên ảnh (PNG/JPEG/WebP, tối đa 5MB).

TrustLens đọc chữ trong ảnh bằng OCR tiếng Việt rồi chạy đúng quy trình như quét tin nhắn.
Nếu ảnh mờ và không đọc được chữ, hệ thống sẽ nói rõ và đề nghị bạn dán nội dung thủ công —
**không đoán**.

TrustLens chỉ phân tích **nội dung chữ** trong ảnh. Hệ thống **không** kết luận một ảnh là giả
dựa trên bố cục hay chất lượng ảnh.

---

## 5. Hiểu đúng kết quả

### "Không đủ bằng chứng" không có nghĩa là an toàn

Khi TrustLens không tìm thấy dấu hiệu nào và không nguồn dữ liệu nào ghi nhận đối tượng, bạn sẽ
thấy **Không đủ bằng chứng** thay vì "an toàn". Lý do: kẻ lừa đảo liên tục tạo tên miền mới và
viết lại kịch bản. Chưa ai báo cáo chỉ nghĩa là **chưa ai báo cáo**.

Vẫn luôn xác minh qua kênh chính thức trước khi chuyển tiền hoặc cung cấp thông tin.

### Điểm rủi ro không phải xác suất

Điểm 80 **không** có nghĩa "80% khả năng là lừa đảo". Đây là chỉ số xếp hạng nội bộ dựa trên
lượng và chất của bằng chứng thu thập được, chưa được hiệu chuẩn thống kê. Hãy đọc phần
**Cách tính điểm rủi ro** để thấy điểm đến từ đâu, thay vì chỉ nhìn con số.

### Nguồn chưa cấu hình

Nếu bạn thấy "Chưa cấu hình API key" bên cạnh một nguồn, nghĩa là bước kiểm tra đó **đã không
chạy** — chứ không phải nó chạy và không phát hiện gì. TrustLens nói rõ điều này thay vì giấu đi.

---

## 6. Gửi báo cáo cho cộng đồng

Vào **Cộng đồng** → chọn loại đối tượng → nhập thông tin → mô tả ngắn gọn sự việc → **Gửi báo cáo**.

Báo cáo của bạn được quản trị viên kiểm duyệt trước khi hiển thị công khai. **Danh tính người
báo cáo không bao giờ được công bố**, và số điện thoại luôn hiển thị dạng che (`+8490***0111`).

> 🔒 **Đừng bao giờ gửi** mật khẩu, mã OTP, số thẻ ngân hàng hay ảnh giấy tờ — kể cả cho TrustLens.
> Chúng tôi không cần và không lưu những thông tin đó.

---

## 7. Nếu bạn nghi mình đang bị lừa

1. **Dừng lại.** Không chuyển thêm tiền, không cung cấp thêm thông tin.
2. **Không bấm bất kỳ link nào** trong tin nhắn đó.
3. **Gọi lại qua số tổng đài chính thức** in trên thẻ ngân hàng hoặc trên website chính thức —
   không gọi lại số vừa gọi đến bạn.
4. **Nếu đã chuyển tiền:** liên hệ ngân hàng ngay lập tức để yêu cầu phong tỏa giao dịch,
   rồi trình báo cơ quan công an gần nhất.
5. **Nếu đã cung cấp mã OTP hoặc mật khẩu:** đổi mật khẩu ngay và báo ngân hàng khóa tài khoản.
6. **Báo cáo** số điện thoại/tin nhắn tới tổng đài **156** hoặc **5656**, và tại
   **canhbao.khonggianmang.vn**.

---

## 8. Câu hỏi thường gặp

**TrustLens có lưu tin nhắn tôi gửi lên không?**
Có, để hiển thị lịch sử quét và phát hiện các chiến dịch lừa đảo đang diễn ra. Phần hiển thị
công khai chỉ là đoạn xem trước 280 ký tự. Số điện thoại trong nội dung được lưu dưới dạng mã
hóa một chiều (HMAC), không lưu số thật.

**Tôi có cần đăng nhập không?**
Không. Quét và gửi báo cáo đều không cần tài khoản. Đăng nhập chỉ để xem lịch sử gắn với tài
khoản và vào trang quản trị.

**Kết quả có chính xác tuyệt đối không?**
Không, và chúng tôi nói thẳng điều đó. TrustLens hỗ trợ cảnh báo chứ không thay thế việc bạn
xác minh qua kênh chính thức. Phần **Mức độ bất định** trong mỗi kết quả cho biết hệ thống
chắc chắn tới đâu và nguồn nào chưa được kiểm tra.

**Tại sao một tin nhắn ngân hàng thật vẫn được vài điểm?**
Vì nó có nhắc tên ngân hàng — đây là *ngữ cảnh*, được tính rất nhẹ (10 điểm, mức "thấp").
Điểm chỉ tăng mạnh khi xuất hiện các dấu hiệu thật sự: đòi OTP, giục đăng nhập, đe dọa khóa
tài khoản, hoặc link tới tên miền giả mạo.
