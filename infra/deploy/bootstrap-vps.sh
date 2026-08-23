#!/bin/bash
set -euo pipefail

# JobRadar VPS Bootstrap Script
# Run on a fresh Ubuntu 24.04/22.04 VPS (Oracle Cloud, DigitalOcean, etc.)
# Usage: sudo bash bootstrap-vps.sh

JOB_RADAR_VERSION="${JOB_RADAR_VERSION:-latest}"
DOMAIN="${DOMAIN:-your-domain.com}"
TLS_EMAIL="${TLS_EMAIL:-your-email@example.com}"

echo "=========================================="
echo " JobRadar VPS Bootstrap"
echo "=========================================="

# === 1. System Updates ===
echo "[1/8] Updating system..."
apt-get update -y
apt-get upgrade -y
apt-get install -y \
  curl wget git \
  ca-certificates \
  gnupg \
  lsb-release \
  ufw fail2ban \
  unattended-upgrades \
  apt-listchanges

# === 2. Docker Installation ===
echo "[2/8] Installing Docker..."
if ! command -v docker &> /dev/null; then
  curl -fsSL https://get.docker.com -o get-docker.sh
  sh get-docker.sh
  rm get-docker.sh
  usermod -aG docker root
fi

# === 3. Docker Compose ===
echo "[3/8] Verifying Docker Compose..."
docker compose version

# === 4. Firewall Configuration ===
echo "[4/8] Configuring firewall..."
ufw default deny incoming
ufw default allow outgoing
ufw allow ssh
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

# === 5. Fail2Ban Configuration ===
echo "[5/8] Configuring fail2ban..."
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

# === 6. Security Hardening ===
echo "[6/8] Applying security hardening..."
cat >> /etc/sysctl.conf << 'EOF'
net.ipv4.t_syncookies = 1
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1
net.ipv4.icmp_echo_ignore_broadcasts = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv6.conf.default.accept_redirects = 0
EOF

sysctl -p

# === 7. Automatic Updates ===
echo "[7/8] Enabling automatic security updates..."
dpkg-reconfigure -plow unattended-upgrades

# === 8. Create Directory Structure ===
echo "[8/8] Creating directory structure..."
mkdir -p /opt/job-radar
mkdir -p /opt/job-radar/data/{postgres,valkey,grafana,prometheus,caddy}
mkdir -p /opt/job-radar/config
mkdir -p /opt/job-radar/backup
mkdir -p /opt/job-radar/scripts

chown -R 1000:1000 /opt/job-radar

echo ""
echo "=========================================="
echo " Bootstrap Complete!"
echo "=========================================="
echo ""
echo "Next steps:"
echo "  1. Copy your .env.production to /opt/job-radar/.env"
echo "  2. Run: cd /opt/job-radar && docker compose -f compose.vps.yaml up -d"
echo ""
echo "Domain: ${DOMAIN}"
echo "TLS Email: ${TLS_EMAIL}"
