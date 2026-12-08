#!/usr/bin/env bash
# Rulează fiecare scenariu k6 o dată (--vus 1 --iterations 1) pe serverul simulat din
# tools/mock-api (issue #224). Cere `k6` și `node`; nu atinge staging sau producția.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
PORT="${MOCK_API_PORT:-8788}"

if ! command -v k6 >/dev/null 2>&1; then
  echo "k6 lipsește: https://grafana.com/docs/k6/latest/set-up/install-k6/" >&2
  exit 1
fi

MOCK_API_PORT="$PORT" node "$ROOT/tools/mock-api/server.mjs" &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null || true' EXIT

for _ in $(seq 1 50); do
  if curl -fsS "http://localhost:$PORT/api/v1/map/config" >/dev/null 2>&1; then break; fi
  sleep 0.1
done

for scenario in search trail tiles; do
  echo "== $scenario"
  PROFILE=smoke BASE_URL="http://localhost:$PORT" \
    k6 run --quiet --vus 1 --iterations 1 "$ROOT/tools/k6/$scenario.js"
done

# Profilul de încărcare refuză producția.
if PROFILE=load BASE_URL="https://api.montaro.ro" \
  k6 run --quiet --vus 1 --iterations 1 "$ROOT/tools/k6/search.js" >/dev/null 2>&1; then
  echo "Profilul load a pornit pe producție: trebuia refuzat." >&2
  exit 1
fi
echo "Scenariile k6 rulează; producția e refuzată."
