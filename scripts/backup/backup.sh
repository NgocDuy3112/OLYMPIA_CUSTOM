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

echo "[$(ict '+%d-%m-%Y %H:%M:%S') ICT] dumping ${POSTGRES_DB} from ${POSTGRES_HOST}…"
pg_dump \
    --host="$POSTGRES_HOST" \
    --username="$POSTGRES_USER" \
    --dbname="$POSTGRES_DB" \
    --no-owner \
    --no-privileges \
    | gzip -9 >"$tmp/$file"

size="$(du -h "$tmp/$file" | cut -f1)"

# mc (MinIO client) speaks the same S3 API aws-cli did; it is one static binary, so the
# upload survives a box where apt cannot install anything.
mc --quiet alias set backup "$S3_ENDPOINT" "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" >/dev/null
mc --quiet cp "$tmp/$file" "backup/${S3_BUCKET}/backups/${file}"

echo "[$(ict '+%d-%m-%Y %H:%M:%S') ICT] ok → backups/${file} (${size})"
