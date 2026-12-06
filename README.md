# VEGA

Monorepo pnpm da v1 do VEGA.

## Estrutura

- `apps/api`: API NestJS (a criar)
- `apps/web`: aplicação web React (a criar)
- `packages/domain`: regras de domínio compartilhadas (a criar)
- `packages/config`: configurações compartilhadas de TypeScript, ESLint e Prettier

O protótipo antigo não faz parte deste repositório. Ele permanece só na tag `prototipo-v0`.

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
docker compose exec -T api node dist/cli.js user:create --email voce@exemplo.com --name "Seu nome" --password-stdin
# digite a senha, Enter e Ctrl+D (assim ela não fica no histórico do shell)
```

### b) Desenvolvimento, com hot reload

```sh
pnpm db:up   # só o Postgres, em 127.0.0.1:5432
pnpm dev     # API (porta 3000, aplica as migrações e recarrega) + web (Vite, http://localhost:5173)
pnpm --filter @vega/api user:create --email voce@exemplo.com --name "Seu nome" --password-stdin
# digite a senha, Enter e Ctrl+D (assim ela não fica no histórico do shell)
```

Abra http://localhost:5173: o Vite encaminha `/api` para a API (`VITE_API_PROXY_TARGET`). Na
primeira subida a API carrega a tabela TACO sozinha. No `user:create`, os argumentos vão direto,
sem `--` (o pnpm repassaria o `--` para a CLI). Sem `--password-stdin`, a senha é pedida no
terminal. Para ler de um script sem deixar a senha no histórico, use `read -s -r SENHA` e
`<<< "$SENHA"`.

### No navegador e no celular

Os dois usam a stack Docker (`pnpm stack`), com a mesma conta criada pelo `user:create`.

- Neste computador, abra http://localhost:8080.
- No celular, na mesma rede Wi-Fi, abra `http://<ip-deste-computador>:8080`. Dá para instalar o PWA a partir dessa página.

O `pnpm dev` atende o navegador deste computador em http://localhost:5173. A porta 5173 não fica publicada na rede.

Antes de subir a stack, grave no `.env` o endereço que o celular vai usar. O refresh e o logout só aceitam as origens dessa lista:

```sh
ipconfig getifaddr en0   # no Mac, en0 é o Wi-Fi
```

```sh
APP_ORIGINS=http://localhost:8080,http://192.168.0.2:8080
```

Troque `192.168.0.2` pelo IP que o comando mostrou. Separe as URLs por vírgula. `http://localhost:8080` precisa continuar na lista para o navegador deste computador.

A API lê `APP_ORIGINS` na subida. Se a stack já estiver no ar, recrie o container dela depois de editar o `.env`:

```sh
docker compose --profile app up -d --no-deps --force-recreate api
```

O Postgres continua só em `127.0.0.1:5432`. Se o celular não abrir a página, o firewall do macOS pode estar barrando o Docker: permita conexões de entrada para ele.

Notas do modo dev:

- Rodar o `user:create` com o `pnpm dev` ligado recompila o `dist` da API e pode reiniciá-la uma vez.
- Mudanças em `packages/domain` exigem reiniciar o `pnpm dev` (a web lê o código-fonte, a API não).
- A porta 5173 é fixa (o `APP_ORIGIN` depende dela). Se estiver ocupada, o Vite para com erro:
  libere a porta e suba de novo.
