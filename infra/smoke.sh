#!/usr/bin/env bash
# Smoke test da stack local igual à produção (perfil `app` do compose.yaml).
#
# Sobe tudo num projeto descartável (`vega-smoke`), com volume novo e um .env de teste gerado
# na hora (segredos aleatórios, fora do repositório), confere as garantias de segurança e
# derruba tudo no fim, mesmo se falhar. Não mexe na stack de desenvolvimento (projeto `vega`).
#
# Uso: bash infra/smoke.sh   (SMOKE_WEB_PORT muda a porta local do web; padrão 18080)
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT=vega-smoke
WEB_PORT="${SMOKE_WEB_PORT:-18080}"
BASE="http://127.0.0.1:${WEB_PORT}"

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/vega-smoke.XXXXXX")"
ENV_FILE="${TMP_DIR}/smoke.env"
OVERRIDE_FILE="${TMP_DIR}/smoke.override.yaml"

# Variáveis exportadas no shell de quem roda teriam prioridade sobre o --env-file na
# interpolação do compose; por isso saem do ambiente.
SMOKE_VARS=(POSTGRES_USER POSTGRES_PASSWORD POSTGRES_DB VEGA_APP_PASSWORD JWT_SECRET WEB_PORT)
compose_with() { # compose_with <env-file> <args...>
  local env_file="$1" unset_args=() var
  shift
  for var in "${SMOKE_VARS[@]}"; do unset_args+=(-u "$var"); done
  env "${unset_args[@]}" docker compose -p "$PROJECT" --env-file "$env_file" \
    -f "${REPO_ROOT}/compose.yaml" -f "$OVERRIDE_FILE" --profile app "$@"
}
compose() { compose_with "$ENV_FILE" "$@"; }

cleanup() {
  local code=$?
  # --rmi local: apaga as imagens vega-smoke-* (o cache de build do BuildKit continua).
  compose down -v --remove-orphans --rmi local >/dev/null 2>&1 || true
  rm -rf "$TMP_DIR"
  exit "$code"
}
trap cleanup EXIT

rand() { openssl rand -hex "$1"; }

SMOKE_EMAIL="smoke@example.com"
SMOKE_PASSWORD="$(rand 16)"

umask 077
cat >"$ENV_FILE" <<ENV
POSTGRES_USER=smoke_admin
POSTGRES_PASSWORD=$(rand 24)
VEGA_APP_PASSWORD=$(rand 24)
JWT_SECRET=$(rand 32)
WEB_PORT=${WEB_PORT}
ENV

# Só para o smoke: o Postgres de desenvolvimento publica 127.0.0.1:5432 (para o `pnpm dev`).
# Aqui ele fica só na rede interna, como em produção, e não disputa a porta com a stack de dev.
cat >"$OVERRIDE_FILE" <<'YAML'
services:
  postgres:
    ports: !reset []
YAML

FAILURES=0
ok() { printf 'OK   %s\n' "$1"; }
fail() {
  printf 'FAIL %s%s\n' "$1" "${2:+ ($2)}"
  FAILURES=$((FAILURES + 1))
}
check() { # check <descrição> <comando...>
  local name="$1"
  shift
  if "$@"; then ok "$name"; else fail "$name"; fi
}

CSP="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'"
SECURITY_HEADERS=(
  "Strict-Transport-Security|max-age=31536000"
  "Content-Security-Policy|${CSP}"
  "X-Content-Type-Options|nosniff"
  "Referrer-Policy|strict-origin-when-cross-origin"
  "Permissions-Policy|camera=(), microphone=(), geolocation=()"
)

headers_of() { curl -sS -o /dev/null -D - "${BASE}$1" | tr -d '\r'; }

# Valores de um cabeçalho (um por linha), sem diferenciar maiúsculas no nome.
header_values() { # header_values <headers> <nome>
  printf '%s\n' "$1" | awk -v name="$2" -F': ' 'tolower($1) == tolower(name) { sub(/^[^:]*: /, ""); print }'
}

# Exatamente uma ocorrência do cabeçalho, com o valor exato.
header_is() { # header_is <headers> <nome> <valor>
  local values
  values="$(header_values "$1" "$2")"
  [[ "$values" == "$3" ]]
}

check_security_headers() { # check_security_headers <caminho>
  local path="$1" headers entry name value
  headers="$(headers_of "$path")" || {
    fail "cabeçalhos de segurança em ${path}" "requisição falhou"
    return
  }
  for entry in "${SECURITY_HEADERS[@]}"; do
    name="${entry%%|*}"
    value="${entry#*|}"
    if header_is "$headers" "$name" "$value"; then
      ok "${name} em ${path}"
    else
      fail "${name} em ${path}" "recebido: $(header_values "$headers" "$name" | paste -sd '§' -)"
    fi
  done
}

check_cache_control() { # check_cache_control <caminho> <valor>
  local headers
  headers="$(headers_of "$1")" || true
  if header_is "$headers" "Cache-Control" "$2"; then
    ok "Cache-Control: $2 em $1"
  else
    fail "Cache-Control: $2 em $1" "recebido: $(header_values "$headers" "Cache-Control" | paste -sd '§' -)"
  fi
}

status_of() { curl -sS -o /dev/null -w '%{http_code}' "${BASE}$1" || true; }

# --- Pré-checagem: sem VEGA_APP_PASSWORD o compose recusa subir o Postgres --------------------
# (senão o init abortaria depois do initdb e o restart deixaria um banco sem vega_app).
grep -v '^VEGA_APP_PASSWORD=' "$ENV_FILE" >"${TMP_DIR}/no-app-password.env"
if compose_with "${TMP_DIR}/no-app-password.env" config -q >/dev/null 2>&1; then
  fail "compose recusa subir sem VEGA_APP_PASSWORD"
else
  ok "compose recusa subir sem VEGA_APP_PASSWORD"
fi
# Sem perfil e sem override: como o `pnpm db:up`. O compose tem que falhar citando a variável.
DEV_CONFIG="$(env -u VEGA_APP_PASSWORD docker compose -p "$PROJECT" --env-file "${TMP_DIR}/no-app-password.env" \
  -f "${REPO_ROOT}/compose.yaml" config -q 2>&1 && echo 'config aceita' || true)"
if [[ "$DEV_CONFIG" == *"required variable VEGA_APP_PASSWORD"* && "$DEV_CONFIG" != *"config aceita"* ]]; then
  ok "uso de dev (só postgres) avisa que falta VEGA_APP_PASSWORD"
else
  fail "uso de dev (só postgres) avisa que falta VEGA_APP_PASSWORD"
fi

# --- Subida -----------------------------------------------------------------------------------
echo "Subindo a stack ${PROJECT} em ${BASE} (pode demorar no primeiro build)..."
if ! compose up -d --build --wait --wait-timeout 300 >"${TMP_DIR}/up.log" 2>&1; then
  fail "stack sobe e fica saudável"
  tail -n 40 "${TMP_DIR}/up.log" || true
  compose ps -a || true
  compose logs --no-color --tail 60 || true
  exit 1
fi
ok "stack sobe e fica saudável"

# --- Health -----------------------------------------------------------------------------------
API_VERSION="$(jq -r .version "${REPO_ROOT}/apps/api/package.json")"
HEALTH="$(curl -sS "${BASE}/api/v1/health" || true)"
if [[ "$(jq -r '.status + "|" + .version' <<<"$HEALTH" 2>/dev/null)" == "ok|${API_VERSION}" ]]; then
  ok "health via nginx devolve ok e a versão ${API_VERSION}"
else
  fail "health via nginx devolve ok e a versão ${API_VERSION}" "recebido: ${HEALTH:0:200}"
fi

# --- Web --------------------------------------------------------------------------------------
check "/ tem <title>VEGA" grep -q '<title>VEGA' <<<"$(curl -sS "${BASE}/" || true)"
check "rota do SPA (/diario) cai no index.html" grep -q '<title>VEGA' <<<"$(curl -sS "${BASE}/diario" || true)"

for path in / /index.html /sw.js /assets/nao-existe.js /api/v1/health; do
  check_security_headers "$path"
done

SERVER="$(header_values "$(headers_of /)" Server)"
if [[ "$SERVER" == "nginx" ]]; then ok "Server sem versão do nginx"; else fail "Server sem versão do nginx" "recebido: ${SERVER}"; fi

for path in / /index.html /sw.js /registerSW.js /manifest.webmanifest; do
  check_cache_control "$path" "no-cache"
done
ASSET="$(grep -oE '/assets/[^"]+\.js' <<<"$(curl -sS "${BASE}/" || true)" | head -n 1 || true)"
if [[ -n "$ASSET" ]]; then
  check_cache_control "$ASSET" "public, max-age=31536000, immutable"
else
  fail "asset JS referenciado no index.html"
fi
CODE="$(status_of /assets/nao-existe.js)"
if [[ "$CODE" == "404" ]]; then ok "asset inexistente devolve 404"; else fail "asset inexistente devolve 404" "recebido: ${CODE}"; fi

# --- Exposição --------------------------------------------------------------------------------
# Sem porta publicada, o `docker compose port` não devolve nada (ou `:0`, no Compose 5).
port_closed() {
  local published
  published="$(compose port "$1" "$2" 2>/dev/null || true)"
  [[ -z "$published" || "$published" == ":0" ]]
}
# O compose.yaml publica 127.0.0.1:5432 para o `pnpm dev`; aqui vale o override de produção.
check "postgres:5432 sem porta publicada (com o override de produção)" port_closed postgres 5432
check "api:3000 sem porta publicada" port_closed api 3000

# --- Usuários ---------------------------------------------------------------------------------
for service in api web; do
  WHO="$(compose exec -T "$service" whoami 2>/dev/null | tr -d '\r' || true)"
  if [[ -n "$WHO" && "$WHO" != "root" ]]; then ok "${service} roda sem root (${WHO})"; else fail "${service} roda sem root" "whoami: ${WHO:-vazio}"; fi
done

# shellcheck disable=SC2016 # expandidos de propósito dentro do container
psql_admin() { compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d vega -tAc "$1"' sh "$1" | tr -d '\r'; }
ROLSUPER="$(psql_admin "SELECT rolsuper FROM pg_roles WHERE rolname = 'vega_app'" || true)"
if [[ "$ROLSUPER" == "f" ]]; then ok "vega_app não é superusuário"; else fail "vega_app não é superusuário" "rolsuper: ${ROLSUPER:-vazio}"; fi
OWNER="$(psql_admin "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = 'vega'" || true)"
if [[ "$OWNER" == "vega_app" ]]; then ok "banco vega pertence ao vega_app"; else fail "banco vega pertence ao vega_app" "dono: ${OWNER:-vazio}"; fi
TACO="$(psql_admin "SELECT count(*) FROM foods WHERE source = 'taco'" || true)"
# Seed automático na primeira subida (D9). A contagem exata (593) é coberta pelos testes da API.
if [[ "$TACO" =~ ^[0-9]+$ ]] && ((TACO > 0)); then ok "seed da TACO na subida (${TACO} alimentos)"; else fail "seed da TACO na subida" "recebido: ${TACO:-vazio}"; fi

# --- CLI e argon2 -----------------------------------------------------------------------------
if printf '%s\n' "$SMOKE_PASSWORD" |
  compose exec -T api node dist/cli.js user:create --email "$SMOKE_EMAIL" --name Smoke --password-stdin \
    >"${TMP_DIR}/user-create.log" 2>&1; then
  ok "user:create --password-stdin dentro do container"
else
  fail "user:create --password-stdin dentro do container" "$(tail -n 5 "${TMP_DIR}/user-create.log")"
fi

LOGIN_CODE="$(jq -nc --arg email "$SMOKE_EMAIL" --arg password "$SMOKE_PASSWORD" '{email: $email, password: $password}' |
  curl -sS -o "${TMP_DIR}/login.json" -w '%{http_code}' -H 'Content-Type: application/json' --data @- \
    "${BASE}/api/v1/auth/login" || true)"
if [[ "$LOGIN_CODE" == "200" ]] && jq -e '.accessToken | length > 0' "${TMP_DIR}/login.json" >/dev/null 2>&1; then
  ok "login via nginx com o usuário criado (argon2 na imagem)"
else
  fail "login via nginx com o usuário criado (argon2 na imagem)" "status: ${LOGIN_CODE}"
fi

# --- Resultado --------------------------------------------------------------------------------
if ((FAILURES > 0)); then
  echo "${FAILURES} verificação(ões) falharam."
  exit 1
fi
echo "Todas as verificações passaram."
