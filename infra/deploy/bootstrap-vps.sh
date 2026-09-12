#!/bin/bash
set -euo pipefail

# OpenJob VPS Bootstrap — DigitalOcean droplet (Ubuntu 24.04/22.04)
# This VM only runs Caddy + the server container. Postgres is Supabase,
# Valkey/queue is Upstash, and the dashboard deploys separately to Vercel.
# Usage: sudo bash bootstrap-vps.sh

echo "=========================================="
echo " OpenJob VPS Bootstrap (DigitalOcean)"
echo "=========================================="

# === 1. System Updates ===
echo "[1/6] Updating system..."
apt-get update -y
apt-get upgrade -y
apt-get install -y \
  curl wget git ca-certificates gnupg lsb-release \
  ufw fail2ban unattended-upgrades apt-listchanges

# === 2. Docker Installation ===
echo "[2/6] Installing Docker..."
if ! command -v docker &> /dev/null; then
  curl -fsSL https://get.docker.com -o get-docker.sh
  sh get-docker.sh
  rm get-docker.sh
fi
docker compose version

# === 3. Firewall ===
echo "[3/6] Configuring firewall..."
ufw default deny incoming
ufw default allow outgoing
ufw allow ssh
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

# === 4. Fail2Ban ===
echo "[4/6] Configuring fail2ban..."
cat > /etc/fail2ban/jail.local << 'EOF'
[DEFAULT]
bantime = 3600
findtime = 600
maxretry = 5

[sshd]
enabled = true
port = ssh
filter = sshd
logpath = /var/log/auth.log
EOF
systemctl restart fail2ban

# === 5. Kernel hardening ===
echo "[5/6] Applying security hardening..."
cat >> /etc/sysctl.conf << 'EOF'
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1
net.ipv4.icmp_echo_ignore_broadcasts = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv6.conf.default.accept_redirects = 0
EOF
sysctl -p

# === 6. Directory + deploy user ===
echo "[6/6] Creating directory structure..."
mkdir -p /opt/openjob/logs
# GitHub Actions SSHes in as this deploy user, not root.
id -u deploy &>/dev/null || useradd -m -s /bin/bash -G docker deploy
chown -R deploy:deploy /opt/openjob

echo ""
echo "=========================================="
echo " Bootstrap Complete!"
echo "=========================================="
echo ""
echo "Next steps:"
echo "  1. Copy infra/deploy/compose.vps.yaml and infra/deploy/Caddyfile to /opt/openjob/"
echo "  2. Create /opt/openjob/.env from .env.production.example (Supabase + Upstash URLs)"
echo "  3. Add the deploy user's SSH public key to /home/deploy/.ssh/authorized_keys"
echo "  4. Push to main — GitHub Actions builds the image and runs docker compose up -d"
