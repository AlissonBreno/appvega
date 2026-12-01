#!/usr/bin/env bash
# Uso local (compose.yaml). Roda uma vez, com o volume vazio, como o superusuário do Postgres.
# Em produção o mesmo é feito à mão no console do Postgres do Easypanel (spec, D17).
# Cria o usuário da API, sem superusuário, e o banco `vega` com ele como dono. As extensões
# citext, unaccent e pg_trgm são "trusted": a primeira migração as cria como dona do banco.
set -euo pipefail

: "${VEGA_APP_PASSWORD:?defina VEGA_APP_PASSWORD no .env}"

# O `-c` não interpola variáveis do psql (:'pw'); por isso o SQL vem pela entrada padrão.
psql -v ON_ERROR_STOP=1 -v pw="$VEGA_APP_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE vega_app LOGIN PASSWORD :'pw';
CREATE DATABASE vega OWNER vega_app;
SQL
