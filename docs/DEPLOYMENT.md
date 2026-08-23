# JobRadar Deployment Documentation

## Quick Deploy (5 minutes)

### Prerequisites

- A VPS running Ubuntu 24.04 (Oracle Cloud Free Tier recommended)
- A domain name (or free subdomain from DuckDNS/No-IP)
- Git installed on your local machine

### Step 1: Get a Free VPS

#### Oracle Cloud (Always Free - ARM Ampere)
1. Sign up at https://www.oracle.com/cloud/free/
2. Create an **Ampere A1** instance (2 OCPUs, 12 GB RAM)
3. Choose Ubuntu 24.04 as OS
4. Download the SSH private key
5. Note the public IP address

#### Free Domain Options
- **DuckDNS**: https://www.duckns.org (free `*.duckdns.org`)
- **No-IP**: https://www.noip.com (free `*.ddns.net`)
- **Cloudflare**: Free DNS + proxy (use your own domain)

### Step 2: DNS Configuration

Point your domain to your VPS IP:

```bash
# Example: jobradar.duckdns.org -> 203.0.113.1
A     jobradar.duckdns.org  -> 203.0.113.1
CNAME *.jobradar.duckdns.org -> jobradar.duckdns.org
```

### Step 3: Connect to VPS & Bootstrap

```bash
# From your local machine
ssh -i ~/.ssh/your-key.pem ubuntu@203.0.113.1

# On VPS
sudo bash -c "$(curl -fsSL https://raw.githubusercontent.com/your-org/job-radar/main/infra/deploy/bootstrap-vps.sh)"
```

### Step 4: Configure Environment

```bash
# On VPS
cd /opt/job-radar
cp .env.example .env

# Edit with your secrets
nano .env
```

Required variables:
```bash
POSTGRES_PASSWORD=your_strong_password
VALKEY_PASSWORD=your_strong_password
TELEGRAM_BOT_TOKEN=your_bot_token
TELEGRAM_ALERT_CHAT_ID=your_chat_id
APP_DOMAIN=jobradar.duckdns.org
TLS_EMAIL=your-email@example.com
```

### Step 5: Deploy

```bash
cd /opt/job-radar
docker compose -f infra/deploy/compose.vps.yaml up -d

# Verify
docker compose -f infra/deploy/compose.vps.yaml ps
curl -s https://jobradar.duckdns.org/health
```

### Step 6: Enable Telegram Webhook

```bash
curl -X POST "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://jobradar.duckns.org/api/telegram/webhook", "secret_token": "your_webhook_secret"}'
```

### Step 7: Enable Threads/X/Bluesky

Edit `.env`:
```bash
THREADS_ENABLED=true
THREADS_ACCESS_TOKEN=your_threads_token
BLUESKY_ENABLED=true
MASTODON_ENABLED=true
MASTODON_INSTANCES_JSON='[{"id":"mastodon-social","baseUrl":"https://mastodon.social","accessToken":"your_token","streams":["public"]}]'
```

Then restart:
```bash
docker compose -f infra/deploy/compose.vps.yaml restart server
```

---

## GitHub Actions CD (Auto Deploy)

Push to `main` branch → Auto deploy to VPS:

See `.github/workflows/deploy.yml` for implementation.

---

## Monitoring

- **Grafana**: https://jobradar.duckdns.org:3001 (default: admin/admin)
- **Prometheus**: http://localhost:9090
- **Logs**: `docker compose logs -f server`

---

## Backup & Restore

### Manual Backup
```bash
./scripts/backup.sh full
```

### Auto Backup
Automatically runs every 12 hours via Docker Backup container.

### Restore
```bash
./scripts/restore.sh /opt/job-radar/backup/full/postgres_20260822_120000.dump
```

---

## Security Checklist

- [x] UFW firewall enabled
- [x] Fail2Ban for SSH brute force
- [x] TLS 1.3 via Caddy/Let's Encrypt
- [x] Automatic security updates
- [x] No root SSH login
- [x] Strong passwords for DB
- [x] Secrets in .env (not in git)

---

## Troubleshooting

### View Logs
```bash
docker compose -f infra/deploy/compose.vps.yaml logs -f --tail=100
```

### Restart Service
```bash
docker compose -f infra/deploy/compose.vps.yaml restart server
```

### Check Container Health
```bash
docker compose -f infra/deploy/compose.vps.yaml ps
docker inspect --format='{{.State.Health.Status}}' server
```
