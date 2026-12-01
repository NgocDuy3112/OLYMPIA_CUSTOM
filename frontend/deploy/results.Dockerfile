FROM docker.io/library/node:24-alpine AS build
WORKDIR /app

ARG VITE_GAMEPLAY_BASE_URL=

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# The apps read their cross-app links from `configs/.env` (vite `envDir` = <repo>/configs),
# which is outside this build context. In the image that path resolves to /configs, so the
# values arrive as build args instead — and a missing one fails here, not as a blank page.
RUN test -n "$VITE_GAMEPLAY_BASE_URL" || { echo "build-arg VITE_GAMEPLAY_BASE_URL is required" >&2; exit 1; }
RUN mkdir -p /configs && printf '%s\n' \
    "VITE_GAMEPLAY_BASE_URL=$VITE_GAMEPLAY_BASE_URL" > /configs/.env
RUN npm run build:results

FROM docker.io/library/caddy:2-alpine

COPY --from=build /app/apps/results/dist /srv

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
