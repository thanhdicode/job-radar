#!/usr/bin/env bash
# Job Radar — PostgreSQL restore script
# Restores from a compressed backup file.
# Usage: ./restore.sh <backup_file>
set -euo pipefail

BACKUP_FILE="${1:-}"

if [ -z "${BACKUP_FILE}" ]; then
  echo "[restore] ERROR: backup file path required" >&2
  echo "[restore] usage: ./restore.sh <backup_file>" >&2
  exit 1
fi

if [ ! -f "${BACKUP_FILE}" ]; then
  echo "[restore] ERROR: file not found: ${BACKUP_FILE}" >&2
  exit 1
fi

if [ -z "${DATABASE_URL:-}" ]; then
  echo "[restore] ERROR: DATABASE_URL is not set" >&2
  exit 1
fi

echo "[restore] WARNING: this will DROP and recreate all tables in the database."
echo "[restore] target: ${DATABASE_URL}"
echo "[restore] source: ${BACKUP_FILE}"
read -p "[restore] type 'CONFIRM' to proceed: " confirmation

if [ "${confirmation}" != "CONFIRM" ]; then
  echo "[restore] cancelled"
  exit 0
fi

echo "[restore] starting restore..."
gunzip -c "${BACKUP_FILE}" | psql "${DATABASE_URL}" 2>&1

echo "[restore] done"
echo "[restore] verifying: running migration status check..."
pnpm --filter @job-radar/database exec tsx src/migrate-status.ts 2>/dev/null || true
