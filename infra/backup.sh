#!/usr/bin/env bash
# Job Radar — PostgreSQL backup script
# Creates a compressed, timestamped backup of the jobradar database.
# Usage: ./backup.sh [output_dir]
set -euo pipefail

OUTPUT_DIR="${1:-./backups}"
TIMESTAMP=$(date -u +"%Y%m%dT%H%M%SZ")
BACKUP_FILE="${OUTPUT_DIR}/jobradar-${TIMESTAMP}.sql.gz"

mkdir -p "${OUTPUT_DIR}"

echo "[backup] starting PostgreSQL backup to ${BACKUP_FILE}"

# Use pg_dump with the DATABASE_URL environment variable
if [ -z "${DATABASE_URL:-}" ]; then
  echo "[backup] ERROR: DATABASE_URL is not set" >&2
  exit 1
fi

pg_dump "${DATABASE_URL}" --no-owner --no-privileges --clean --if-exists | gzip > "${BACKUP_FILE}"

FILESIZE=$(du -h "${BACKUP_FILE}" | cut -f1)
echo "[backup] complete: ${BACKUP_FILE} (${FILESIZE})"

# Retention: keep last 7 backups
ls -t "${OUTPUT_DIR}"/jobradar-*.sql.gz | tail -n +8 | while read -r old; do
  echo "[backup] removing old backup: ${old}"
  rm -f "${old}"
done

echo "[backup] done"
