#!/usr/bin/env bash
# Revine pe un mediu la tag-ul anterior, salvat pe server de deploy.sh.
#
# Folosire:  infra/scripts/rollback.sh <staging|production>
#
# Folosește aceleași variabile ca deploy.sh (STAGING_SSH_HOST, STAGING_SSH_KEY,
# PRODUCTION_SSH_HOST, PRODUCTION_SSH_KEY; opționale DEPLOY_USER, DEPLOY_DIR, SMOKE_TIMEOUT).
# Nu rulează migrații și nu șterge date: datorită regulii „expand/contract” (vezi deploy.sh),
# versiunea anterioară funcționează pe schema curentă. Dacă nu există un tag anterior
# (primul deploy), se oprește cu eroare.
set -euo pipefail

usage() {
  echo "Folosire: $0 <staging|production>" >&2
  exit 64
}

[ "$#" -eq 1 ] || usage
env_name="$1"

case "$env_name" in
  staging) prefix=STAGING ;;
  production) prefix=PRODUCTION ;;
  *) echo "Mediu necunoscut: '$env_name' (staging sau production)." >&2; usage ;;
esac

host_var="${prefix}_SSH_HOST"
key_var="${prefix}_SSH_KEY"
missing=()
[ -n "${!host_var:-}" ] || missing+=("$host_var")
[ -n "${!key_var:-}" ] || missing+=("$key_var")
if [ "${#missing[@]}" -gt 0 ]; then
  echo "Lipsesc secretele: ${missing[*]}. Rollback-ul pe $env_name nu poate porni." >&2
  exit 1
fi

host="${!host_var}"
user="${DEPLOY_USER:-deploy}"
dir="${DEPLOY_DIR:-/opt/montaro/infra/prod}"
smoke_timeout="${SMOKE_TIMEOUT:-60}"

keyfile="$(mktemp)"
trap 'rm -f "$keyfile"' EXIT
chmod 600 "$keyfile"
printf '%s\n' "${!key_var}" > "$keyfile"

remote() {
  ssh -i "$keyfile" -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new \
    -o ConnectTimeout=20 "$user@$host" "$1"
}

compose="docker compose -f docker-compose.prod.yml"

previous="$(remote "cat '$dir/.deploy/previous_tag' 2>/dev/null || true")"
if [ -z "$previous" ]; then
  echo "Nu există un tag anterior salvat pe $env_name: nu am la ce să revin." >&2
  exit 1
fi
if ! [[ "$previous" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]]; then
  echo "Tag anterior invalid pe server: '$previous'." >&2
  exit 1
fi

echo "==> $env_name: rollback la $previous"
remote "cd '$dir' && MONTARO_IMAGE_TAG='$previous' $compose pull"
remote "cd '$dir' && sed -i -E 's/^MONTARO_IMAGE_TAG=.*/MONTARO_IMAGE_TAG=$previous/' .env && MONTARO_IMAGE_TAG='$previous' $compose up -d --remove-orphans --wait --wait-timeout 300"

smoke() {
  local var="$1" url_path="$2"
  remote "cd '$dir' && d=\$(grep -E '^$var=' .env | head -n1 | cut -d= -f2-) && test -n \"\$d\" && curl -fsS -o /dev/null --max-time 10 --retry 10 --retry-delay 3 --retry-max-time $smoke_timeout --retry-all-errors \"https://\$d$url_path\""
}

echo "==> Test de fum după rollback"
smoke API_DOMAIN /api/v1/health/ready
smoke WEB_DOMAIN /

remote "printf '%s' '$previous' > '$dir/.deploy/current_tag'"
echo "==> $env_name: rollback la $previous încheiat."
