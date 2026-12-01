#!/usr/bin/env bash
# Uso local (compose.yaml). Roda uma vez, com o volume vazio, como o superusuário do Postgres.
# Em produção o mesmo é feito à mão no console do Postgres do Easypanel (spec, D17).
# Cria o usuário da API, sem superusuário, e o banco `vega` com ele como dono. As extensões
# citext, unaccent e pg_trgm são "trusted": a primeira migração as cria como dona do banco.
set -euo pipefail

# O compose já recusa subir sem a variável; isto cobre quem rodar a imagem por fora dele.
# Este script roda depois do initdb: se falhar, o volume fica inicializado sem o vega_app e os
# scripts de init não rodam de novo. Daí a mensagem com o remédio.
if [[ -z "${VEGA_APP_PASSWORD:-}" ]]; then
  echo "ERRO: VEGA_APP_PASSWORD vazio. Defina no .env e recrie o volume: docker compose down -v" >&2
  exit 1
fi

# O `-c` não interpola variáveis do psql (:'pw'); por isso o SQL vem pela entrada padrão.
psql -v ON_ERROR_STOP=1 -v pw="$VEGA_APP_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE vega_app LOGIN PASSWORD :'pw';
CREATE DATABASE vega OWNER vega_app;
SQL
