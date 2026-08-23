#!/bin/bash
set -euo pipefail

# JobRadar Restore Script
# Usage: ./restore.sh <backup_file>

if [ $# -lt 1 ]; then
  echo "Usage: $0 <backup_file>"
  echo "Example: $0 /backup/full/postgres_20260822_120000.dump"
  exit 1
fi

BACKUP_FILE="$1"

if [ ! -f "${BACKUP_FILE}" ]; then
  echo "Error: Backup file not found: ${BACKUP_FILE}"
  exit 1
fi

echo "[$(date)] Restoring from ${BACKUP_FILE}..."

# Stop application connections
echo "Stopping application..."
docker compose -f compose.prod.yaml stop server 2>/dev/null || true

# Restore PostgreSQL
echo "Restoring PostgreSQL..."
pg_restore -h localhost -U "${POSTGRES_USER:-jobradar}" -d "${POSTGRES_DB:-jobradar}" \
  --clean --if-exists --verbose "${BACKUP_FILE}" 2>/dev/null

# Restart application
echo "Restarting application..."
docker compose -f compose.prod.yaml start server 2>/dev/null || true

echo "[$(date)] Restore completed"
