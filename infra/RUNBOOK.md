# VEGA: runbook de produção (Easypanel)

Guia de operação do VEGA em produção, na VPS com Easypanel. Segue o modelo do `cafe-justus` (spec, D16): três serviços separados no mesmo projeto do Easypanel. O `compose.yaml` da raiz é **só para uso local**.

```
Internet ──443──▶ Traefik (Easypanel, HTTPS) ──▶ web (nginx, :8080) ──/api──▶ api (:3000) ──▶ postgres (:5432)
                  único ponto público               domínio www             sem domínio       porta não exposta
```

**Nomes usados neste documento** (troque pelos reais):

| Marcador          | O que é                                                                    | Exemplo           |
| ----------------- | -------------------------------------------------------------------------- | ----------------- |
| `<projeto>`       | nome do projeto no Easypanel                                               | `vega`            |
| `<projeto>_postgres` | nome interno do Postgres (padrão `<projeto>_<serviço>`, aba *Credentials*) | `vega_postgres` |
| `<projeto>_api`   | nome interno da API                                                        | `vega_api`        |
| `<ip-da-vps>`     | IP público da VPS                                                          | `203.0.113.10`    |

Nada de senha, IP real ou segredo neste arquivo: tudo isso fica só nas variáveis do Easypanel e no `.env` local (fora do git).

> **Este runbook é a fonte da verdade da operação.** Onde ele diverge do plano (Task 29), siga o runbook; as diferenças estão no fim, em "Diferenças em relação ao plano".

**Ordem da primeira subida** (Task 29): desligar o deploy automático (§6.1) → Postgres (§1.1) e o SQL do `vega_app` (§3) → API (§1.2) → web (§1.3) → domínio e DNS (§4) → VPS (§5) → merge e deploy (§6.2) → usuário (§6.4) → verificações (§6.5).

## 1. Serviços no Easypanel

Os três ficam no mesmo projeto. O nome interno de cada um segue o padrão `<projeto>_<serviço>`; confira sempre na aba *Credentials* (Postgres) ou no cabeçalho do serviço.

### 1.1 Postgres: *+ Service → Postgres* (template)

- **Versão 17** (a mesma major do `postgres:17` local, para o `pg_dump`/`pg_restore` funcionarem nos dois sentidos).
- Senha forte para o superusuário `postgres` (o Easypanel gera uma). Ela é só para administração; a API não usa.
- **Porta não exposta:** deixe o *Expose* desligado. O banco só é acessível pela rede interna do Easypanel.
- Logo depois de criar, rode o SQL da §3 no console.
- Na aba *Credentials*, anote o **host interno** (`<projeto>_postgres`). A `DATABASE_URL` da API é montada com ele e com o `vega_app`, **não** com a URL pronta do `postgres` que o Easypanel mostra.

### 1.2 API: *+ Service → App*

- *Source:* GitHub, o repositório, branch **`production`**.
- *Build:* Dockerfile, **Build Path `/`** (a raiz, por causa do pacote `domain`) e arquivo **`apps/api/Dockerfile`**.
- *Environment:* as variáveis da §2.1. **`PORT=3000` é obrigatória:** o Easypanel injeta `PORT=80` em todo *App*, e sem ela a API escuta na 80 e o web não a encontra (`ECONNREFUSED`).
- **Sem domínio e sem porta publicada.** A API só é alcançada pelo web, pela rede interna.
- A imagem roda como `node` (sem root), aplica as migrações na subida (`prisma migrate deploy`) e, no banco vazio, carrega a TACO sozinha. Tem `HEALTHCHECK` em `/api/v1/health`.

### 1.3 Web: o serviço *App* que já existe

O serviço web atual (protótipo) é reaproveitado e passa a usar o novo build.

- *Source:* o mesmo repositório, branch **`production`**.
- *Build:* Dockerfile, **Build Path `/`** e arquivo **`apps/web/Dockerfile`**.
- *Environment:* `API_UPSTREAM=<projeto>_api:3000` (§2.2).
- *Domains:* `www.oappvega.com.br` → porta **8080**, HTTPS ligado. O apex `oappvega.com.br` redireciona para o `www` (§4).
- A imagem é o `nginx-unprivileged` na 8080 (sem root). Ele serve o PWA, faz o proxy de `/api/` para o `API_UPSTREAM` e manda os cabeçalhos de segurança (HSTS, CSP etc.). O nome da API é resolvido a cada requisição (`resolver 127.0.0.11`), então o web sobe mesmo com a API fora do ar.

Mudou uma variável? **Save** e depois **Deploy**: o container só lê variáveis novas quando é recriado.

## 2. Variáveis de cada serviço

### 2.1 API

| Variável           | Valor                                                                              | Observação                                                                        |
| ------------------ | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `DATABASE_URL`     | `postgresql://vega_app:<senha-vega_app>@<projeto>_postgres:5432/vega?schema=public` | com o `vega_app` (§3), nunca com o `postgres`                                     |
| `JWT_SECRET`       | saída de `openssl rand -base64 48`                                                  | mínimo 32 caracteres; a API não sobe com menos                                    |
| `GEMINI_API_KEY`   | chave da Gemini Developer API (só no servidor)                                      | plano pago, modelo `gemini-3.5-flash-lite` com Google Search. Ausente: a pesquisa responde 500 e não consome a cota diária |
| `COOKIE_SECURE`    | `true`                                                                             | o cookie de refresh só vai por HTTPS                                              |
| `PORT`             | `3000`                                                                             | **obrigatória** (o Easypanel injeta `PORT=80`)                                    |
| `APP_ORIGIN`       | `https://www.oappvega.com.br`                                                      | obrigatória em produção; o `Origin` do refresh/logout precisa ser exatamente este |
| `NODE_ENV`         | `production`                                                                       | erro inesperado vira "Erro interno", sem stack trace                              |
| `TRUST_PROXY_HOPS` | `2`                                                                                | Traefik + nginx: com isso o limite de tentativas vê o IP real                     |

O `TACO_DATA_DIR` já vem certo na imagem (`/app/data/taco`); não defina.

### 2.2 Web

| Variável       | Valor                  | Observação                                            |
| -------------- | ---------------------- | ----------------------------------------------------- |
| `API_UPSTREAM` | `<projeto>_api:3000`   | `host:porta` interno da API, **sem** `http://`        |

### 2.3 Postgres

Só o que o template pede (senha do `postgres`). O `vega_app` é criado à mão (§3).

### 2.4 Como gerar os segredos

```sh
openssl rand -hex 32      # senha do vega_app: só letras e números, porque entra na DATABASE_URL
openssl rand -base64 48   # JWT_SECRET (64 caracteres)
```

Os segredos ficam **só** nas variáveis do Easypanel (e num gerenciador de senhas). Nunca em commit, issue ou chat. Gere valores diferentes dos do `.env` local.

## 3. Usuário do banco `vega_app` (uma vez)

A API conecta com um usuário próprio, **dono do banco `vega` e sem superusuário** (spec, D17). As extensões `citext`, `unaccent` e `pg_trgm` são *trusted*: a primeira migração as cria como dona do banco, sem precisar de superusuário.

No Easypanel, serviço Postgres → *Console*:

```sh
psql -U postgres
```

```sql
CREATE ROLE vega_app LOGIN;
\password vega_app
CREATE DATABASE vega OWNER vega_app;
```

O `\password` pede a senha sem mostrá-la e não a grava no histórico do `psql` (cole a saída de `openssl rand -hex 32`, a mesma da `DATABASE_URL`). É o mesmo resultado do `CREATE ROLE vega_app LOGIN PASSWORD '…'` do spec (D17), sem a senha em texto no `~/.psql_history`.

Confira com `\du vega_app` (sem `Superuser`) e `\l vega` (dono `vega_app`). Saia com `\q`.

Localmente, o `infra/postgres/init/01-vega-app.sh` faz o mesmo na primeira subida do volume.

## 4. Domínio e DNS

- O app responde em **`https://www.oappvega.com.br`**. O domínio sem `www` (`oappvega.com.br`) **redireciona** para ele (301 ou 308).
- No DNS: registro **A** de `oappvega.com.br` e registro **A** de `www.oappvega.com.br`, os dois para `<ip-da-vps>`.
- No serviço web, aba *Domains*: `www.oappvega.com.br`, porta 8080, HTTPS ligado (o Traefik emite o certificado do Let's Encrypt e redireciona HTTP para HTTPS). Para o apex, adicione `oappvega.com.br` com HTTPS e uma regra de redirecionamento para `https://www.oappvega.com.br` (*Redirects* do serviço no Easypanel).
- O `APP_ORIGIN` da API é o `www`. Quem usar o app pelo apex sem o redirecionamento recebe 403 no refresh (§7).

Conferir:

```sh
curl -sI https://oappvega.com.br | head -n 3        # 301/308 e "location: https://www.oappvega.com.br/"
curl -sI https://www.oappvega.com.br                # strict-transport-security, content-security-policy, ...
```

## 5. Endurecimento da VPS

**O que o Easypanel já faz:** instala o Docker, roda o Traefik nas portas 80 e 443, emite e renova os certificados HTTPS e redireciona HTTP para HTTPS. **O que ele não faz:** SSH, firewall e atualizações do sistema. Isso é com o dono, uma vez.

### 5.1 SSH só com chave

1. Confirme que a sua chave entra: `ssh -i ~/.ssh/<chave> <usuário>@<ip-da-vps>`. **Mantenha essa sessão aberta** até o passo 4.
2. Na VPS, grave a configuração num arquivo **`00-`**. O sshd usa o **primeiro** valor que lê de cada opção, e os arquivos de `sshd_config.d/` são lidos em ordem alfabética. Um `99-vega.conf` perderia para o `50-cloud-init.conf` (`PasswordAuthentication yes`) que muitas imagens trazem, e a senha continuaria aceita sem nenhum aviso.
   ```sh
   ls /etc/ssh/sshd_config.d/        # veja o que já existe (ex.: 50-cloud-init.conf)
   sudo tee /etc/ssh/sshd_config.d/00-vega.conf >/dev/null <<'EOF'
   PasswordAuthentication no
   KbdInteractiveAuthentication no
   PermitRootLogin prohibit-password
   EOF
   sudo sshd -t && sudo systemctl reload ssh
   ```
3. Confira os valores **efetivos** (obrigatório; o `sshd -t` não mostra isso):
   ```sh
   sudo sshd -T | grep -Ei '^(passwordauthentication|kbdinteractiveauthentication|permitrootlogin) '
   # passwordauthentication no
   # kbdinteractiveauthentication no
   # permitrootlogin without-password    (é o mesmo que prohibit-password)
   ```
   Se aparecer `yes`, algum arquivo lido antes do `00-vega.conf` (ou o próprio `sshd_config`, antes do `Include`) define o valor: corrija ou apague a linha nele e repita.
4. Do seu computador, numa **segunda** sessão, com a primeira ainda aberta:
   ```sh
   ssh <usuário>@<ip-da-vps> true && echo "chave ok"
   ssh -o PubkeyAuthentication=no -o PreferredAuthentications=password <usuário>@<ip-da-vps>   # tem de recusar: Permission denied (publickey)
   ```
   Só feche a primeira sessão depois que as duas linhas derem o resultado esperado. Se a chave falhar, desfaça pela sessão aberta (`sudo rm /etc/ssh/sshd_config.d/00-vega.conf && sudo systemctl reload ssh`).

`prohibit-password` deixa o root entrar só com chave. Se preferir um usuário próprio (ex.: `deploy`, no grupo `docker` para o `pnpm db:pull-prod`), troque para `PermitRootLogin no` depois de testar o acesso com ele, repetindo os passos 3 e 4.

### 5.2 Firewall: só 22, 80 e 443

```sh
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

**Atenção:** portas publicadas pelo Docker passam por fora do `ufw`. Por isso a regra principal é **não publicar portas**: Postgres sem *Expose*, API sem *Ports* nem domínio.

#### Conferir que API e Postgres não estão publicados

O Easypanel roda cada serviço como serviço do Docker Swarm. Na VPS:

```sh
docker service ls --format '{{.Name}}  {{.Ports}}'                      # só o Traefik (80/443) e o painel (3000)
docker service inspect <projeto>_api      --format '{{json .Endpoint.Ports}}'   # null ou []
docker service inspect <projeto>_postgres --format '{{json .Endpoint.Ports}}'   # null ou []
```

Qualquer coisa diferente de `null`/`[]` nas duas últimas linhas é porta publicada: tire o *Expose* (Postgres) ou a porta (API) no Easypanel e faça *Deploy*. Esta é a verificação de que a API não está exposta; o `nc` na 3000 **não** testa a API, porque a 3000 da VPS é do painel do Easypanel.

#### Fechar o painel do Easypanel (porta 3000), nesta ordem

O painel escuta na porta 3000 da VPS, publicado pelo Docker (o `ufw` não o bloqueia). Quem entra no painel vê as variáveis e o banco. Siga a ordem, para não ficar trancado do lado de fora:

1. **Conta:** senha forte e **dois fatores** ligados na sua conta do Easypanel.
2. **Domínio do painel:** nas configurações do Easypanel, dê ao painel um domínio próprio com HTTPS (ex.: `painel.oappvega.com.br`, com registro A para `<ip-da-vps>`). **Abra o painel por esse domínio e faça login** antes de seguir. Daqui em diante, use só ele.
3. **Bloquear a 3000 de fora:**
   - **Preferido: firewall do provedor** (no painel da hospedagem, fora da VPS): libere só 22, 80 e 443 de entrada e bloqueie o resto, incluindo a 3000. Não depende do Docker nem do iptables e sobrevive a reinícios e atualizações.
   - **Sem firewall no provedor:** regra na cadeia `DOCKER-USER`, que o Docker consulta antes das próprias regras. Descubra a interface pública (`ip route show default`, o nome depois de `dev`, ex.: `eth0`) e rode:
     ```sh
     sudo iptables -I DOCKER-USER -i <interface> -p tcp -m conntrack --ctorigdstport 3000 -j DROP
     sudo apt install -y iptables-persistent      # na instalação, responda "Yes" para salvar as regras atuais
     sudo netfilter-persistent save               # salve de novo depois de qualquer mudança
     ```
     **Teste antes de confiar:** confira com o `nc` abaixo, reinicie a VPS (`sudo reboot`) e confira de novo. Se a 3000 voltar a responder depois do reinício, a regra não persistiu; use o firewall do provedor.
4. **Conferir de fora da VPS** (do seu computador):
   ```sh
   nc -zv -w 5 <ip-da-vps> 3000      # tem de falhar (timeout ou recusado)
   ```
   e o painel continua abrindo pelo domínio do passo 2.

**Se ficar trancado fora do painel** (domínio do painel quebrado e 3000 fechada), o SSH continua funcionando. Abra um túnel e use o painel pelo seu computador:

```sh
ssh -L 3000:localhost:3000 <usuário>@<ip-da-vps>
# no navegador: http://localhost:3000
```

Corrija o domínio do painel por lá. Em último caso, desfaça o bloqueio: no firewall do provedor, ou na VPS com `sudo iptables -D DOCKER-USER -i <interface> -p tcp -m conntrack --ctorigdstport 3000 -j DROP && sudo netfilter-persistent save`.

### 5.3 Atualizações de segurança automáticas

```sh
sudo apt update && sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades    # responda "Yes"
```

## 6. Deploy

### 6.1 Deploy automático desligado até estar pronto

Antes de mexer em qualquer coisa, no serviço web atual (e na API, quando criada), confira o *Auto Deploy* e **desligue-o**. Na v1 ele permanece desligado: cada publicação é um *Deploy* manual neste painel. Religar o Auto Deploy, o GitHub Actions e o Renovate fica para a v2 (decisão do dono em 2026-12-05). Não há deploy pela CI na v1.

### 6.2 Ordem: banco → API → web

1. Se o deploy traz **migração nova**, faça antes a cópia manual do banco (§8).
2. Merge do PR em `production`.
3. **API:** *Deploy*. Nos logs, confira:
   - as migrações: `All migrations have been successfully applied.` (ou `No pending migrations to apply.`);
   - na primeira subida, a TACO: `TACO: 597 alimentos carregados`;
   - a API no ar: `Nest application successfully started`.
4. **Web:** *Deploy*.
5. Rode as verificações (§6.5).

O Postgres não precisa de deploy: é criado uma vez e segue ligado.

### 6.3 Versão no ar

```sh
curl -fsS https://www.oappvega.com.br/api/v1/health
# {"status":"ok","version":"1.1.0"}
```

O `version` é o do `apps/api/package.json`. A versão do web aparece na tela "Sobre" do app.

### 6.4 Criar o usuário

No Easypanel, serviço API → *Console* (a pasta já é `/app/apps/api`):

```sh
node dist/cli.js user:create --email <e-mail do dono> --name "<nome do dono>"
```

A senha é pedida no terminal, com máscara (mínimo 8 caracteres). Para passar a senha pela entrada padrão sem deixá-la no histórico do shell, rode **no `bash`** (o `sh` da imagem é o `dash`, que não tem `read -s`; digite `bash` antes):

```sh
read -rs VEGA_PW && printf '%s' "$VEGA_PW" | node dist/cli.js user:create --email <e-mail> --name "<nome>" --password-stdin; unset VEGA_PW
```

Para recarregar a TACO depois de corrigir o `emoji.csv`: `node dist/cli.js taco:seed`, no mesmo console.

### 6.5 Verificações de produção

```sh
curl -fsS https://www.oappvega.com.br/api/v1/health             # {"status":"ok","version":"<versão>"}
curl -sI https://oappvega.com.br | head -n 3                     # 301/308 para o www
curl -sI https://www.oappvega.com.br                             # cabeçalhos de segurança
curl -s -o /dev/null -w '%{http_code}\n' https://www.oappvega.com.br/api/v1/me   # 401
nc -zv -w 5 <ip-da-vps> 5432                                     # de fora da VPS: tem de falhar
nc -zv -w 5 <ip-da-vps> 3000                                     # de fora da VPS: tem de falhar (painel fechado, §5.2)
```

Na VPS, a verificação de que a **API** não está publicada é a do §5.2 (`docker service inspect <projeto>_api --format '{{json .Endpoint.Ports}}'` → `null` ou `[]`).

## 7. Diagnóstico rápido

**Web → API** (serviço web → *Console*; a imagem é Alpine, com `wget`):

```sh
echo "$API_UPSTREAM"
wget -qO- "http://$API_UPSTREAM/api/v1/health"
```

**API → Postgres** (serviço API → *Console*):

```sh
node -e "const u=new URL(process.env.DATABASE_URL);require('net').connect(+u.port||5432,u.hostname).on('connect',function(){console.log('ok:',u.hostname);this.end()}).on('error',e=>console.log('ERRO:',e.code))"
```

| Sintoma                                                                                   | Causa provável                                                                                                   | O que fazer                                                                                                                                       |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENOTFOUND` (no `wget`: `bad address`; no nginx: `could not be resolved`; no Prisma: `P1001`) | nome interno errado no `API_UPSTREAM` ou na `DATABASE_URL`, ou o serviço não foi reimplantado depois da mudança | conferir o `<projeto>_<serviço>` no Easypanel; *Save* e *Deploy* no serviço que mudou                                                             |
| `ECONNREFUSED` (no `wget`: `Connection refused`; 502 em `/api`)                           | porta errada ou serviço fora do ar                                                                               | API: falta `PORT=3000` (escuta na 80) ou ela caiu (ver logs). Postgres: porta diferente de 5432 ou serviço parado                                  |
| 403 em `/api/v1/auth/refresh` ou `/logout` ("Origem da requisição não permitida")          | `APP_ORIGIN` diferente da origem que o navegador manda                                                           | `APP_ORIGIN=https://www.oappvega.com.br` exato (com `https`, com `www`); conferir o redirecionamento do apex (§4)                                  |
| Login funciona, mas a sessão some ao recarregar (cookie de refresh não fica salvo)        | `COOKIE_SECURE=true` com o app aberto por `http://`, ou o app aberto fora do `www`                               | abrir sempre por `https://www.oappvega.com.br`; HTTPS ligado no domínio. Em produção, nunca `COOKIE_SECURE=false`                                  |
| 429 "Muitas tentativas" para todo mundo, ou o limite de login não pega quem erra          | `TRUST_PROXY_HOPS` errado: com menos de 2 a API vê o IP do proxy; com mais, aceita `X-Forwarded-For` forjado      | `TRUST_PROXY_HOPS=2` (Traefik + nginx)                                                                                                            |
| API não sobe: `Configuração inválida`                                                     | variável faltando ou fora da regra (ex.: `JWT_SECRET` com menos de 32, `APP_ORIGIN` ausente)                     | ler a mensagem no log, corrigir a variável, *Save* e *Deploy*                                                                                     |
| Migração falha: `permission denied` / `must be owner of ...` / `permission denied to create extension` | a `DATABASE_URL` não usa o `vega_app`, ou o banco `vega` não é dele                                   | no console do Postgres: `\l vega` deve mostrar dono `vega_app`; se não, `ALTER DATABASE vega OWNER TO vega_app;`. A `DATABASE_URL` sempre com `vega_app` |
| Migração falha: `P3009` (migração anterior falhou)                                         | uma migração ficou marcada como falha no `_prisma_migrations`                                                    | corrigir a causa; restaurar a cópia da §8 ou marcar com `node_modules/.bin/prisma migrate resolve --rolled-back <migração>` e fazer *Deploy* de novo |

## 8. Cópia manual do banco (sem backup automático)

> **Não há backup automático na v1** (spec, D11 e R2). É um risco aceito pelo dono: uma migração com erro, um comando errado ou a perda do disco da VPS apagam o diário sem volta. A mitigação é esta cópia manual, **obrigatória antes de todo deploy que traz migração nova**.

### 8.1 Configuração (uma vez, no `.env` da raiz, fora do git)

```sh
PROD_SSH=<usuário>@<ip-da-vps>        # ou um Host do ~/.ssh/config
PROD_DB_SERVICE=<projeto>_postgres
# PROD_DB_USER=postgres               # opcional: superusuário do Postgres de produção
```

O usuário do SSH precisa poder rodar `docker` na VPS.

### 8.2 Antes de um deploy

**Rode `pnpm db:pull-prod` antes de todo deploy** (é barato). Antes de um deploy com migração nova, é **obrigatório**.

```sh
pnpm db:pull-prod
```

Para saber se o deploy traz migração, compare `production` com o branch do PR (não com o `HEAD`, que pode ser outro branch):

```sh
git fetch origin && git diff --name-only origin/production...origin/<branch-do-pr> -- apps/api/prisma/migrations
```

O script roda o `pg_dump` **dentro da VPS** (via SSH, no container do Postgres; a porta nunca é exposta), no formato custom, e grava `backups/vega-prod-<data-hora>.dump` (pasta fora do git, arquivo só legível por você). Se falhar no meio, nenhum arquivo parcial fica. Produção só é lida. Confira o tamanho impresso e só então faça o deploy. Para ver o que a cópia tem sem mexer no banco local: `pg_restore -l backups/vega-prod-<data-hora>.dump | grep 'TABLE DATA'` (precisa do `pg_restore` 17 instalado; ou use o §8.3).

### 8.3 Usar a cópia localmente

```sh
pnpm db:pull-prod --restore-local          # pede para digitar "vega"
pnpm db:pull-prod --restore-local --yes    # sem pergunta
```

Substitui **só** o banco local `vega` do serviço `postgres` do `compose.yaml` (o do `pnpm db:up`): recria o banco com dono `vega_app` e restaura como `vega_app`. O script recusa rodar se o Docker não for o desta máquina (`DOCKER_HOST` ou contexto remoto) ou se o container não for o do `compose.yaml` deste repositório. O login local passa a ser o mesmo de produção. **Nunca** aponte a `DATABASE_URL` local para produção.

### 8.4 Restaurar em produção (manual, só em emergência)

1. Se o banco de produção ainda responde, faça antes uma cópia do estado atual (`pnpm db:pull-prod`).
2. No Easypanel, **pare a API** (*Stop*), para ninguém gravar durante a restauração.
3. Envie a cópia para a VPS:
   ```sh
   scp backups/vega-prod-<data-hora>.dump <usuário>@<ip-da-vps>:/tmp/vega.dump
   ```
4. Na VPS:
   ```sh
   c=$(docker ps -q -f label=com.docker.swarm.service.name=<projeto>_postgres -f status=running | head -n1)
   docker exec "$c" psql -v ON_ERROR_STOP=1 -U postgres -d postgres \
     -c 'DROP DATABASE IF EXISTS vega WITH (FORCE);' \
     -c 'CREATE DATABASE vega OWNER vega_app;'
   docker exec -i "$c" pg_restore -U postgres -d vega --no-owner --no-acl --role=vega_app --exit-on-error < /tmp/vega.dump
   rm -f /tmp/vega.dump
   ```
5. No Easypanel, **inicie a API** e confira o `/api/v1/health` e o login.

## 9. Versões

- Web e API têm versões **independentes**, em semver, no `package.json` de cada um: `apps/web/package.json` e `apps/api/package.json` (spec, D6). O `v1` de `/api/v1` é a versão do contrato, não do pacote.
- A versão da API aparece **só** no `/api/v1/health`. A do web aparece na tela "Sobre".
- Para lançar: suba a versão do que mudou num commit do PR (ex.: `chore(api): versão 1.1.0`). Depois do merge em `production`, marque o commit de merge e publique a tag:
  ```sh
  git switch production && git pull --ff-only
  git tag api-v1.1.0          # e/ou web-vX.Y.Z
  git push origin api-v1.1.0
  ```
- Só ganha tag o pacote que mudou de versão.

## Diferenças em relação ao plano (Task 29)

O plano (`docs/`, fora do git) foi escrito antes deste runbook. Nestes pontos, **vale o runbook**:

1. **Step 4, senha do `vega_app`:** `openssl rand -hex 32`, não `-base64 32` (o base64 pode ter `/`, `+` e `=`, que quebram a `DATABASE_URL`). E a senha entra por `\password vega_app`, não inline no `CREATE ROLE` (§3).
2. **Step 7, SSH:** o arquivo é `/etc/ssh/sshd_config.d/00-vega.conf` (não um `99-`), com a conferência obrigatória por `sshd -T` e o teste numa segunda sessão (§5.1). "Painel do Easypanel protegido" é a sequência do §5.2: dois fatores, domínio do painel, firewall do provedor na 3000, túnel SSH para recuperar.
3. **Step 8, logs:** a API não escreve "listening". Confira `All migrations have been successfully applied.` (ou `No pending migrations to apply.`), `TACO: 597 alimentos carregados` (só na primeira subida) e `Nest application successfully started` (§6.2).
4. **Step 9, usuário:** o nome vai entre aspas (`--name "<nome do dono>"`); sem aspas, um nome com espaço chega cortado (§6.4).
5. **Step 10, portas:** `nc -zv <ip> 3000` não testa a API (a 3000 é do painel do Easypanel). A API é conferida com `docker service inspect <projeto>_api --format '{{json .Endpoint.Ports}}'` (vazio); o `nc` na 3000 só confirma o painel fechado, depois do §5.2. O `nc` na 5432 continua.
6. **Step 11.5, cópia:** o `pnpm db:pull-prod` precisa de `PROD_SSH` e `PROD_DB_SERVICE` no `.env` da raiz e de um usuário SSH que rode `docker` na VPS (§8.1). Sem `--restore-local`, ele só mostra o tamanho: para conferir os registros, use `pnpm db:pull-prod --restore-local` (substitui o banco local de desenvolvimento) ou `pg_restore -l` no arquivo (§8.2).
7. **Spec, §11.1 item 10:** onde diz "runbook da Task 23", leia este arquivo (Task 28).

## Histórico de produção

| Data | Evento                                   | Versões                         |
| ---- | ---------------------------------------- | ------------------------------- |
|      | Primeira subida da v1 (Task 29, Step 12) | `web-v1.0.0`, `api-v1.0.0`       |
