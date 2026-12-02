# Deploy từ nhánh `prod/v1`

Push lên `prod/v1` sẽ chạy duy nhất job deploy. GitHub Actions đọc SSH key từ Repository Secret và SSH vào `bbsw@124.158.13.117:250` (server `aechungta`) để gọi `make deploy-production`. Target trong Makefile tại `/home/bbsw/MoMoTechDay` fast-forward nhánh `prod/v1`, sau đó build và chạy Compose project `antam` ngay trên server; các volume dữ liệu được giữ lại qua những lần cập nhật.

## GitHub Actions secret

Trong repository, mở **Settings → Secrets and variables → Actions → New repository secret** và tạo:

- Tên: `DEPLOY_SSH_KEY`
- Giá trị: toàn bộ private key tại `/home/bbsw/.ssh/id_ed25519_momotechday_prod_actions` **trên server `aechungta`**.

Key này được tạo ngay trên server. Trong terminal SSH vào server, lấy giá trị bằng:

```bash
cat /home/bbsw/.ssh/id_ed25519_momotechday_prod_actions
```

Dán toàn bộ nội dung vào Secret `DEPLOY_SSH_KEY` một lần. Khi chạy, GitHub Actions lấy key từ Secret; quá trình deploy không cần máy cá nhân của người phát triển. Lưu Secret xong, bấm **Re-run jobs** của lần chạy mới nhất hoặc push commit tiếp theo lên `prod/v1`.

Không đưa private key vào Git. Public key tương ứng đã được thêm vào VPS với quyền chỉ gọi đúng `make deploy-production`. SSH host key của VPS được pin trong workflow.

## VPS

Production config nằm trong `/home/bbsw/MoMoTechDay/.env.production`, quyền `0600`; các secret ứng dụng được sinh riêng trên VPS. Compose chỉ mở `127.0.0.1:18080`, không mở cổng web ra Internet. Để truy cập qua domain, cần cấu hình DNS và reverse proxy HTTPS riêng.
