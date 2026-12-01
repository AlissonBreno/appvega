# VEGA

Monorepo pnpm da v1 do VEGA.

## Estrutura

- `apps/api`: API NestJS (a criar)
- `apps/web`: aplicação web React (a criar)
- `packages/domain`: regras de domínio compartilhadas (a criar)
- `packages/config`: configurações compartilhadas de TypeScript, ESLint e Prettier
- `deprecated/`: protótipo antigo (ignorado pelo git; preservado na tag `prototipo-v0`)

## Comandos

```sh
corepack enable
pnpm install
pnpm lint && pnpm typecheck && pnpm test
pnpm db:up   # sobe o Postgres
pnpm stack   # sobe a stack completa
```

Copie `.env.example` para `.env` e preencha os valores.
