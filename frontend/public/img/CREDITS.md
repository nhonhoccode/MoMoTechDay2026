# Ảnh trong An Tâm AI

> **Hiện không ảnh nào dưới đây được dùng trên giao diện.** Ba tấm stock đã được
> thay bằng mockup sản phẩm dựng bằng code (`components/HeroMockup.tsx`) — vừa
> cho người xem thấy ngay sản phẩm làm gì, vừa tự đổi theo light/dark, vừa không
> ràng buộc giấy phép. Tệp vẫn giữ lại phòng khi cần dùng lại; bộ lọc duotone
> (`components/DuotoneDefs.tsx` + class `.photo`) cũng còn nguyên.

Tất cả ảnh lấy từ Unsplash theo [Unsplash License](https://unsplash.com/license)
(miễn phí dùng cho cả mục đích thương mại, không bắt buộc ghi nguồn - nhóm vẫn ghi).

| Tệp | Nội dung | Nguồn |
|---|---|---|
| `hero-security.jpg` | Điện thoại khóa bảo mật trên nền vàng | https://unsplash.com/photos/f086ca5f5ddd |
| `people-yellow.jpg` | Người dùng laptop, áo len vàng | https://unsplash.com/photos/0648a3ef77b2 |
| `desk-warm.jpg` | Bàn làm việc tối giản tông ấm | https://unsplash.com/photos/4ec70e388b28 |

Ảnh được tải sẵn vào `public/img/` nên sản phẩm **không phụ thuộc mạng ngoài** khi chạy demo.
Muốn thay ảnh khác: ghi đè tệp cùng tên, không cần sửa code.

## Biểu tượng quả chuối

Logo, favicon (`app/favicon.ico`, `app/icon.svg`, `app/apple-icon.png`) và mọi hình chuối trang trí
trên web đều do nhóm **tự vẽ** bằng SVG — không lấy từ bộ icon nào, nên không ràng buộc giấy phép.
Hình gốc dùng chung một đường cong, định nghĩa trong `components/Banana.tsx`.
