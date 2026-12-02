# Deploy từ nhánh `prod/v1`

Push lên `prod/v1` sẽ chạy duy nhất job deploy với `appleboy/ssh-action@v1.0.3`. Action đọc thông tin kết nối từ Repository Secrets và chạy script trên server: vào `~/MoMoTechDay`, gọi `make deploy-production`, rồi in commit đã deploy. Target Makefile fast-forward nhánh `prod/v1`, sau đó build và chạy Compose project `antam` ngay trên server; các volume dữ liệu được giữ lại qua những lần cập nhật. Script dừng khi có lỗi và có thời gian chạy tối đa 30 phút.

## GitHub Actions secret

Trong repository, mở **Settings → Secrets and variables → Actions → New repository secret** và tạo:

| Secret | Giá trị |
| --- | --- |
| `SERVER_HOST` | IP hoặc hostname công khai của server |
| `SERVER_USER` | Tên user SSH |
| `SERVER_PORT` | Cổng SSH công khai; bỏ trống thì dùng 22 |
| `SSH_PRIVATE_KEY` | Toàn bộ private key tại `~/.ssh/id_ed25519_momotechday_prod_actions` trên server |

Key này được tạo ngay trên server. Trong terminal SSH vào server, lấy giá trị bằng:

```bash
cat ~/.ssh/id_ed25519_momotechday_prod_actions
```

Dán toàn bộ nội dung vào Secret `SSH_PRIVATE_KEY` một lần. Nếu đã cấu hình nhóm secret cũ `DEPLOY_*`, thêm các secret theo tên mới trong bảng trên. Khi chạy, GitHub Actions lấy key từ Secret; quá trình deploy không cần máy cá nhân của người phát triển. Lưu Secret xong, bấm **Re-run jobs** của lần chạy mới nhất hoặc push commit tiếp theo lên `prod/v1`.

Không đưa private key vào Git. Public key tương ứng đã được thêm vào VPS với tùy chọn `restrict`, cho phép chạy script SSH của action và tắt chuyển tiếp cổng/agent, PTY. Fingerprint của SSH host key được pin trực tiếp trong workflow, không chứa IP hoặc user. Khi đổi server hoặc host key, cần cập nhật fingerprint này.

## VPS

Production config nằm trong `~/MoMoTechDay/.env.production` trên server, quyền `0600`; các secret ứng dụng được sinh riêng trên VPS. Compose mở HTTP ở `0.0.0.0:8080` để reverse proxy hiện có truy cập. Proxy của domain `momo-techday.kindredlattice.com` trỏ tới cổng `8080` của VPS và kết thúc TLS ở phía proxy. `PUBLIC_BIND_ADDRESS` và `PUBLIC_PORT` có thể cấu hình trong env; DB/Redis/backend vẫn không publish cổng host. Nginx được tạo lại sau mỗi deploy để nạp config và địa chỉ container mới. Health check kiểm tra cả API lẫn trang trợ lý.
