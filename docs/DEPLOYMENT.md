# OpenJob — Production Deployment (DigitalOcean + GitHub Student Pack)

> Kiến trúc phân tán, tận dụng GitHub Student Developer Pack:
> **DigitalOcean droplet** (chỉ Caddy + Fastify server, dùng credit $200
> Student Pack) · **Supabase** (Postgres, đã có sẵn) · **Upstash** (Valkey/
> queue, free tier) · **Vercel** (dashboard Next.js, Hobby free).
> Push lên `main` → GitHub Actions tự build, push image, SSH deploy server,
> và deploy dashboard — không cần thao tác tay.

---

## 1. Vì sao tách kiến trúc này

Oracle Cloud Always Free và GCP Always Free đều không khả dụng ở thời điểm
viết tài liệu này (Oracle: capacity/registration; GCP: yêu cầu prepay ngay cả
với free tier tại VN). DigitalOcean vẫn còn ưu đãi Student Pack ($200 credit,
~12 tháng) **đến 31/07/2026** — đây là compute 24/7 khả thi duy nhất còn lại
cho một server giữ kết nối WebSocket liên tục (Bluesky/Mastodon/Telegram).

Vì VM chỉ cần chạy server + Caddy (không Postgres/Valkey/dashboard), một
droplet **$6/tháng (1GB RAM)** là đủ — kéo dài thời gian dùng credit.

| Thành phần | Dịch vụ | Chi phí |
|---|---|---|
| Server (Fastify) + TLS | DigitalOcean droplet + Caddy | Student Pack credit, sau đó ~$6/tháng |
| Database | Supabase Postgres (đã có) | Free tier hiện tại |
| Queue/cache | Upstash Redis (tương thích Valkey) | Free tier (500K lệnh/tháng) |
| Dashboard | Vercel Hobby | Free (phi thương mại) |
| Domain (tùy chọn) | Namecheap `.me` | Free 1 năm (Student Pack) |
| Error tracking (tùy chọn) | Sentry Team | Free (Student Pack) |

---

## 2. Chuẩn bị tài khoản (làm 1 lần, thủ công)

1. **DigitalOcean**: redeem Student Pack credit → tạo droplet Ubuntu 24.04,
   1GB RAM (Basic plan) là đủ cho riêng server + Caddy.
2. **Supabase**: lấy connection string ở *Project Settings → Database →
   Connection pooling* (port `6543`, pgbouncer, `?sslmode=require`).
3. **Upstash**: tạo Redis database (free), copy connection string dạng
   `rediss://default:<password>@<db>.upstash.io:6379`.
4. **Vercel**: import repo, root app là `apps/dashboard`
   (`vercel.json` đã cấu hình `buildCommand`/`outputDirectory`).
5. **GitHub Container Registry**: không cần setup thêm — `GITHUB_TOKEN` mặc
   định có quyền push package của chính repo.

## 3. Bootstrap VM (một lần)

```bash
ssh root@<DROPLET_IP>
git clone https://github.com/thanhdicode/job-radar.git /opt/openjob-src
cd /opt/openjob-src
sudo bash infra/deploy/bootstrap-vps.sh   # docker + ufw + fail2ban + deploy user
```

```bash
# Copy the two files GitHub Actions expects on the VM:
sudo cp infra/deploy/compose.vps.yaml infra/deploy/Caddyfile /opt/openjob/
sudo cp .env.production.example /opt/openjob/.env
sudo nano /opt/openjob/.env   # fill DATABASE_URL, VALKEY_URL, secrets — see below
```

Bắt buộc điền đúng: `APP_DOMAIN`, `ALLOWED_ORIGINS` (origin Vercel dashboard),
`DATABASE_URL` (Supabase pooling URI), `VALKEY_URL` (Upstash `rediss://`),
`SESSION_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALERT_CHAT_ID`,
`ADMIN_EMAIL`, `ADMIN_PASSWORD_BOOTSTRAP`.

Cho phép GitHub Actions SSH vào bằng user `deploy` (không dùng root):

```bash
sudo mkdir -p /home/deploy/.ssh
sudo tee /home/deploy/.ssh/authorized_keys < ~/.ssh/github_actions_deploy.pub
sudo chown -R deploy:deploy /home/deploy/.ssh
sudo chmod 700 /home/deploy/.ssh && sudo chmod 600 /home/deploy/.ssh/authorized_keys
```

## 4. Migration lần đầu

Migration chạy từ máy dev/CI thẳng vào Supabase (không cần chạy trong VM):

```bash
DATABASE_URL="<supabase-pooling-uri>?sslmode=require" node packages/database/dist/migrate.js
```

## 5. GitHub Actions secrets (Settings → Secrets and variables → Actions)

| Secret | Giá trị |
|---|---|
| `VPS_HOST` | IP droplet |
| `VPS_USER` | `deploy` |
| `VPS_SSH_KEY` | private key khớp `authorized_keys` ở bước 3 |
| `VERCEL_TOKEN` | Vercel → Settings → Tokens |
| `VERCEL_ORG_ID` / `VERCEL_PROJECT_ID` | `vercel link` cục bộ rồi đọc `.vercel/project.json` |

`GITHUB_TOKEN` cho GHCR đã có sẵn, không cần tạo.

Các biến còn lại (`DATABASE_URL`, `VALKEY_URL`, bot token, session secret,
...) sống trong `/opt/openjob/.env` **trên VM**, không đưa vào GitHub Secrets
— `compose.vps.yaml` đọc qua `env_file`.

## 6. CI/CD tự động (push là lên)

`.github/workflows/deploy.yml` chạy khi push `main`:

1. **build-and-push-server** — build multi-stage image `apps/server/Dockerfile`,
   push lên `ghcr.io/<owner>/openjob/server:main`.
2. **deploy-server** — SSH vào droplet, `docker compose pull && up -d`.
3. **deploy-dashboard** — build + deploy `apps/dashboard` lên Vercel production.

Không cần thao tác tay sau khi secrets đã cấu hình — chỉ `git push origin main`.

## 7. Kiểm tra sau deploy

```bash
curl -s https://$APP_DOMAIN/health/live      # {"status":"live"}
ssh deploy@<DROPLET_IP> 'docker compose -f /opt/openjob/compose.vps.yaml ps'
```

## 8. Bảo mật đã bật sẵn

- UFW chỉ mở 22/80/443 + fail2ban SSH.
- Caddy: security headers, HSTS, HTTP→HTTPS tự động (Let's Encrypt).
- Deploy qua user `deploy` không phải `root`; SSH key riêng cho CI.
- Supabase/Upstash bắt buộc TLS (`sslmode=require` / `rediss://`).
- Secrets chỉ sống trong `/opt/openjob/.env` trên VM và Vercel project
  settings — không commit, không log.

## 9. Vận hành hàng ngày

```bash
# Xem trạng thái connector
curl -s https://$APP_DOMAIN/health/connectors | jq

# Xem log server
ssh deploy@<DROPLET_IP> 'docker compose -f /opt/openjob/compose.vps.yaml logs -f server'

# Backup Postgres: dùng Supabase's own point-in-time recovery / scheduled
# backups (Dashboard → Database → Backups) — infra/backup.sh không còn cần
# thiết vì Postgres không còn chạy trong VM.
```

## 10. Giới hạn cần theo dõi

- Upstash free: 500K lệnh Redis/tháng — đủ cho enrichment queue ở tải hiện
  tại; theo dõi qua Upstash console nếu bật thêm connector nặng.
- DigitalOcean Student Pack credit hết hạn redeem sau 31/07/2026; credit đã
  redeem dùng được ~12 tháng kể từ ngày redeem.
- Supabase free tier: 500MB DB, dự án cần dọn theo `OPPORTUNITY_RETENTION_DAYS`
  (mặc định 180 ngày) để tránh vượt hạn mức.
