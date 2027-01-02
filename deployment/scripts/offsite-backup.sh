#!/usr/bin/env bash
# Copies the site's backups and uploaded files to Google Drive, encrypted on
# this server before they leave it (an rclone "crypt" remote over the Drive
# of greendyellc@gmail.com). Run daily by cron, after
# backend/scripts/backup-database.js.
#
#   database/            the database backups (backend/backups/backup-*.zip
#                        and their .sha256), kept OFFSITE_KEEP_DAYS days
#   files/current/       the uploaded files as they are now
#                        (backend/private_uploads and backend/uploads)
#   files/archive/DATE/  files deleted or replaced on DATE, kept
#                        OFFSITE_KEEP_DAYS days
#
# Silent on success. On a failure it prints the reason (cron emails it) and
# exits 1. The result of the last run is written to
# backend/backups/offsite-status.json, which the Backup page of the
# dashboard shows.
#
# Setup, checks and restore: docs/OFFSITE_BACKUP.md
set -uo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
REMOTE="${OFFSITE_REMOTE:-gdrive-crypt:}"
KEEP_DAYS="${OFFSITE_KEEP_DAYS:-90}"
RCLONE="${RCLONE:-rclone}"
BACKEND="$APP_DIR/backend"
BACKUPS="$BACKEND/backups"
STATUS="$BACKUPS/offsite-status.json"
FILE_DIRS=(private_uploads uploads)
TODAY="$(date -u +%F)"
STARTED="$(date -u +%FT%TZ)"
LOG="$(mktemp)"
trap 'rm -f "$LOG"' EXIT

# Text for a JSON string: one line, quotes and backslashes escaped.
json_text() { printf '%s' "$1" | tr '\n\r\t' '   ' | sed 's/\\/\\\\/g; s/"/\\"/g' | cut -c1-400; }

write_status() { # ok message database_copies latest
  local tmp="$STATUS.tmp" keep="$KEEP_DAYS" copies="${3:-0}"
  [[ "$keep" =~ ^[0-9]+$ ]] || keep=0
  [[ "$copies" =~ ^[0-9]+$ ]] || copies=0
  mkdir -p "$BACKUPS"
  printf '{"ok":%s,"startedAt":"%s","finishedAt":"%s","message":"%s","databaseCopies":%s,"latestDatabaseCopy":"%s","keepDays":%s}\n' \
    "$1" "$STARTED" "$(date -u +%FT%TZ)" "$(json_text "$2")" "$copies" "$(json_text "${4:-}")" "$keep" > "$tmp" \
    && chmod 600 "$tmp" && mv "$tmp" "$STATUS"
}

fail() {
  write_status false "$1" "${2:-0}" "${3:-}"
  echo "GreenDye offsite backup FAILED at $STARTED: $1" >&2
  if [ -s "$LOG" ]; then tail -n 20 "$LOG" >&2; fi
  exit 1
}

run() { # rclone arguments...
  "$RCLONE" "$@" --retries 3 --low-level-retries 10 -q 2>>"$LOG"
}

if ! [[ "$KEEP_DAYS" =~ ^[0-9]+$ ]] || [ "$KEEP_DAYS" -lt 1 ]; then
  fail "OFFSITE_KEEP_DAYS must be a whole number of days"
fi
command -v "$RCLONE" >/dev/null 2>&1 || fail "rclone is not installed (see docs/OFFSITE_BACKUP.md)"

# One run at a time.
mkdir -p "$BACKUPS"
exec 9>"$BACKUPS/.offsite.lock"
if ! flock -n 9; then exit 0; fi

# 1. Database backups (copy: what was pruned locally stays on Drive).
run copy "$BACKUPS" "${REMOTE}database" --include 'backup-*.zip' --include 'backup-*.zip.sha256' \
  || fail "the database backups could not be copied"

# 2. Uploaded files: an exact copy; what is deleted or replaced goes to
#    files/archive/<date>.
for dir in "${FILE_DIRS[@]}"; do
  [ -d "$BACKEND/$dir" ] || continue
  run sync "$BACKEND/$dir" "${REMOTE}files/current/$dir" --backup-dir "${REMOTE}files/archive/$TODAY/$dir" \
    || fail "the folder $dir could not be copied"
done

# 3. Older than OFFSITE_KEEP_DAYS days is removed, but only while the daily
#    database backup works: if it stopped, nothing is pruned.
recent="$(find "$BACKUPS" -maxdepth 1 -name 'backup-*.zip' -mtime -2 2>/dev/null | head -n 1)"
cutoff="$(date -u -d "-$KEEP_DAYS days" +%F)"
if [ -n "$recent" ]; then
  run delete "${REMOTE}database" --min-age "${KEEP_DAYS}d" || fail "old database copies could not be removed"
  archived="$("$RCLONE" lsf --dirs-only "${REMOTE}files/archive" 2>>"$LOG" || true)"
  while IFS= read -r day; do
    day="${day%/}"
    if [[ "$day" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] && [[ "$day" < "$cutoff" ]]; then
      run purge "${REMOTE}files/archive/$day" || fail "the archive of $day could not be removed"
    fi
  done <<< "$archived"
fi

# 4. What is on Drive now.
listing="$("$RCLONE" lsf "${REMOTE}database" --include 'backup-*.zip' 2>>"$LOG")" || fail "the copies on Google Drive could not be listed"
copies="$(printf '%s\n' "$listing" | grep -c '\.zip$' || true)"
latest="$(printf '%s\n' "$listing" | grep '\.zip$' | sort | tail -n 1)"
[ "${copies:-0}" -gt 0 ] || fail "no database backup is on Google Drive" 0

if [ -z "$recent" ]; then
  fail "no database backup from the last two days on the server: is the daily backup running?" "$copies" "$latest"
fi

write_status true "copied to Google Drive" "$copies" "$latest"
