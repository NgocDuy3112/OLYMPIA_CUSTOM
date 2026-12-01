FROM docker.io/library/node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build:audience

FROM docker.io/library/caddy:2-alpine

COPY --from=build /app/apps/audience/dist /srv

# The edge proxy owns TLS and routing (see the host blocks in the deploy notes), so this
# container is only a static file server for one SPA. The config is written here instead of
# being copied from the repo: four identical files bought nothing, and a missing
# deploy/Caddyfile used to break every build.
RUN printf '%s\n' \
    ':8080 {' \
    '  root * /srv' \
    '  encode zstd gzip' \
    '  try_files {path} /index.html' \
    '  file_server' \
    '  header /assets/* Cache-Control "public, max-age=31536000, immutable"' \
    '}' > /etc/caddy/Caddyfile

EXPOSE 8080
