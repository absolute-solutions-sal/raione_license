#!/usr/bin/env bash
# Nightly database backup with 14-day retention. Run as root from cron:
#   0 3 * * * /opt/raione-licenses/backend/deploy/backup.sh
# Restore:  sudo -u postgres pg_restore --clean -d raione_licenses <file>.dump
# Copy the backup folder off the server too (another machine or cloud storage).
set -euo pipefail

BACKUP_DIR=/var/backups/raione-licenses
KEEP_DAYS=14

umask 077
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

file="$BACKUP_DIR/raione_licenses-$(date +%Y-%m-%d_%H%M).dump"
sudo -u postgres pg_dump --format=custom raione_licenses > "$file"
find "$BACKUP_DIR" -name 'raione_licenses-*.dump' -mtime +"$KEEP_DAYS" -delete
echo "Backup written: $file"
