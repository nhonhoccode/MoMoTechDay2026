# Deploy từ nhánh `prod/v1`

Push lên `prod/v1` sẽ chạy duy nhất job deploy. GitHub Actions đọc thông tin kết nối từ Repository Secrets và SSH vào server để gọi `make deploy-production`. Target trong Makefile tại `~/MoMoTechDay` fast-forward nhánh `prod/v1`, sau đó build và chạy Compose project `antam` ngay trên server; các volume dữ liệu được giữ lại qua những lần cập nhật.

## GitHub Actions secret

Trong repository, mở **Settings → Secrets and variables → Actions → New repository secret** và tạo:

| Secret | Giá trị |
| --- | --- |
| `DEPLOY_HOST` | IP hoặc hostname công khai của server |
| `DEPLOY_USER` | Tên user SSH |
| `DEPLOY_PORT` | Cổng SSH công khai |
| `DEPLOY_SSH_KEY` | Toàn bộ private key tại `~/.ssh/id_ed25519_momotechday_prod_actions` trên server |
| `DEPLOY_HOST_KEY` | Toàn bộ dòng public host key từ `/etc/ssh/ssh_host_ed25519_key.pub` trên server |

Key này được tạo ngay trên server. Trong terminal SSH vào server, lấy giá trị bằng:

```bash
cat ~/.ssh/id_ed25519_momotechday_prod_actions
```

Dán toàn bộ nội dung vào Secret `DEPLOY_SSH_KEY` một lần. Khi chạy, GitHub Actions lấy key từ Secret; quá trình deploy không cần máy cá nhân của người phát triển. Lưu Secret xong, bấm **Re-run jobs** của lần chạy mới nhất hoặc push commit tiếp theo lên `prod/v1`.

Lấy public host key cho Secret `DEPLOY_HOST_KEY` ngay trên server:

```bash
cat /etc/ssh/ssh_host_ed25519_key.pub
```

Không đưa private key vào Git. Public key tương ứng đã được thêm vào VPS với quyền chỉ gọi đúng `make deploy-production`. Workflow kiểm tra SSH host key bằng `DEPLOY_HOST_KEY` và bật `StrictHostKeyChecking=yes`.

## VPS

Production config nằm trong `~/MoMoTechDay/.env.production` trên server, quyền `0600`; các secret ứng dụng được sinh riêng trên VPS. Compose chỉ mở `127.0.0.1:18080`, không mở cổng web ra Internet. Để truy cập qua domain, cần cấu hình DNS và reverse proxy HTTPS riêng.
