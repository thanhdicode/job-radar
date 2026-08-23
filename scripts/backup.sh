#!/bin/bash
set -euo pipefail

# JobRadar Backup Script
# Usage: ./backup.sh [full|incremental]

BACKUP_TYPE="${1:-full}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/backup/${BACKUP_TYPE}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"

mkdir -p "${BACKUP_DIR}"

echo "[$(date)] Starting ${BACKUP_TYPE} backup..."

# PostgreSQL backup
echo "Backing up PostgreSQL..."
pg_dump -h localhost -U "${POSTGRES_USER:-jobradar}" -d "${POSTGRES_DB:-jobradar}" \
  --format=custom --compress=9 --verbose \
  --file="${BACKUP_DIR}/postgres_${TIMESTAMP}.dump" 2>/dev/null

# Valkey backup (copy RDB file)
echo "Backing up Valkey..."
cp /valkey_data/appendonly.aof "${BACKUP_DIR}/valkey_${TIMESTAMP}.aof" 2>/dev/null || true

# Config backup
echo "Backing up configuration..."
tar czf "${BACKUP_DIR}/config_${TIMESTAMP}.tar.gz" \
  -C /app .env 2>/dev/null || true

# Cleanup old backups
echo "Cleaning up backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -type f -mtime +${RETENTION_DAYS} -delete 2>/dev/null || true

echo "[$(date)] Backup completed: ${BACKUP_DIR}"
ls -la "${BACKUP_DIR}"
