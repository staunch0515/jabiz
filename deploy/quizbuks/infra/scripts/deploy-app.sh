#!/usr/bin/env bash
# Usage: deploy-app.sh <app> <image_tag>
# Run by the deploy workflow as the user "deploy": installs the application's Caddy site (validated, put back on an
# error), pulls the image, starts the application, waits until it is healthy, and goes back to the previous image if it
# does not become so.
set -euo pipefail

app="${1:?usage: deploy-app.sh <app> <image_tag>}"
tag="${2:?usage: deploy-app.sh <app> <image_tag>}"
[[ "$app" =~ ^[a-z][a-z0-9_-]*$ ]] || { echo "invalid app name" >&2; exit 1; }

dir="/opt/apps/$app"
cd "$dir"
[[ -f .env ]] || { echo "missing $dir/.env (create it on the server first)" >&2; exit 1; }

if [[ -f site.caddy ]]; then
  target="/opt/infra/sites/${app}.caddy"
  backup=""
  if [[ -f "$target" ]]; then backup="$(mktemp)"; cp "$target" "$backup"; fi
  cp site.caddy "$target"
  if ! { docker exec caddy caddy validate --config /etc/caddy/Caddyfile \
      && docker exec caddy caddy reload --config /etc/caddy/Caddyfile; }; then
    if [[ -n "$backup" ]]; then cp "$backup" "$target"; else rm -f "$target"; fi
    echo "Caddy did not take the site; the previous one is back" >&2
    exit 1
  fi
  if [[ -n "$backup" ]]; then rm -f "$backup"; fi
fi

prev=""
[[ -f .deployed_tag ]] && prev="$(cat .deployed_tag)"

export IMAGE_TAG="$tag"
docker compose pull
if docker compose up -d --remove-orphans --wait --wait-timeout 300; then
  echo "$tag" > .deployed_tag
  docker image prune -f > /dev/null
  echo "Deployed $app @ $tag"
else
  echo "Deploy failed" >&2
  docker compose logs --tail 50 >&2 || true
  if [[ -n "$prev" ]]; then
    echo "Rolling back to $prev" >&2
    IMAGE_TAG="$prev" docker compose up -d --remove-orphans --wait --wait-timeout 300 || true
  fi
  exit 1
fi
