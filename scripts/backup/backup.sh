#!/usr/bin/env bash
# Dump the database and push it to the bucket. One dump per run; scheduler.sh calls it.
set -euo pipefail

: "${POSTGRES_HOST:?set POSTGRES_HOST}"
: "${POSTGRES_USER:?set POSTGRES_USER}"
: "${POSTGRES_DB:?set POSTGRES_DB}"
: "${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD}"
: "${S3_ENDPOINT:?set S3_ENDPOINT}"
: "${S3_BUCKET:?set S3_BUCKET}"
: "${S3_ACCESS_KEY_ID:?set S3_ACCESS_KEY_ID}"
: "${S3_SECRET_ACCESS_KEY:?set S3_SECRET_ACCESS_KEY}"

export PGPASSWORD="$POSTGRES_PASSWORD"

# Vietnam time is a fixed +07:00, so the file names stay day-first ICT without tzdata —
# the image no longer carries a timezone database.
ict() { date -u -d '+7 hours' "$@"; }

stamp="$(ict +%d-%m-%Y_%H-%M-%S)"
file="pg_dump_${stamp}.sql.gz"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# Small marker the API's health probe reads (backups/last_run.json): a run that failed two
# minutes ago is then visible in /api/health and in Discord, instead of a day later through
# the freshness check. Best-effort: a marker that cannot be uploaded never fails the run.
write_marker() {
    printf '%s\n' "$1" >"$tmp/last_run.json" 2>/dev/null || return 0
    mc --quiet cp "$tmp/last_run.json" "backup/${S3_BUCKET}/backups/last_run.json" >/dev/null 2>&1 || true
}

on_error() {
    status=$?
    echo "[$(ict '+%d-%m-%Y %H:%M:%S') ICT] FAILED (exit ${status})" >&2
    write_marker "{\"ok\":false,\"at\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"file\":\"${file:-}\",\"error\":\"exit ${status}\"}"
    exit "$status"
}
trap on_error ERR

# mc (MinIO client) speaks the same S3 API aws-cli did; it is one static binary, so the
# upload survives a box where apt cannot install anything. The alias is set before the dump
# so a failed dump can still leave its marker in the bucket.
mc --quiet alias set backup "$S3_ENDPOINT" "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" >/dev/null

echo "[$(ict '+%d-%m-%Y %H:%M:%S') ICT] dumping ${POSTGRES_DB} from ${POSTGRES_HOST}…"
pg_dump \
    --host="$POSTGRES_HOST" \
    --username="$POSTGRES_USER" \
    --dbname="$POSTGRES_DB" \
    --no-owner \
    --no-privileges \
    | gzip -9 >"$tmp/$file"

size="$(du -h "$tmp/$file" | cut -f1)"

mc --quiet cp "$tmp/$file" "backup/${S3_BUCKET}/backups/${file}"

echo "[$(ict '+%d-%m-%Y %H:%M:%S') ICT] ok → backups/${file} (${size})"

keep_days="${BACKUP_KEEP_DAYS:-30}"
if [ "$keep_days" -gt 0 ] 2>/dev/null; then
    if mc --quiet rm --recursive --force --older-than "${keep_days}d" \
        "backup/${S3_BUCKET}/backups/" >/dev/null; then
        echo "[$(ict '+%d-%m-%Y %H:%M:%S') ICT] pruned dumps older than ${keep_days}d"
    else
        echo "[$(ict '+%d-%m-%Y %H:%M:%S') ICT] WARNING: prune failed; the new dump is safe" >&2
    fi
fi

verify_result="skipped"
if [ "${BACKUP_VERIFY:-0}" = "1" ]; then
    verify_result="ok"
    if ! /usr/local/bin/verify.sh "$file"; then
        verify_result="failed"
        echo "[$(ict '+%d-%m-%Y %H:%M:%S') ICT] WARNING: restore check failed for ${file}" >&2
    fi
fi

write_marker "{\"ok\":true,\"at\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"file\":\"${file}\",\"size\":\"${size}\",\"verify\":\"${verify_result}\"}"
