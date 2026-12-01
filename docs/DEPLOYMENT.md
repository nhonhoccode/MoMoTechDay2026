# TrustLens AI — Hướng dẫn triển khai

## 1. Chạy cục bộ (dành cho giám khảo chấm thi)

```bash
git clone <repo> && cd momo
cp .env.example .env
docker compose up -d --build
```

Chờ 3–5 phút lần đầu (build image + tải gói). Kiểm tra sẵn sàng:

```bash
curl -s localhost:8080/api/v1/health | python3 -m json.tool
```

Khi `"status": "ok"` và `classifier.ok = true` là có thể mở **http://localhost:8080**.

Cổng có thể đổi trong `.env`: `PUBLIC_PORT`, `BACKEND_PORT`, `FRONTEND_PORT`, `POSTGRES_PORT`.

---

## 2. Triển khai lên Internet (VPS)

Áp dụng cho Ubuntu 22.04/24.04 trên bất kỳ nhà cung cấp nào (DigitalOcean, Vultr, AWS Lightsail,
VNG Cloud, Viettel IDC…). Cấu hình tối thiểu khuyến nghị: **2 vCPU / 4 GB RAM / 20 GB SSD**
(OCR và huấn luyện mô hình cần RAM; 2 GB sẽ chật).

### Bước 1 — Chuẩn bị máy chủ

```bash
sudo apt update && sudo apt install -y docker.io docker-compose-plugin git
sudo usermod -aG docker $USER && newgrp docker

sudo ufw allow 22/tcp && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp
sudo ufw enable
```

### Bước 2 — Lấy mã nguồn và cấu hình

```bash
git clone <repo> && cd momo
cp .env.example .env
```

Sinh secret thật và đóng các cổng không cần công khai:

```bash
sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -hex 32)|"           .env
sed -i "s|^PHONE_HMAC_KEY=.*|PHONE_HMAC_KEY=$(openssl rand -hex 32)|"   .env
DB_PW=$(openssl rand -hex 24)
sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${DB_PW}|"            .env
sed -i "s|^DATABASE_URL=.*|DATABASE_URL=postgresql+psycopg2://trustlens:${DB_PW}@db:5432/trustlens|" .env

sed -i "s|^APP_ENV=.*|APP_ENV=production|"                              .env
sed -i "s|^SEED_ON_STARTUP=.*|SEED_ON_STARTUP=false|"                   .env   # production: không seed demo
sed -i "s|^CORS_ORIGINS=.*|CORS_ORIGINS=https://trustlens.example.com|" .env
sed -i "s|^NEXT_PUBLIC_API_BASE_URL=.*|NEXT_PUBLIC_API_BASE_URL=https://trustlens.example.com/api/v1|" .env
```

> Nếu muốn giữ dữ liệu demo để trình diễn, để `SEED_ON_STARTUP=true` — dữ liệu demo đều có
> cờ `is_demo` và hiển thị nhãn `DEMO` trên giao diện.

### Bước 3 — Chỉ mở cổng 80/443 ra ngoài

Trong môi trường production, backend/frontend/db **không** nên lộ cổng. Tạo file đè:

```yaml
# docker-compose.prod.yml
services:
  db:       { ports: [] }
  backend:  { ports: [] }
  frontend: { ports: [] }
  nginx:
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/nginx.prod.conf:/etc/nginx/conf.d/default.conf:ro
      - ./certbot/conf:/etc/letsencrypt:ro
      - ./certbot/www:/var/www/certbot:ro
```

Chạy: `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build`

### Bước 4 — HTTPS với Let's Encrypt

Trỏ bản ghi A của tên miền về IP máy chủ, rồi:

```bash
mkdir -p certbot/conf certbot/www
docker run --rm -p 80:80 \
  -v "$PWD/certbot/conf:/etc/letsencrypt" \
  -v "$PWD/certbot/www:/var/www/certbot" \
  certbot/certbot certonly --standalone \
  -d trustlens.example.com --agree-tos -m ban@example.com --no-eff-email
```

`nginx/nginx.prod.conf`:

```nginx
upstream trustlens_backend  { server backend:8000; }
upstream trustlens_frontend { server frontend:3000; }

server {
    listen 80;
    server_name trustlens.example.com;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 301 https://$host$request_uri; }
}

server {
    listen 443 ssl http2;
    server_name trustlens.example.com;
    client_max_body_size 8m;

    ssl_certificate     /etc/letsencrypt/live/trustlens.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/trustlens.example.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "no-referrer" always;

    location /api/ {
        proxy_pass http://trustlens_backend;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
    location ~ ^/(docs|redoc|openapi.json) {
        proxy_pass http://trustlens_backend;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
    location / {
        proxy_pass http://trustlens_frontend;
        proxy_http_version 1.1;
        proxy_set_header Upgrade    $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host       $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

Gia hạn chứng chỉ tự động (cron hằng tuần):

```bash
0 3 * * 1 cd /opt/momo && docker run --rm -v "$PWD/certbot/conf:/etc/letsencrypt" \
  -v "$PWD/certbot/www:/var/www/certbot" certbot/certbot renew --webroot -w /var/www/certbot \
  && docker compose exec nginx nginx -s reload
```

### Bước 5 — Chế độ production cho frontend

Trong production nên chạy `next build && next start` thay vì `next dev`. Thêm vào
`docker-compose.prod.yml`:

```yaml
  frontend:
    command: ["sh", "-c", "npm run build && npm run start"]
    environment:
      NODE_ENV: production
```

Lưu ý: ở chế độ này bind mount vẫn giữ nguyên, nhưng thay đổi code cần `docker compose restart frontend`
để build lại.

---

## 3. Vận hành

### Migration

`entrypoint.sh` tự chạy `alembic upgrade head` mỗi lần container backend khởi động.
Chạy thủ công: `docker compose exec backend alembic upgrade head`
Tạo migration mới sau khi đổi model: `docker compose exec backend alembic revision --autogenerate -m "mô tả"`

### Đồng bộ threat intelligence

Feed được nạp một lần khi backend khởi động. Đồng bộ lại:
- Qua UI: trang **Quản trị** → *Đồng bộ threat feed*
- Qua API: `POST /api/v1/admin/sources/refresh` (cần token admin)
- Theo lịch (cron hằng 6 giờ):

```bash
0 */6 * * * curl -sS -X POST https://trustlens.example.com/api/v1/admin/sources/refresh \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

### Backup

```bash
# Sao lưu hằng ngày lúc 2h sáng, giữ 14 ngày
0 2 * * * docker compose -f /opt/momo/docker-compose.yml exec -T db \
  pg_dump -U trustlens trustlens | gzip > /opt/backups/trustlens-$(date +\%F).sql.gz
0 4 * * * find /opt/backups -name 'trustlens-*.sql.gz' -mtime +14 -delete
```

Khôi phục:

```bash
gunzip -c /opt/backups/trustlens-2026-12-01.sql.gz | \
  docker compose exec -T db psql -U trustlens -d trustlens
```

### Monitoring & logging

- **Health:** `GET /api/v1/health` trả trạng thái từng thành phần — dùng cho uptime check.
  Docker Compose đã cấu hình healthcheck cho backend, db và redis.
- **Log:** `docker compose logs -f backend` (định dạng có timestamp + level).
  Để tập trung log, trỏ logging driver sang hệ thống của bạn:

```yaml
  backend:
    logging:
      driver: json-file
      options: { max-size: "20m", max-file: "5" }
```

- **Audit trail:** mọi hành động quét, báo cáo và kiểm duyệt được ghi vào bảng `audit_logs`
  (xem tại trang Quản trị → Nhật ký, hoặc `GET /api/v1/admin/audit-logs`).

### Cập nhật phiên bản

```bash
git pull
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
docker compose exec backend alembic upgrade head
```

---

## 4. Checklist trước khi public

- [ ] `JWT_SECRET` và `PHONE_HMAC_KEY` đã đổi sang giá trị ngẫu nhiên 32 byte
- [ ] `POSTGRES_PASSWORD` mạnh, `DATABASE_URL` khớp
- [ ] `APP_ENV=production` (bật HSTS)
- [ ] `CORS_ORIGINS` chỉ chứa tên miền thật
- [ ] Cổng 5433 / 8000 / 3000 **không** lộ ra Internet
- [ ] HTTPS hoạt động, HTTP chuyển hướng sang HTTPS
- [ ] `SEED_ON_STARTUP=false` nếu không muốn dữ liệu demo
- [ ] Đã đổi mật khẩu của tài khoản admin demo, hoặc xóa chúng bằng `--purge-demo`
- [ ] Rate limit phù hợp với lưu lượng dự kiến
- [ ] Cron backup đã chạy thử và khôi phục thành công một lần
- [ ] `.env` **không** được commit (đã có trong `.gitignore`)
