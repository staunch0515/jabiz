#!/usr/bin/env bash
# Usage: create-db.sh <app_name>
# Creates a login and a database of that name and prints the lines for the application's .env (deploy/quizbuks/DEPLOY.md).
set -euo pipefail

app="${1:?usage: create-db.sh <app_name>}"
if [[ ! "$app" =~ ^[a-z][a-z0-9_]*$ ]]; then
  echo "invalid app name (use lowercase letters, digits, underscore)" >&2
  exit 1
fi

pw="$(openssl rand -hex 24)"

docker exec -i postgres psql -q -U postgres -v ON_ERROR_STOP=1 <<SQL
CREATE ROLE "${app}" LOGIN PASSWORD '${pw}';
CREATE DATABASE "${app}" OWNER "${app}";
REVOKE ALL ON DATABASE "${app}" FROM PUBLIC;
SQL

cat <<ENV
SPRING_R2DBC_URL=r2dbc:postgresql://postgres:5432/${app}
SPRING_R2DBC_USERNAME=${app}
SPRING_R2DBC_PASSWORD=${pw}
SPRING_FLYWAY_URL=jdbc:postgresql://postgres:5432/${app}
SPRING_FLYWAY_USER=${app}
SPRING_FLYWAY_PASSWORD=${pw}
ENV
