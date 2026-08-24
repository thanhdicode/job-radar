# OpenJob — Production Deployment ($0 chi phí)

> Kiến trúc single-VM: **Oracle Cloud Always Free (ARM Ampere A1 — 4 OCPU / 24GB RAM /
> 200GB disk, free vĩnh viễn)** chạy toàn bộ stack qua Docker Compose.
> Dashboard + API + TLS cùng 1 domain → không cần CORS, cookie SameSite=Strict giữ nguyên.

---

## 1. Tại sao phương án này là $0

| Thành phần | Dịch vụ | Free tier (đã verify) |
|---|---|---|
| VM chạy server+DB+cache+dashboard+TLS | **Oracle Cloud Always Free** | ARM A1 4 OCPU/24GB, 200GB, luôn miễn phí |
| TLS certificate | Caddy (Let's Encrypt) | miễn phí tự động |
| Domain | DuckDNS subdomain | miễn phí |
| Monitoring (tùy chọn) | Prometheus + Grafana trên chính VM | miễn phí |
| Backup | script cron vào local disk / rclone | miễn phí |

**Phương án thay thế** (nếu Oracle hết capacity region của bạn):
- Postgres managed: **Neon Free** (0.5GB, scale-to-zero) — thay service postgres
- Valkey: **Upstash Free** (500K commands/tháng) — thay service valkey
- Dashboard riêng lẻ: **Vercel Hobby** (non-commercial — cá nhân dùng OK)

Chi phí: **0đ/tháng**. Giới hạn thực tế: 24GB RAM đủ dư cho ~2.500 jobs/ngày;
Neon 0.5GB đủ ~6 tháng dữ liệu với retention mặc định.

---

## 2. Các bước deploy (~30 phút)

### Bước 1 — Tạo VM Oracle
1. Đăng ký cloud.oracle.com (cần thẻ để verify, không bị charge Always Free).
2. Compute → Create Instance:
   - Image: **Ubuntu 24.04**
   - Shape: **VM.Standard.A1.Flex**, 4 OCPU / 24 GB
   - Boot volume: 200 GB
   - ⚠️ Nếu báo *out of capacity*: thử lại giờ thấp điểm (2–7h sáng VN) hoặc đổi
     availability domain; đây là vấn đề phổ biến và chỉ cần kiên nhẫn.
3. Ingress rule: mở port **22, 80, 443**.

### Bước 2 — DNS
DuckDNS → tạo subdomain (vd `openjob.duckdns.org`) → trỏ về public IP của VM.

### Bước 3 — Bootstrap VPS
```bash
ssh ubuntu@<VM_IP>
git clone https://github.com/thanhdicode/openjob.git /opt/openjob
cd /opt/openjob
sudo bash infra/deploy/bootstrap-vps.sh        # docker + ufw + fail2ban + hardening
```

### Bước 4 — Environment
```bash
cp .env.production.example .env
openssl rand -hex 24   # POSTGRES_PASSWORD
openssl rand -hex 32   # SESSION_SECRET
openssl rand -hex 16   # TELEGRAM_WEBHOOK_SECRET (tuỳ chọn)
nano .env              # điền các giá trị __CHANGE_ME__
```
Bắt buộc đúng: `APP_DOMAIN`, `POSTGRES_PASSWORD`, `VALKEY_PASSWORD`,
`SESSION_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALERT_CHAT_ID`,
`ADMIN_EMAIL`, `ADMIN_PASSWORD_BOOTSTRAP`.

### Bước 5 — Build & chạy
```bash
sudo docker compose -f compose.prod.yaml up -d --build
# Compose project name is `openjob` (set in compose.yaml). Old `job-radar` volumes from a previous upgrade are orphaned — remove them manually if you no longer need the old data.
# Migration (chạy trong container, image đã đóng gói sẵn file SQL):
sudo docker compose -f compose.prod.yaml exec server node packages/database/dist/migrate.js
```

Kiểm tra:
```bash
curl -s https://$APP_DOMAIN/health/live          # {"status":"live"}
docker compose -f compose.prod.yaml ps           # tất cả healthy
```

### Bước 6 — Telegram webhook (để nhận callback SAVE/CONTACTED)
```bash
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=https://$APP_DOMAIN/webhooks/telegram" \
  -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
```
Không set webhook cũng chạy được: hệ thống vẫn gửi alert outbound bình thường,
chỉ thiếu nút bấm feedback trong chat.

### Bước 7 — Backup tự động
```bash
crontab -e
# 03:00 hằng ngày: dump postgres + rotate
0 3 * * * cd /opt/openjob && sudo ./infra/backup.sh >> /var/log/openjob-backup.log 2>&1
```
Restore drill: `./infra/restore.sh <dump-file>` (chạy thử 1 lần sau khi lên production —
MVP gate #6 yêu cầu backup restore test PASS).

---

## 3. Bảo mật đã bật sẵn
- Postgres/Valkey chỉ bind `127.0.0.1` trong Docker network — không expose ra ngoài
- UFW chỉ mở 22/80/443 + fail2ban SSH
- Caddy: security headers, HSTS, HTTP→HTTPS redirect
- Server: rate-limit 100 req/phút, Zod validation mọi boundary, secret redact logs
- Dashboard: session HttpOnly SameSite=Strict, admin credentials bootstrap
- Secrets: toàn bộ qua `.env`, không bao giờ commit

## 4. Vận hành hàng ngày
```bash
# Xem trạng thái connector (RUNNING/DEGRADED/RATE_LIMITED per nguồn)
curl -s https://$APP_DOMAIN/health/connectors | jq

# Metrics nội bộ (SSH tunnel rồi mở localhost:9090)
ssh -L 9090:localhost:9090 ubuntu@<VM_IP>
ssh -L 3001:localhost:3001 ubuntu@<VM_IP>   # Grafana

# Update version mới
cd /opt/openjob && git pull
sudo docker compose -f compose.prod.yaml up -d --build
```

## 5. Chi phí & giới hạn tóm tắt
- Oracle Always Free: **không expire**, nhưng vượt 200GB disk / out-of-capacity là
  hai rủi ro chính → đặt retention hợp lý (đã cấu hình) + monitor dung lượng.
- Toàn bộ connectors đều flag-OFF/OFF-by-default trừ nhóm public API — bật dần theo nhu cầu.
