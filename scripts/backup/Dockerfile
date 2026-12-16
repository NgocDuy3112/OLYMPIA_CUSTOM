# Daily pg_dump → s3://<bucket>/backups/ — the stack's only off-box copy.
#
# No package manager: apt here needed a Debian mirror on port 80, which a locked-down box
# does not have, and the image then failed to build at all. Everything below either comes
# from the base image (pg_dump, bash) or from a registry pull (mc, a static S3 client), so
# building only needs the registry the other services already pull from.
#
# The base is the postgres service's own image (POSTGRES_IMAGE, set by compose): pg_dump has
# to be the server's version, and that image is already on the box, so this build pulls
# nothing for it. mc needs a stage of its own because an ARG cannot be used inside
# `COPY --from` on every builder.
# Floating tag on purpose (the drill runs `mc rm --older-than`, which older tags lack);
# compose passes MC_IMAGE from the environment so a box can pin one. A broken image is a
# re-tag away, not a code change.
ARG MC_IMAGE=docker.io/minio/mc:latest
FROM ${MC_IMAGE} AS mc

ARG POSTGRES_IMAGE=docker.io/library/postgres:18-trixie
FROM ${POSTGRES_IMAGE}

COPY --from=mc /usr/bin/mc /usr/local/bin/mc

# The image runs as the postgres user; mc keeps its alias file under $HOME.
ENV HOME=/tmp
ENTRYPOINT []
USER postgres

COPY backup.sh /usr/local/bin/backup.sh
COPY scheduler.sh /usr/local/bin/scheduler.sh
COPY verify.sh /usr/local/bin/verify.sh
RUN chmod 0755 /usr/local/bin/backup.sh /usr/local/bin/scheduler.sh /usr/local/bin/verify.sh

# One best-effort dump at boot (a fresh box is never a day behind), then the loop sleeps
# until 02:00 Vietnam time — no cron, no tzdata, both of which used to cost an apt step.
CMD ["/usr/local/bin/scheduler.sh"]
