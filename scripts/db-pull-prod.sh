#!/usr/bin/env bash
# Cópia manual do banco de PRODUÇÃO (Easypanel) para esta máquina. Mitigação do R2 (sem backup
# automático na v1) e jeito de trabalhar localmente com os dados reais. Modelo do cafe-justus.
#
# O `pg_dump` roda DENTRO da VPS, via SSH, no container do serviço Postgres: a porta do banco
# nunca é exposta. Produção só é LIDA. Rode `bash scripts/db-pull-prod.sh --help` para o uso.
set -euo pipefail
umask 077

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${REPO_ROOT}/backups"

# Alvo local fixo: o serviço `postgres` do compose.yaml da raiz (projeto `vega`), banco `vega`.
LOCAL_PROJECT=vega
LOCAL_SERVICE=postgres
LOCAL_DB=vega
LOCAL_ROLE=vega_app
# Banco de produção (o mesmo nome, criado no console do Easypanel; veja infra/RUNBOOK.md).
PROD_DB_NAME=vega

usage() {
  cat <<'EOF'
Uso: pnpm db:pull-prod [opções]
     bash scripts/db-pull-prod.sh [opções]

Copia o banco de PRODUÇÃO para backups/vega-prod-<data-hora>.dump (formato custom, fora do
git). O pg_dump roda dentro da VPS, via SSH; produção só é lida.

Opções:
  --restore-local   depois da cópia, SUBSTITUI o banco LOCAL (serviço `postgres` do
                    compose.yaml, banco `vega`) pela cópia. Pede confirmação digitada.
  --yes             com --restore-local, não pede confirmação.
  -h, --help        mostra esta ajuda.

Configuração (variáveis de ambiente ou .env da raiz; o ambiente tem prioridade):
  PROD_SSH          destino SSH da VPS, ex.: deploy@203.0.113.10        (obrigatória)
  PROD_DB_SERVICE   nome interno do Postgres no Easypanel, no padrão
                    <projeto>_<serviço>, ex.: vega_postgres              (obrigatória)
  PROD_DB_USER      superusuário do Postgres de produção (padrão: postgres)
EOF
}

die() {
  echo "ERRO: $*" >&2
  exit 1
}

restore_local=false
assume_yes=false
while (($# > 0)); do
  case "$1" in
    --restore-local) restore_local=true ;;
    --yes) assume_yes=true ;;
    --) ;; # o pnpm repassa o `--` de `pnpm db:pull-prod -- <opções>`
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "ERRO: opção desconhecida: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
  shift
done
if [[ "$assume_yes" == true && "$restore_local" != true ]]; then
  die "--yes só vale junto com --restore-local."
fi

# Lê do .env da raiz só as chaves PROD_* que este script usa, sem executar o arquivo e sem
# sobrescrever o que já veio do ambiente. Nenhum valor é impresso.
load_env_file() {
  local file="${REPO_ROOT}/.env" line key value
  [[ -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    line="${line#export }"
    [[ "$line" =~ ^(PROD_SSH|PROD_DB_SERVICE|PROD_DB_USER)=(.*)$ ]] || continue
    key="${BASH_REMATCH[1]}"
    value="${BASH_REMATCH[2]}"
    value="${value%\"}"
    value="${value#\"}"
    value="${value%\'}"
    value="${value#\'}"
    if [[ -z "${!key:-}" ]]; then
      printf -v "$key" '%s' "$value"
    fi
  done <"$file"
}
load_env_file

PROD_SSH="${PROD_SSH:-}"
PROD_DB_SERVICE="${PROD_DB_SERVICE:-}"
PROD_DB_USER="${PROD_DB_USER:-postgres}"

missing=()
[[ -n "$PROD_SSH" ]] || missing+=(PROD_SSH)
[[ -n "$PROD_DB_SERVICE" ]] || missing+=(PROD_DB_SERVICE)
if ((${#missing[@]} > 0)); then
  die "variável obrigatória ausente: ${missing[*]} (defina no ambiente ou no .env da raiz). Veja o .env.example e o --help."
fi

# Os valores entram num comando remoto: só formatos simples, nada que o shell da VPS interprete.
[[ "$PROD_SSH" =~ ^[A-Za-z0-9._@:-]+$ && "$PROD_SSH" != -* ]] ||
  die "PROD_SSH inválido (esperado usuario@host ou um Host do ~/.ssh/config)."
[[ "$PROD_DB_SERVICE" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] ||
  die "PROD_DB_SERVICE inválido (esperado <projeto>_<serviço>, ex.: vega_postgres)."
[[ "$PROD_DB_USER" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || die "PROD_DB_USER inválido."

compose_local() {
  docker compose -p "$LOCAL_PROJECT" --project-directory "$REPO_ROOT" \
    -f "${REPO_ROOT}/compose.yaml" "$@"
}

# Recusa qualquer Docker que não seja o desta máquina: um DOCKER_HOST ou contexto remoto
# (tcp://, ssh://) poderia apontar para a própria VPS.
assert_local_docker() {
  command -v docker >/dev/null || die "docker não encontrado."
  if [[ -n "${DOCKER_HOST:-}" && "$DOCKER_HOST" != unix://* ]]; then
    die "DOCKER_HOST aponta para fora desta máquina ($DOCKER_HOST). Restauração recusada."
  fi
  local ctx host
  ctx="$(docker context show 2>/dev/null)" || die "não consegui ler o contexto do Docker."
  host="$(docker context inspect "$ctx" --format '{{.Endpoints.docker.Host}}' 2>/dev/null)" ||
    die "não consegui inspecionar o contexto do Docker ($ctx)."
  if [[ -z "${DOCKER_HOST:-}" && "$host" != unix://* && "$host" != npipe://* ]]; then
    die "o contexto do Docker \"$ctx\" não é local ($host). Restauração recusada."
  fi
}

# Confere que o alvo é o serviço `postgres` do compose.yaml deste repositório e mais nada.
assert_local_target() {
  local cid labels workdir role
  cid="$(compose_local ps -q "$LOCAL_SERVICE")"
  [[ -n "$cid" && "$cid" != *$'\n'* ]] || die "container local do $LOCAL_SERVICE não encontrado."
  labels="$(docker inspect "$cid" --format \
    '{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.docker.compose.service"}}')"
  [[ "$labels" == "${LOCAL_PROJECT}|${LOCAL_SERVICE}" ]] ||
    die "o container encontrado não é o $LOCAL_SERVICE do projeto $LOCAL_PROJECT ($labels)."
  workdir="$(docker inspect "$cid" --format \
    '{{index .Config.Labels "com.docker.compose.project.working_dir"}}')"
  [[ -n "$workdir" && "$(cd "$workdir" 2>/dev/null && pwd -P)" == "$(cd "$REPO_ROOT" && pwd -P)" ]] ||
    die "o container $LOCAL_SERVICE não veio do compose.yaml deste repositório ($workdir)."
  role="$(compose_local exec -T "$LOCAL_SERVICE" sh -c \
    "psql -qAt -U \"\$POSTGRES_USER\" -d postgres -c \"SELECT 1 FROM pg_roles WHERE rolname = '${LOCAL_ROLE}'\"")"
  [[ "$role" == 1 ]] || die "o usuário ${LOCAL_ROLE} não existe no Postgres local (veja infra/postgres/init/)."
}

confirm_restore() {
  [[ "$assume_yes" == true ]] && return 0
  [[ -t 0 ]] || die "sem terminal para confirmar. Use --yes para substituir o banco local."
  echo "Isto vai APAGAR o banco LOCAL \"$LOCAL_DB\" (Docker, serviço $LOCAL_SERVICE) e colocar"
  echo "no lugar uma cópia de produção. Produção não é alterada."
  local answer
  read -r -p "Digite \"$LOCAL_DB\" para continuar: " answer
  [[ "$answer" == "$LOCAL_DB" ]] || {
    echo "Cancelado."
    exit 1
  }
}

if [[ "$restore_local" == true ]]; then
  assert_local_docker
  echo "→ Subindo o Postgres local (compose, serviço $LOCAL_SERVICE)..."
  compose_local up -d --wait "$LOCAL_SERVICE" >/dev/null
  assert_local_target
  confirm_restore
fi

# --- Cópia de produção (só leitura) ---
mkdir -p "$BACKUP_DIR"
dump="${BACKUP_DIR}/vega-prod-$(date +%Y%m%d-%H%M%S).dump"
partial="$(mktemp "${BACKUP_DIR}/.vega-prod.XXXXXX")"
trap 'rm -f "$partial"' EXIT

echo "→ pg_dump na VPS ($PROD_SSH, serviço $PROD_DB_SERVICE, banco $PROD_DB_NAME)..."
# As variáveis são expandidas aqui de propósito (já validadas acima); o \$c é da VPS.
# O filtro pelo rótulo do Swarm casa o nome exato do serviço (o `name=` é regex sem âncora).
# shellcheck disable=SC2029
ssh -T "$PROD_SSH" "set -e
  c=\$(docker ps -q -f label=com.docker.swarm.service.name=${PROD_DB_SERVICE} -f status=running | head -n1)
  if [ -z \"\$c\" ]; then echo 'Container do Postgres não encontrado na VPS (${PROD_DB_SERVICE}).' >&2; exit 1; fi
  docker exec \"\$c\" pg_dump -U '${PROD_DB_USER}' -d '${PROD_DB_NAME}' -Fc" >"$partial" ||
  die "o pg_dump falhou; nenhum arquivo foi gravado e o banco local não foi alterado."

# Todo arquivo do formato custom começa com "PGDMP".
[[ "$(head -c 5 "$partial")" == PGDMP ]] ||
  die "a cópia veio vazia ou inválida; nenhum arquivo foi gravado."
mv "$partial" "$dump"
trap - EXIT
echo "  ok: ${dump#"${REPO_ROOT}"/} ($(du -h "$dump" | cut -f1))"

if [[ "$restore_local" != true ]]; then
  echo "Pronto. Para usar a cópia localmente: pnpm db:pull-prod --restore-local"
  exit 0
fi

# --- Restauração no banco LOCAL ---
# Recria o banco do zero (com dono vega_app) e restaura como vega_app: os objetos ficam com o
# mesmo dono de produção e nada sobra do banco local antigo.
echo "→ Recriando o banco local \"$LOCAL_DB\"..."
compose_local exec -T "$LOCAL_SERVICE" sh -c \
  "psql -v ON_ERROR_STOP=1 -q -U \"\$POSTGRES_USER\" -d postgres \
    -c 'DROP DATABASE IF EXISTS ${LOCAL_DB} WITH (FORCE);' \
    -c 'CREATE DATABASE ${LOCAL_DB} OWNER ${LOCAL_ROLE};'"

echo "→ Restaurando a cópia..."
compose_local exec -T "$LOCAL_SERVICE" sh -c \
  "pg_restore -U \"\$POSTGRES_USER\" -d ${LOCAL_DB} --no-owner --no-acl --role=${LOCAL_ROLE} --exit-on-error" \
  <"$dump"

echo "→ Conferência:"
compose_local exec -T "$LOCAL_SERVICE" sh -c \
  "psql -qAt -U \"\$POSTGRES_USER\" -d ${LOCAL_DB} -c \"SELECT 'usuários: ' || (SELECT count(*) FROM users) || ' | alimentos: ' || (SELECT count(*) FROM foods) || ' | registros: ' || (SELECT count(*) FROM entries) || ' | dono: ' || (SELECT tableowner FROM pg_tables WHERE tablename = 'entries');\""

echo
echo "Pronto. O \`pnpm dev\` já enxerga a cópia. O login local é o MESMO de produção."
