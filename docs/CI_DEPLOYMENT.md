# Deploy từ nhánh `prod/v1`

Push lên `prod/v1` sẽ chạy duy nhất job deploy. GitHub Actions chỉ dùng SSH để gọi `make deploy-production` trên VPS. Target trong Makefile tại server fast-forward nhánh `prod/v1`, sau đó chạy `scripts/deploy-production.sh` với Compose project riêng `antam`; các volume dữ liệu được giữ lại qua những lần cập nhật.

## GitHub Actions secret

Trong repository, mở **Settings → Secrets and variables → Actions → New repository secret** và tạo:

- Tên: `DEPLOY_SSH_KEY`
- Giá trị: toàn bộ private key tại `~/.ssh/id_ed25519_momotechday_prod_actions_20261203`

Không đưa private key vào Git. Public key tương ứng đã được thêm vào VPS với quyền chỉ gọi đúng `make deploy-production`. SSH host key của VPS được pin trong workflow.

## VPS

Production config nằm trong `/home/bbsw/MoMoTechDay/.env.production`, quyền `0600`; các secret ứng dụng được sinh riêng trên VPS. Compose chỉ mở `127.0.0.1:18080`, không mở cổng web ra Internet. Để truy cập qua domain, cần cấu hình DNS và reverse proxy HTTPS riêng.
