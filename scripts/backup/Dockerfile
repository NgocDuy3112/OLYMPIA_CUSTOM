# Daily pg_dump → s3://<bucket>/backups/ — the stack's only off-box copy.
#
# No package manager: apt here needed a Debian mirror on port 80, which a locked-down box
# does not have, and the image then failed to build at all. Everything below either comes
# from the base image (pg_dump, bash) or from a registry pull (mc, a static S3 client), so
# building only needs the registry the other services already pull from.
FROM postgres:18-trixie

COPY --from=docker.io/minio/mc:latest /usr/bin/mc /usr/local/bin/mc

# The image runs as the postgres user; mc keeps its alias file under $HOME.
ENV HOME=/tmp
ENTRYPOINT []
USER postgres

COPY backup.sh /usr/local/bin/backup.sh
COPY scheduler.sh /usr/local/bin/scheduler.sh
RUN chmod 0755 /usr/local/bin/backup.sh /usr/local/bin/scheduler.sh

# One best-effort dump at boot (a fresh box is never a day behind), then the loop sleeps
# until 02:00 Vietnam time — no cron, no tzdata, both of which used to cost an apt step.
CMD ["/usr/local/bin/scheduler.sh"]
