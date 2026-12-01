#!/usr/bin/env bash
# Boot dump, then one dump a day at 02:00 Vietnam time.
# ICT is a fixed +07:00 (no DST), so 02:00 ICT is 19:00 UTC — no tzdata needed.
set -uo pipefail

/usr/local/bin/backup.sh || true

while :; do
    now=$(date -u +%s)
    target=$(date -u -d '19:00' +%s)
    if [ "$target" -le "$now" ]; then
        target=$(date -u -d 'tomorrow 19:00' +%s)
    fi
    sleep $((target - now))
    /usr/local/bin/backup.sh || true
done
