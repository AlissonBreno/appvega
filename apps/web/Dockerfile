# syntax=docker/dockerfile:1
# VEGA — WEB (PWA estático no nginx). O único serviço com domínio público.
# Easypanel: Build Path `/`, Dockerfile `apps/web/Dockerfile`, porta 8080,
# API_UPSTREAM=<nome interno da api>:3000.

FROM node:24-bookworm-slim AS build
RUN corepack enable
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --filter "@vega/web..."
RUN pnpm --filter "@vega/web..." build

FROM nginxinc/nginx-unprivileged:1.28-alpine
# O entrypoint da imagem aplica o envsubst no template (${API_UPSTREAM}) e grava em conf.d/.
COPY apps/web/nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY apps/web/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
