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

## Rodar localmente

Tudo lê o `.env` da raiz. Comece por ele:

```sh
cp .env.example .env
openssl rand -hex 24   # POSTGRES_PASSWORD
openssl rand -hex 24   # VEGA_APP_PASSWORD (também no lugar de <VEGA_APP_PASSWORD> no DATABASE_URL)
openssl rand -hex 32   # JWT_SECRET
```

Use só letras e números nas senhas: elas entram no `DATABASE_URL`. O usuário `vega_app` e o banco
`vega` são criados pelo script de init do Postgres, que só roda com o volume vazio. Se o volume é
de antes do script (ou o init falhou), recrie-o com `docker compose down -v`. Isso **apaga os
dados locais**.

### a) Stack em Docker, igual à produção

```sh
pnpm stack   # http://localhost:8080 (WEB_PORT)
docker compose exec -T api node dist/cli.js user:create --email voce@exemplo.com --name "Seu nome" --password-stdin <<< 'sua-senha'
```

### b) Desenvolvimento, com hot reload

```sh
pnpm db:up   # só o Postgres, em 127.0.0.1:5432
pnpm dev     # API (porta 3000, aplica as migrações e recarrega) + web (Vite, http://localhost:5173)
pnpm --filter @vega/api user:create --email voce@exemplo.com --name "Seu nome" --password-stdin <<< 'sua-senha'
```

Abra http://localhost:5173: o Vite encaminha `/api` para a API (`VITE_API_PROXY_TARGET`). Na
primeira subida a API carrega a tabela TACO sozinha. No `user:create`, os argumentos vão direto,
sem `--` (o pnpm repassaria o `--` para a CLI). Sem `--password-stdin`, a senha é pedida no
terminal.
