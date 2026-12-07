#!/bin/sh
# Pornește planificatorul de backup: aplică configurația PBM (cu reîncercări până pornește
# baza de date), apoi rulează programul. Folosire: entrypoint.sh <fișier-program>
set -eu

dir=$(dirname "$0")
sh "$dir/render-config.sh" >/tmp/pbm-config.yaml

attempt=0
until pbm config --file /tmp/pbm-config.yaml >/dev/null; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 30 ]; then
    echo "entrypoint: PBM nu răspunde, renunț" >&2
    exit 1
  fi
  sleep 10
done
rm -f /tmp/pbm-config.yaml
exec sh "$dir/scheduler.sh" "${1:-$dir/schedule.pbm}"
