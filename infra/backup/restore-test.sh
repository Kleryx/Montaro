#!/usr/bin/env bash
# Testul de restaurare: restaurează ultimul backup PBM într-un MongoDB temporar, verifică datele
# (utilizatori > 0, trasee > 0, data ultimului import), apoi șterge containerele. Ieșire nenulă la eșec.
#
# Mediu necesar: BACKUP_S3_ENDPOINT, BACKUP_S3_REGION, BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY,
# BACKUP_S3_SECRET_KEY, BACKUP_ENCRYPTION_KEY (vezi backup.env.example). Opțional:
# BACKUP_ENV_FILE (fișier cu variabilele), MONGO_DB (implicit montaro), RESTORE_TEST_NETWORK
# (rețea Docker existentă, dacă storage-ul e într-un container), PBM_IMAGE, MONGO_IMAGE.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

if [[ -n "${BACKUP_ENV_FILE:-}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$BACKUP_ENV_FILE"
  set +a
fi

PBM_IMAGE=${PBM_IMAGE:-percona/percona-backup-mongodb:2.17.0}
MONGO_IMAGE=${MONGO_IMAGE:-mongo:8.0}
MONGO_DB=${MONGO_DB:-montaro}
WAIT_SECONDS=${RESTORE_TEST_WAIT_SECONDS:-300}

for name in BACKUP_S3_ENDPOINT BACKUP_S3_REGION BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY BACKUP_S3_SECRET_KEY; do
  if [[ -z "${!name:-}" ]]; then
    echo "restore-test: lipsește $name" >&2
    exit 2
  fi
done
if [[ -z "${BACKUP_ENCRYPTION_KEY:-}" && "${BACKUP_ALLOW_UNENCRYPTED:-}" != "1" ]]; then
  echo "restore-test: lipsește BACKUP_ENCRYPTION_KEY" >&2
  exit 2
fi

run_id="montaro-restore-test-$$-$RANDOM"
own_network=0
network=${RESTORE_TEST_NETWORK:-}
if [[ -z "$network" ]]; then
  network=$run_id
  own_network=1
fi
db_container="$run_id-db"
agent_container="$run_id-agent"
pbm_uri="mongodb://$db_container:27017/?replicaSet=rs0"

cleanup() {
  docker rm -f -v "$db_container" "$agent_container" >/dev/null 2>&1 || true
  if [[ "$own_network" == 1 ]]; then
    docker network rm "$network" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

pbm_env=(
  -e "PBM_MONGODB_URI=$pbm_uri"
  -e BACKUP_S3_ENDPOINT -e BACKUP_S3_REGION -e BACKUP_S3_BUCKET
  -e BACKUP_S3_ACCESS_KEY -e BACKUP_S3_SECRET_KEY -e BACKUP_ENCRYPTION_KEY -e BACKUP_ALLOW_UNENCRYPTED
)
export BACKUP_S3_ENDPOINT BACKUP_S3_REGION BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY BACKUP_S3_SECRET_KEY
export BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-}" BACKUP_ALLOW_UNENCRYPTED="${BACKUP_ALLOW_UNENCRYPTED:-}"

pbm() {
  docker run --rm --network "$network" "${pbm_env[@]}" "$PBM_IMAGE" pbm "$@"
}

echo "restore-test: pornesc MongoDB temporar ($db_container)"
[[ "$own_network" == 1 ]] && docker network create "$network" >/dev/null
docker run -d --name "$db_container" --network "$network" "$MONGO_IMAGE" \
  mongod --replSet rs0 --bind_ip_all >/dev/null

wait_for() { # $1 = descriere, restul = comanda
  local what=$1 deadline=$((SECONDS + WAIT_SECONDS))
  shift
  until "$@" >/dev/null 2>&1; do
    if ((SECONDS > deadline)); then
      echo "restore-test: timp depășit la: $what" >&2
      return 1
    fi
    sleep 3
  done
}

mongo_eval() {
  docker exec "$db_container" mongosh --quiet --eval "$1"
}

wait_for "pornirea MongoDB" mongo_eval "db.runCommand({ping: 1}).ok"
mongo_eval "rs.initiate({_id: 'rs0', members: [{_id: 0, host: '$db_container:27017'}]})" >/dev/null
wait_for "alegerea primarului" mongo_eval "if (!db.hello().isWritablePrimary) quit(1)"

docker run -d --name "$agent_container" --network "$network" "${pbm_env[@]}" "$PBM_IMAGE" pbm-agent >/dev/null

echo "restore-test: aplic configurația PBM"
config_script='sh /backup/render-config.sh > /tmp/pbm-config.yaml && pbm config --file /tmp/pbm-config.yaml'
wait_for "aplicarea configurației PBM" \
  docker run --rm --network "$network" "${pbm_env[@]}" -v "$here:/backup:ro" \
  --entrypoint sh "$PBM_IMAGE" -c "$config_script"
pbm config --force-resync >/dev/null || true

latest_backup() {
  # Rânduri de forma: NAME TYPE PROFILE SELECTIVE BASE RESTORE-TIME DURATION (PBM 2.x).
  pbm list 2>/dev/null | while read -r name type _; do
    if [[ "$name" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T.*Z$ && "$type" == logical ]]; then
      echo "$name"
    fi
  done | tail -n 1
}

backup_name=""
deadline=$((SECONDS + WAIT_SECONDS))
while [[ -z "$backup_name" ]]; do
  backup_name=$(latest_backup)
  if [[ -z "$backup_name" ]]; then
    if ((SECONDS > deadline)); then
      echo "restore-test: nu există niciun backup în $BACKUP_S3_BUCKET" >&2
      echo "--- pbm list ---" >&2
      pbm list >&2 || true
      echo "--- pbm status ---" >&2
      pbm status >&2 || true
      echo "--- jurnalul agentului PBM temporar ---" >&2
      docker logs "$agent_container" 2>&1 | tail -30 >&2 || true
      exit 1
    fi
    pbm config --force-resync >/dev/null 2>&1 || true
    sleep 5
  fi
done

echo "restore-test: restaurez backup-ul $backup_name"
pbm restore "$backup_name" -w --yes

echo "restore-test: verific datele restaurate"
verify_js=$(cat <<JS
const d = db.getSiblingDB("$MONGO_DB");
const users = d.users.countDocuments({});
const trails = d.trails.countDocuments({});
const run = d.import_runs.find({status: "succeeded"}).sort({finished_at: -1}).limit(1).toArray()[0];
const lastImport = run && run.finished_at ? run.finished_at.toISOString() : null;
print("utilizatori=" + users + " trasee=" + trails + " ultimul_import=" + (lastImport || "necunoscut"));
if (users <= 0 || trails <= 0 || !lastImport) { quit(1); }
JS
)
if ! mongo_eval "$verify_js"; then
  echo "restore-test: verificarea datelor a eșuat" >&2
  echo "--- baze de date și restaurări ---" >&2
  mongo_eval "printjson(db.adminCommand({listDatabases: 1}).databases.map(x => x.name))" >&2 || true
  pbm status >&2 || true
  docker logs "$agent_container" 2>&1 | grep -i "restore" | tail -40 >&2 || true
  exit 1
fi
echo "restore-test: OK (backup $backup_name)"
