#!/bin/sh
# Randează pbm-config.tmpl.yaml pe stdout. POSIX sh pur: rulează și în imaginea PBM, fără sed/awk.
# Refuză să producă o configurație fără criptare, în afară de BACKUP_ALLOW_UNENCRYPTED=1 (teste).
set -eu

dir=$(dirname "$0")
template=${PBM_CONFIG_TEMPLATE:-$dir/pbm-config.tmpl.yaml}

for name in BACKUP_S3_REGION BACKUP_S3_BUCKET BACKUP_S3_ENDPOINT BACKUP_S3_ACCESS_KEY BACKUP_S3_SECRET_KEY; do
  eval "value=\${$name:-}"
  if [ -z "$value" ]; then
    echo "render-config: lipsește $name" >&2
    exit 2
  fi
done

encrypt=1
if [ -z "${BACKUP_ENCRYPTION_KEY:-}" ]; then
  if [ "${BACKUP_ALLOW_UNENCRYPTED:-}" = "1" ]; then
    encrypt=0
  else
    echo "render-config: lipsește BACKUP_ENCRYPTION_KEY; backup-urile necriptate nu sunt permise" >&2
    exit 2
  fi
elif [ "${#BACKUP_ENCRYPTION_KEY}" -ne 32 ]; then
  echo "render-config: BACKUP_ENCRYPTION_KEY trebuie să aibă exact 32 de caractere (AES-256)" >&2
  exit 2
fi

substitute() { # $1 = linie, $2 = nume, $3 = valoare
  rest=$1
  out=
  token='${'"$2"'}'
  while :; do
    case $rest in
      *"$token"*)
        out=$out${rest%%"$token"*}$3
        rest=${rest#*"$token"}
        ;;
      *) break ;;
    esac
  done
  printf '%s' "$out$rest"
}

while IFS= read -r line || [ -n "$line" ]; do
  case $line in
    *'#SSE# '*)
      [ "$encrypt" = 1 ] || continue
      indent=${line%%'#SSE# '*}
      line=$indent${line#*'#SSE# '}
      ;;
  esac
  for name in BACKUP_S3_REGION BACKUP_S3_BUCKET BACKUP_S3_ENDPOINT BACKUP_S3_ACCESS_KEY \
    BACKUP_S3_SECRET_KEY BACKUP_ENCRYPTION_KEY; do
    eval "value=\${$name:-}"
    line=$(substitute "$line" "$name" "$value")
  done
  printf '%s\n' "$line"
done <"$template"
