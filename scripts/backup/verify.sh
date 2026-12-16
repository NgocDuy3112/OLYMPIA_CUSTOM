#!/usr/bin/env bash
# Restore one dump from the bucket into a scratch database and check it looks like ours.
# Called after a dump (weekly by scheduler.sh, or by hand):
#   verify.sh pg_dump_14-11-2026_02-00-00.sql.gz
# It downloads the object back from the bucket, so a truncated upload fails the same way a
# bad dump does. The scratch database is dropped on the way out, success or not.
set -euo pipefail

file="${1:?usage: verify.sh <file-name-in-backups/>}"
: "${POSTGRES_HOST:?set POSTGRES_HOST}"
: "${POSTGRES_USER:?set POSTGRES_USER}"
: "${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD}"
: "${S3_ENDPOINT:?set S3_ENDPOINT}"
: "${S3_BUCKET:?set S3_BUCKET}"
: "${S3_ACCESS_KEY_ID:?set S3_ACCESS_KEY_ID}"
: "${S3_SECRET_ACCESS_KEY:?set S3_SECRET_ACCESS_KEY}"

export PGPASSWORD="$POSTGRES_PASSWORD"
scratch="aoc_restore_check"

ict() { date -u -d '+7 hours' "$@"; }
say() { echo "[$(ict '+%d-%m-%Y %H:%M:%S') ICT] $*"; }

tmp="$(mktemp -d)"
cleanup() {
    psql --host="$POSTGRES_HOST" --username="$POSTGRES_USER" --dbname=postgres \
        --quiet --command="DROP DATABASE IF EXISTS ${scratch}" >/dev/null 2>&1 || true
    rm -rf "$tmp"
}
trap cleanup EXIT

mc --quiet alias set backup "$S3_ENDPOINT" "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" >/dev/null
say "☐ verifying backups/${file}"
mc --quiet cp "backup/${S3_BUCKET}/backups/${file}" "$tmp/$file"
gunzip -c "$tmp/$file" >"$tmp/dump.sql"

psql --host="$POSTGRES_HOST" --username="$POSTGRES_USER" --dbname=postgres \
    --quiet --set=ON_ERROR_STOP=1 \
    --command="DROP DATABASE IF EXISTS ${scratch}" \
    --command="CREATE DATABASE ${scratch}" >/dev/null
psql --host="$POSTGRES_HOST" --username="$POSTGRES_USER" --dbname="$scratch" \
    --quiet --set=ON_ERROR_STOP=1 --file="$tmp/dump.sql" >/dev/null

migrations="$(psql --host="$POSTGRES_HOST" --username="$POSTGRES_USER" --dbname="$scratch" \
    --tuples-only --no-align \
    --command='SELECT count(*) FROM "drizzle"."__drizzle_migrations"')"
tables="$(psql --host="$POSTGRES_HOST" --username="$POSTGRES_USER" --dbname="$scratch" \
    --tuples-only --no-align \
    --command="SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")"

if [ "${migrations:-0}" -lt 1 ] || [ "${tables:-0}" -lt 1 ]; then
    say "✗ restore check failed: ${migrations:-0} migrations, ${tables:-0} tables"
    exit 1
fi

say "✓ restore check ok — ${migrations} migrations, ${tables} tables"
