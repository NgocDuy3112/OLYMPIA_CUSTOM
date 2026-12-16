#!/usr/bin/env bash
# Boot dump, then one dump a day at 02:00 Vietnam time. Sunday's dump is restored into a
# scratch database right after the upload (BACKUP_VERIFY=1) so a dump that cannot be
# restored is found on Sunday morning instead of on the day it is needed.
# ICT is a fixed +07:00 (no DST), so 02:00 ICT is 19:00 UTC — no tzdata needed.
set -uo pipefail

ict() { date -u -d '+7 hours' "$@"; }

# docker stop sends SIGTERM; wake from the long sleep instead of waiting out the grace
# period for a SIGKILL.
stopping=0
trap 'stopping=1' TERM INT

run_dump() {
    if [ "$(ict +%u)" = "7" ]; then
        if ! BACKUP_VERIFY=1 /usr/local/bin/backup.sh; then
            echo "[$(ict '+%d-%m-%Y %H:%M:%S') ICT] backup run FAILED — see the lines above" >&2
        fi
        return
    fi
    if ! /usr/local/bin/backup.sh; then
        echo "[$(ict '+%d-%m-%Y %H:%M:%S') ICT] backup run FAILED — see the lines above" >&2
    fi
}

sleep_until() {
    local wait_for=$(( $1 - $(date -u +%s) ))
    [ "$wait_for" -gt 0 ] || return 0
    sleep "$wait_for" &
    local sleeper=$!
    wait "$sleeper" 2>/dev/null || true
}

run_dump

while [ "$stopping" -eq 0 ]; do
    now=$(date -u +%s)
    target=$(date -u -d '19:00' +%s)
    if [ "$target" -le "$now" ]; then
        target=$(date -u -d 'tomorrow 19:00' +%s)
    fi
    sleep_until "$target"
    [ "$stopping" -eq 0 ] || break
    run_dump
done
