#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -f configs/.env ]; then
    echo "error: configs/.env is missing" >&2
    echo "hint:  cp configs.example/.env.example configs/.env  # then fill in the secrets" >&2
    exit 1
fi
source configs/.env

COMPOSE=(podman compose --env-file configs/.env)

# The edge proxy joins this network by name (see `networks.edge` in the compose file).
# It is external because the proxy lives in another project, so create it once if missing.
if ! podman network exists edge-network >/dev/null 2>&1; then
    echo "==> Creating network edge-network"
    podman network create edge-network >/dev/null
fi

if ! podman volume exists aoc-redis >/dev/null 2>&1; then
    echo "==> Creating volume aoc-redis"
    podman volume create aoc-redis >/dev/null
fi

if ! podman volume exists aoc-postgresql >/dev/null 2>&1; then
    echo "==> Creating volume aoc-postgresql"
    podman volume create aoc-postgresql >/dev/null
fi

echo "==> Starting stack"
"${COMPOSE[@]}" up -d --build --force-recreate

echo "==> Waiting for postgres"
until "${COMPOSE[@]}" exec -T postgres pg_isready -U "${POSTGRES_USER}" >/dev/null 2>&1; do sleep 1; done

echo "==> Creating database ${POSTGRES_DB}"
exists=$("${COMPOSE[@]}" exec -T postgres psql -U "${POSTGRES_USER}" -tAc "SELECT 1 FROM pg_database WHERE datname = '${POSTGRES_DB}'")
[ -n "$exists" ] || "${COMPOSE[@]}" exec -T postgres psql -U postgres -c "CREATE DATABASE \"${POSTGRES_DB}\""

# /health only answers after the boot migrations finish, so this wait covers a schema
# migration too — a data-heavy one can take minutes. Override with BACKEND_WAIT_S.
WAIT_S="${BACKEND_WAIT_S:-300}"
echo "==> Waiting for backend (boot migrations run here, up to ${WAIT_S}s)"
healthy=""
for _ in $(seq 1 "$WAIT_S"); do
    if curl -sf http://localhost:3000/health >/dev/null 2>&1; then
        healthy=1
        break
    fi
    sleep 1
done
if [ -z "$healthy" ]; then
    echo "error: backend never became healthy after ${WAIT_S}s" >&2
    echo "--- container" >&2
    podman ps -a --filter name=aoc-backend \
        --format '{{.Names}}  {{.Status}}  {{.Image}}' >&2 || true
    echo "--- last 100 log lines (the migration error, if any, is here)" >&2
    # podman-compose 1.0.x has no `logs --no-color`; the container's own log is the same
    # stream and cannot fail on an option the wrapper does not know.
    podman logs --tail 100 aoc-backend >&2 || true
    echo "--- migration ledger (43 rows when the schema is current)" >&2
    podman exec aoc-postgresql psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc \
        'select id, left(hash,16) from drizzle.__drizzle_migrations order by id desc limit 3;' >&2 || true
    exit 1
fi

echo "==> Seeding the first admin (no-op if it already exists)"
"${COMPOSE[@]}" exec -T backend dotnet AOC.Api.dll --seed-admin

echo "==> Done"