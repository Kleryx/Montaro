#!/bin/sh
# Planificator minimal (cron-ul lipsește din imaginile PBM). Folosire: scheduler.sh <fișier-program>.
# Rulează, în UTC, comenzile al căror minut/oră/zi se potrivesc, cel mult o dată pe minut.
set -uf  # -f: fără expandarea lui * din program

schedule=${1:?lipsește fișierul cu programul}

field_match() { # $1 = câmp din program, $2 = valoarea curentă
  [ "$1" = "*" ] && return 0
  case ",$1," in *",$2,"*) return 0 ;; esac
  return 1
}

num() { # scoate zerourile din față: 05 -> 5, 00 -> 0
  n=${1#"${1%%[!0]*}"}
  printf '%s' "${n:-0}"
}

last=
while :; do
  stamp=$(date -u +%Y%m%d%H%M)
  if [ "$stamp" != "$last" ]; then
    last=$stamp
    minute=$(num "$(date -u +%M)")
    hour=$(num "$(date -u +%H)")
    dow=$(date -u +%w)
    while IFS= read -r line; do
      case $line in '' | '#'*) continue ;; esac
      # shellcheck disable=SC2086
      set -- $line
      [ $# -ge 4 ] || continue
      f_min=$1 f_hour=$2 f_dow=$3
      shift 3
      if field_match "$f_min" "$minute" && field_match "$f_hour" "$hour" && field_match "$f_dow" "$dow"; then
        echo "scheduler: $(date -u +%FT%TZ) rulez: $*"
        "$@" || echo "scheduler: EȘEC (cod $?): $*" >&2
      fi
    done <"$schedule"
  fi
  sleep 20
done
