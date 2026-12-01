# syntax=docker/dockerfile:1
# VEGA — API (NestJS + Prisma). Sem domínio público: só o web chega até ela.
# Easypanel: Build Path `/`, Dockerfile `apps/api/Dockerfile` (contexto na raiz, por causa do domain).
# Sem `pnpm deploy`: a imagem mantém a estrutura do workspace para o link do @vega/domain funcionar.

FROM node:24-bookworm-slim AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable
ENV CHECKPOINT_DISABLE=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /app

# Compila o domain e a API.
FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter "@vega/api..." build

# Só as dependências de produção da API e do domain (o `prisma` fica em `dependencies`,
# para aplicar as migrações na subida). O schema vem junto porque o postinstall da API
# roda `prisma generate`.
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/api/prisma/schema.prisma apps/api/prisma/
COPY packages/domain/package.json packages/domain/
# O @vega/config é só devDependency, mas o pnpm 11 confere todos os links `workspace:*` do
# lockfile mesmo com --prod; sem o package.json dele o --frozen-lockfile falha.
COPY packages/config/package.json packages/config/
RUN pnpm install --prod --frozen-lockfile --filter "@vega/api..."

FROM base AS final
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=prod-deps /app/packages/domain/node_modules ./packages/domain/node_modules
COPY --from=build /app/packages/domain/package.json ./packages/domain/
COPY --from=build /app/packages/domain/dist ./packages/domain/dist
COPY --from=build /app/apps/api/package.json ./apps/api/
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
# CSVs da TACO, lidos só pelo seed (automático na primeira subida, ou `node dist/cli.js taco:seed`).
COPY --from=build /app/data/taco ./data/taco
WORKDIR /app/apps/api
# Como root, antes do USER: o client gerado fica dentro do node_modules.
RUN node_modules/.bin/prisma generate
USER node
ENV NODE_ENV=production \
    PORT=3000 \
    TACO_DATA_DIR=/app/data/taco
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Aplica as migrações pendentes (como vega_app) e sobe a API.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]
