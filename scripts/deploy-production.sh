#!/usr/bin/env bash
set -Eeuo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"

if [[ ! -f .env.production ]]; then
  echo "Missing $repo_root/.env.production; create it from .env.production.example first." >&2
  exit 1
fi

compose=(docker compose -p antam --env-file .env.production -f docker-compose.production.yml)
"${compose[@]}" config --quiet
"${compose[@]}" up -d --build

port="$(awk -F= '$1 == "PUBLIC_PORT" { value=$2 } END { gsub(/[\r\" ]/, "", value); print value }' .env.production)"
if [[ ! "$port" =~ ^[0-9]+$ ]]; then
  echo "PUBLIC_PORT in .env.production must be a numeric port." >&2
  exit 1
fi

health_url="http://127.0.0.1:${port}/api/v1/health"
for attempt in {1..60}; do
  if curl --silent --show-error --fail --max-time 5 "$health_url" >/dev/null; then
    echo "Production is healthy at 127.0.0.1:${port}."
    exit 0
  fi
  sleep 5
done

echo "Production health check failed; recent container state and logs follow." >&2
"${compose[@]}" ps >&2
"${compose[@]}" logs --tail=100 >&2
exit 1
