#!/bin/sh
# Sarcinile de backup MongoDB cu PBM. Folosire: backup.sh full | daily | retention
#   full:      backup logic complet (duminică la 02:00), apoi retenția.
#   daily:     verifică PITR și vechimea ultimului backup complet, apoi aplică retenția.
#   retention: păstrează cele mai recente 4 backup-uri complete (PBM șterge și oplog-ul aferent).
# Ieșire nenulă la orice eșec. Necesită PBM_MONGODB_URI în mediu.
set -eu

KEEP_FULL=${BACKUP_KEEP_FULL:-4}
MAX_AGE_DAYS=${BACKUP_MAX_AGE_DAYS:-8}

# Numele backup-urilor logice terminate (au timp de restaurare), de la cel mai vechi la cel mai nou (nume = timestamp UTC).
list_full() {
  pbm list 2>/dev/null | while IFS= read -r line; do
    # Rânduri de forma: NAME TYPE PROFILE SELECTIVE BASE RESTORE-TIME DURATION (PBM 2.x).
    set -- $line
    case ${1:-} in
      [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*Z)
        if [ "${2:-}" = logical ] && [ "$#" -ge 6 ]; then printf '%s\n' "$1"; fi
        ;;
    esac
  done
}

retention() {
  names=$(list_full)
  total=0
  for _ in $names; do total=$((total + 1)); done
  if [ "$total" -le "$KEEP_FULL" ]; then
    echo "retenție: $total backup-uri complete, nimic de șters"
    return 0
  fi
  skip=$((total - KEEP_FULL))
  i=0
  boundary=
  for name in $names; do
    i=$((i + 1))
    [ "$i" -eq $((skip + 1)) ] && boundary=$name
  done
  echo "retenție: șterg backup-urile mai vechi de $boundary"
  pbm delete-backup --older-than="$boundary" --type=logical --yes
}

case ${1:-} in
  full)
    pbm backup --type=logical --wait
    retention
    ;;
  daily)
    pbm config --set pitr.enabled=true >/dev/null
    pbm status
    newest=
    for name in $(list_full); do newest=$name; done
    if [ -z "$newest" ]; then
      echo "daily: nu există niciun backup complet" >&2
      exit 1
    fi
    age_days=$((($(date -u +%s) - $(date -u -d "$newest" +%s)) / 86400))
    if [ "$age_days" -gt "$MAX_AGE_DAYS" ]; then
      echo "daily: ultimul backup complet ($newest) are $age_days zile, mai mult de $MAX_AGE_DAYS" >&2
      exit 1
    fi
    retention
    ;;
  retention) retention ;;
  *)
    echo "folosire: backup.sh full|daily|retention" >&2
    exit 2
    ;;
esac
