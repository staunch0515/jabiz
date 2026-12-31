#!/usr/bin/env bash
# Sets up /opt/infra on a new production server (deploy/quizbuks/DEPLOY.md, "正式服务器"): PostgreSQL 17 with pgBackRest,
# Caddy, the scripts the deployment and the operator use. Run as root from a checkout of this repository, after Docker
# and the user "deploy" exist. Safe to run again: it updates the files, never the passwords, the backup settings, the
# data or an application's site.
set -euo pipefail

infra=/opt/infra
here=$(cd "$(dirname "$0")" && pwd)
die() { echo "install: $*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "run as root"
docker compose version >/dev/null 2>&1 || die "Docker with the compose plugin is needed"
id deploy >/dev/null 2>&1 || die "the user deploy is needed"
# The shared test server has its own /opt/infra with other people's sites: never touch it.
[[ ! -e /opt/apps/quizbuks-staging ]] || die "this is the test server (/opt/apps/quizbuks-staging exists); nothing changed"
if [[ -e $infra/compose.yaml ]] && ! grep -q 'postgres-pgbackrest:17' $infra/compose.yaml; then
  die "$infra/compose.yaml is not this installation's; nothing changed"
fi

# The networks. proxy has a fixed range, because Caddy has a fixed address in it (JABIZ_TRUSTED_PROXIES); one made
# without it is made again while nothing uses it. Other containers get addresses from the upper half only.
subnet=172.30.0.0/24
current=$(docker network inspect proxy -f '{{range .IPAM.Config}}{{.Subnet}}{{end}}' 2>/dev/null || true)
if [[ "$current" != "$subnet" ]]; then
  if [[ -n "$current" ]]; then
    docker network rm proxy >/dev/null || die "the network proxy is in use with another range"
  fi
  docker network create --subnet $subnet --ip-range 172.30.0.128/25 proxy >/dev/null
fi
docker network inspect db >/dev/null 2>&1 || docker network create db >/dev/null

install -d $infra $infra/scripts $infra/backup
# deploy-app.sh (as deploy) writes an application's site and files here; made by Docker they would belong to root.
install -d -o deploy -g deploy $infra/sites /opt/apps /opt/apps/quizbuks /opt/apps/quizbuks/{maintenance,well-known}
install -m 644 "$here/compose.yaml" $infra/
# Written into the existing file: the running Caddy has this very file mounted and would keep seeing a replaced one's old text.
cat "$here/Caddyfile" > $infra/Caddyfile
install -m 644 -o deploy -g deploy "$here"/sites/*.caddy $infra/sites/
install -m 755 "$here"/scripts/*.sh "$here/../server/create-maintenance-login.sh" $infra/scripts/
install -m 644 "$here/../backup/Dockerfile.postgres" "$here/../backup/pgbackrest.conf" $infra/backup/
install -m 755 "$here/../backup/backup.sh" $infra/backup/
install -m 644 "$here"/../backup/systemd/* /etc/systemd/system/
systemctl daemon-reload

umask 077
[[ -e $infra/.env ]] || echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" > $infra/.env
[[ -e $infra/backup/backup.env ]] || install -m 600 "$here/../backup/backup.env.example" $infra/backup/backup.env

docker build -t postgres-pgbackrest:17 -f $infra/backup/Dockerfile.postgres $infra/backup
cd $infra
docker compose up -d --wait --wait-timeout 180
# A Caddy that kept running reads changed settings only when told to.
docker exec caddy caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1 || die "Caddy refuses its settings: docker exec caddy caddy validate --config /etc/caddy/Caddyfile"
docker exec caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1

echo
echo "PostgreSQL  $(docker exec postgres psql -U postgres -Atc 'show server_version')"
echo "pgBackRest  $(docker exec postgres pgbackrest version)"
echo "Caddy       $(docker exec caddy caddy version | cut -d' ' -f1) at $(docker inspect caddy -f '{{(index .NetworkSettings.Networks "proxy").IPAddress}}')"
echo "OK: next, the backups: deploy/quizbuks/infra/setup-backup.sh"
