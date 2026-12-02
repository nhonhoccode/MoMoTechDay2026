export default function Privacy() {
  return (
    <article className="mx-auto max-w-2xl space-y-6">
      <h1 className="display text-3xl">Dữ liệu và quyền riêng tư</h1>
      <p>
        Phiên lưu người gửi, người nhận đã liên kết hoặc khách, số tiền, mục
        đích, câu hỏi, phản hồi, kết quả phân tích và thời điểm thao tác. Chỉ
        người trong phiên có quyền đọc.
      </p>
      <h2>Thông tin cần giữ riêng</h2>
      <p>
        Không nhập OTP, mật khẩu, mã PIN, giấy tờ hoặc thông tin tài khoản không
        cần thiết. Không dùng dữ liệu thật cho demo. Mã mời được lưu dạng hash;
        link khách cấp quyền cho người đang giữ link và không chứng minh danh
        tính.
      </p>
      <h2>Phân tích AI</h2>
      <p>
        Mặc định dùng bộ quy tắc offline, không gửi phản hồi tới LLM. Khi đơn vị
        vận hành bật nhà cung cấp ngoài, phần nội dung tối thiểu đã che một phần
        và số tiền có thể được gửi để phân tích. Việc che tự động có thể chưa
        nhận diện hết thông tin nhạy cảm. Nhà vận hành phải công bố nhà cung cấp
        và điều khoản xử lý dữ liệu trước khi dùng dữ liệu thực.
      </p>
      <h2>Lưu và xóa</h2>
      <p>
        Nội dung được lưu đến khi người gửi xóa trong Lịch sử. Phiên đang mở
        phải hủy trước khi xóa. Xóa sẽ làm trống nội dung, phản hồi, kết quả và
        thu hồi lời mời tại nguồn. Nhật ký tối thiểu về thao tác và thời gian
        được giữ để truy vết. Bản sao lưu nằm trong chính sách vận hành; cấu
        hình mẫu giữ 7 ngày, nhà vận hành cần thực thi luân chuyển tương ứng.
      </p>
      <h2>Phạm vi công cụ</h2>
      <p>
        An Tâm AI không giữ tiền và không thực hiện thanh toán. Trạng thái chấp
        thuận ghi nhận quyết định của người gửi. Tài khoản đăng nhập và phản hồi
        đúng chưa xác minh danh tính ngoài đời. Để liên kết tình huống trong
        lịch sử riêng cần bật lựa chọn khi tạo phiên.
      </p>
    </article>
  );
}
