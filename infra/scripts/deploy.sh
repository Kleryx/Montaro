#!/usr/bin/env bash
# Deploy Montaro pe un mediu (staging sau production), prin SSH.
#
# Folosire:  infra/scripts/deploy.sh <staging|production> <tag>
#
# Variabile de mediu (secrete GitHub, vezi .github/workflows/deploy.yml):
#   STAGING_SSH_HOST / STAGING_SSH_KEY        pentru staging
#   PRODUCTION_SSH_HOST / PRODUCTION_SSH_KEY  pentru production (cheia privată, conținutul ei)
# Opționale:
#   DEPLOY_USER   utilizatorul SSH (implicit: deploy)
#   DEPLOY_DIR    directorul infra/prod de pe server (implicit: /opt/montaro/infra/prod)
#   SMOKE_TIMEOUT secundele de așteptare pentru testele de fum (implicit: 60)
#
# Pași: salvează tag-ul curent ca „anterior” pe server, descarcă imaginile, rulează migrațiile
# (`python -m montaro_api.cli db init` într-un container temporar; MongoDB, nu Alembic), pornește
# serviciile și așteaptă starea sănătoasă (cel mult 5 minute), apoi face testele de fum
# (/api/v1/health/ready și pagina principală). La orice eșec de după descărcare, apelează
# rollback.sh, care revine la tag-ul anterior. Serverul trebuie să fie deja autentificat la GHCR.
#
# Regula „expand/contract” pentru migrații: o migrație trebuie să funcționeze și cu versiunea
# anterioară a aplicației, pentru că la rollback codul vechi rulează pe schema nouă.
#   1. Expand: adaugă colecții, câmpuri opționale și indexuri; validatoarele rămân permisive
#      pentru documentele scrise de versiunea veche. Se livrează în deploy-ul N.
#   2. Contract: șterge sau strânge ce nu mai folosește nimeni (câmpuri, indexuri, validatoare)
#      abia într-un deploy ulterior, după ce nicio versiune rulată nu mai depinde de ele.
# Acest script nu rulează niciodată migrații distructive: `db init` doar creează și actualizează
# colecții, validatoare și indexuri; ștergerile se fac manual, în pasul „contract”.
#
# Starea de pe server e în $DEPLOY_DIR/.deploy/{current_tag,previous_tag}.
set -euo pipefail

usage() {
  echo "Folosire: $0 <staging|production> <tag>" >&2
  exit 64
}

[ "$#" -eq 2 ] || usage
env_name="$1"
tag="$2"

case "$env_name" in
  staging) prefix=STAGING ;;
  production) prefix=PRODUCTION ;;
  *) echo "Mediu necunoscut: '$env_name' (staging sau production)." >&2; usage ;;
esac

if ! [[ "$tag" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]]; then
  echo "Tag invalid: '$tag'." >&2
  exit 64
fi

host_var="${prefix}_SSH_HOST"
key_var="${prefix}_SSH_KEY"
missing=()
[ -n "${!host_var:-}" ] || missing+=("$host_var")
[ -n "${!key_var:-}" ] || missing+=("$key_var")
if [ "${#missing[@]}" -gt 0 ]; then
  echo "Lipsesc secretele: ${missing[*]}. Deploy-ul pe $env_name nu poate porni." >&2
  exit 1
fi

host="${!host_var}"
user="${DEPLOY_USER:-deploy}"
dir="${DEPLOY_DIR:-/opt/montaro/infra/prod}"
smoke_timeout="${SMOKE_TIMEOUT:-60}"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

keyfile="$(mktemp)"
trap 'rm -f "$keyfile"' EXIT
chmod 600 "$keyfile"
printf '%s\n' "${!key_var}" > "$keyfile"

remote() {
  ssh -i "$keyfile" -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new \
    -o ConnectTimeout=20 "$user@$host" "$1"
}

compose="docker compose -f docker-compose.prod.yml"

echo "==> $env_name: deploy $tag pe $host"

current="$(remote "cat '$dir/.deploy/current_tag' 2>/dev/null || true")"
if [ -n "$current" ] && [ "$current" != "$tag" ]; then
  remote "mkdir -p '$dir/.deploy' && printf '%s' '$current' > '$dir/.deploy/previous_tag'"
else
  remote "mkdir -p '$dir/.deploy'"
fi

echo "==> Descarc imaginile"
remote "cd '$dir' && MONTARO_IMAGE_TAG='$tag' $compose pull"

rollback_and_fail() {
  echo "EȘEC la pasul: $1. Revin la versiunea anterioară." >&2
  if "$script_dir/rollback.sh" "$env_name"; then
    echo "Rollback reușit; $env_name rulează din nou versiunea anterioară." >&2
  else
    echo "ROLLBACK EȘUAT pe $env_name: intervenție manuală necesară." >&2
    exit 2
  fi
  exit 1
}

step() {
  local name="$1" cmd="$2"
  echo "==> $name"
  remote "$cmd" || rollback_and_fail "$name"
}

step "Pornește baza de date și Redis" \
  "cd '$dir' && MONTARO_IMAGE_TAG='$tag' $compose up -d --wait --wait-timeout 300 db redis"

step "Migrații (db init, container temporar)" \
  "cd '$dir' && MONTARO_IMAGE_TAG='$tag' $compose run --rm --no-deps api python -m montaro_api.cli db init"

step "Pornește serviciile (așteaptă starea sănătoasă, max 5 minute)" \
  "cd '$dir' && sed -i -E 's/^MONTARO_IMAGE_TAG=.*/MONTARO_IMAGE_TAG=$tag/' .env && MONTARO_IMAGE_TAG='$tag' $compose up -d --remove-orphans --wait --wait-timeout 300"

smoke() {
  # Citește domeniile din .env-ul serverului; reîncearcă până la $smoke_timeout secunde.
  local path_kind="$1" var url_path
  if [ "$path_kind" = api ]; then var=API_DOMAIN; url_path=/api/v1/health/ready; else var=WEB_DOMAIN; url_path=/; fi
  remote "cd '$dir' && d=\$(grep -E '^$var=' .env | head -n1 | cut -d= -f2-) && test -n \"\$d\" && curl -fsS -o /dev/null --max-time 10 --retry 10 --retry-delay 3 --retry-max-time $smoke_timeout --retry-all-errors \"https://\$d$url_path\""
}

echo "==> Test de fum: /api/v1/health/ready"
smoke api || rollback_and_fail "test de fum /api/v1/health/ready"
echo "==> Test de fum: pagina principală"
smoke web || rollback_and_fail "test de fum pagina principală"

remote "printf '%s' '$tag' > '$dir/.deploy/current_tag'"
echo "==> $env_name: $tag e activ."
