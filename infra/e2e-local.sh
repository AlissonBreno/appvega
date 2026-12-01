#!/usr/bin/env bash
# Ponta a ponta (Playwright) contra a stack igual à produção, num projeto descartável.
#
# Sobe o perfil `app` do compose.yaml como projeto `vega-e2e`, com volume novo e um .env de teste
# gerado na hora (segredos aleatórios, fora do repositório), roda `pnpm e2e` e derruba tudo no
# fim (containers, volume, rede e imagens do projeto), mesmo se falhar. Não mexe na stack de
# desenvolvimento (projeto `vega`) nem no .env da raiz.
#
# Uso: bash infra/e2e-local.sh [argumentos do playwright test]
#      (E2E_WEB_PORT muda a porta local do web; padrão 18081)
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT=vega-e2e
WEB_PORT="${E2E_WEB_PORT:-18081}"

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/vega-e2e.XXXXXX")"
ENV_FILE="${TMP_DIR}/e2e.env"
OVERRIDE_FILE="${TMP_DIR}/e2e.override.yaml"

# Variáveis exportadas no shell de quem roda teriam prioridade sobre o --env-file na
# interpolação do compose; por isso saem do ambiente (também do `pnpm e2e`, que roda o compose
# no global-setup).
STACK_VARS=(POSTGRES_USER POSTGRES_PASSWORD VEGA_APP_PASSWORD JWT_SECRET WEB_PORT)
UNSET_ARGS=()
for var in "${STACK_VARS[@]}"; do UNSET_ARGS+=(-u "$var"); done

# O global-setup usa `docker compose exec` sem argumentos: o projeto vem destas variáveis.
COMPOSE_ENV=(
  "COMPOSE_PROJECT_NAME=${PROJECT}"
  "COMPOSE_FILE=${REPO_ROOT}/compose.yaml:${OVERRIDE_FILE}"
  "COMPOSE_ENV_FILES=${ENV_FILE}"
  "COMPOSE_PROFILES=app"
)
compose() { env "${UNSET_ARGS[@]}" "${COMPOSE_ENV[@]}" docker compose "$@"; }

cleanup() {
  local code=$?
  # --rmi local: apaga as imagens vega-e2e-* (o cache de build do BuildKit continua).
  compose down -v --remove-orphans --rmi local >/dev/null 2>&1 || true
  rm -rf "$TMP_DIR"
  exit "$code"
}
trap cleanup EXIT

rand() { openssl rand -hex "$1"; }

umask 077
cat >"$ENV_FILE" <<ENV
POSTGRES_USER=e2e_admin
POSTGRES_PASSWORD=$(rand 24)
VEGA_APP_PASSWORD=$(rand 24)
JWT_SECRET=$(rand 32)
WEB_PORT=${WEB_PORT}
ENV

# Como em produção, o Postgres fica só na rede interna (e não disputa a 5432 com a stack de dev).
cat >"$OVERRIDE_FILE" <<'YAML'
services:
  postgres:
    ports: !reset []
YAML

echo "Subindo a stack ${PROJECT} em http://localhost:${WEB_PORT} (pode demorar no primeiro build)..."
if ! compose up -d --build --wait --wait-timeout 300 >"${TMP_DIR}/up.log" 2>&1; then
  echo "A stack não ficou saudável:"
  tail -n 40 "${TMP_DIR}/up.log" || true
  compose ps -a || true
  compose logs --no-color --tail 60 || true
  exit 1
fi

# Senha do usuário de teste: nova a cada stack (que também é nova), só no ambiente.
E2E_PASSWORD="$(rand 16)"
cd "$REPO_ROOT"
env "${UNSET_ARGS[@]}" "${COMPOSE_ENV[@]}" \
  E2E_BASE_URL="http://localhost:${WEB_PORT}" \
  E2E_PASSWORD="$E2E_PASSWORD" \
  pnpm e2e "$@"
