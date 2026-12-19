# arch-web image: the built SPA on non-root nginx (8080). One image serves every environment:
# /config.json is written from API_BASE_URL, OIDC_AUTHORITY and OIDC_CLIENT_ID at start.
# [SPEC-operations-06] [ADR-0009] [ADR-0013]

FROM node:26-alpine AS build
WORKDIR /src
# Node 25+ images no longer bundle corepack; it installs pnpm at package.json's packageManager.
RUN npm install -g --silent corepack && corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# No VITE_* values: the image holds no environment's config.
RUN pnpm run build

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --chmod=0755 docker/entrypoint.d/40-arch-config.sh /docker-entrypoint.d/40-arch-config.sh
COPY --from=build /src/dist /usr/share/nginx/html
# Runtime config directory, owned by the nginx user; with a read-only root filesystem mount a
# writable volume at /tmp.
RUN mkdir -p /tmp/arch-web
USER 101
EXPOSE 8080
