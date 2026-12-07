#!/usr/bin/env bash
# Test de integrare pentru restore-test.sh (issue #123). Pornește local, în Docker: un S3 (RustFS),
# un MongoDB sursă cu date, un agent PBM; creează un backup, apoi rulează restore-test.sh pe el.
# Verifică și eșecul: un bucket fără backup-uri trebuie să dea ieșire nenulă.
# Necesită Docker. Backup-urile din test nu sunt criptate (RustFS nu garantează SSE-C): flagul
# BACKUP_ALLOW_UNENCRYPTED=1 e folosit doar aici; configurația reală cere cheia de criptare.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
backup_dir=$(cd "$here/.." && pwd)

PBM_IMAGE=${PBM_IMAGE:-percona/percona-backup-mongodb:2.17.0}
MONGO_IMAGE=${MONGO_IMAGE:-mongo:8.0}
S3_IMAGE=${S3_IMAGE:-rustfs/rustfs:1.0.7}
AWS_IMAGE=${AWS_IMAGE:-amazon/aws-cli:2.43.3}

id="montaro-backup-test-$$-$RANDOM"
net=$id
s3=$id-s3
src=$id-src
agent=$id-agent

cleanup() {
  docker rm -f -v "$s3" "$src" "$agent" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
}
trap cleanup EXIT

fail() {
  echo "test_restore: $*" >&2
  echo "--- jurnalul agentului PBM sursă ---" >&2
  docker logs "$agent" 2>&1 | tail -40 >&2 || true
  exit 1
}

wait_for() {
  local what=$1 deadline=$((SECONDS + 180))
  shift
  until "$@" >/dev/null 2>&1; do
    ((SECONDS > deadline)) && fail "timp depășit la: $what"
    sleep 3
  done
}

aws_s3() {
  docker run --rm --network "$net" -e AWS_ACCESS_KEY_ID=test -e AWS_SECRET_ACCESS_KEY=test-secret \
    -e AWS_DEFAULT_REGION=us-east-1 "$AWS_IMAGE" --endpoint-url "http://$s3:9000" "$@"
}

src_eval() { docker exec "$src" mongosh --quiet --eval "$1"; }

export BACKUP_S3_ENDPOINT="http://$s3:9000" BACKUP_S3_REGION=us-east-1
export BACKUP_S3_ACCESS_KEY=test BACKUP_S3_SECRET_KEY=test-secret
export BACKUP_ENCRYPTION_KEY="" BACKUP_ALLOW_UNENCRYPTED=1

docker network create "$net" >/dev/null

echo "test_restore: pornesc S3 și MongoDB sursă"
docker run -d --name "$s3" --network "$net" -e RUSTFS_ACCESS_KEY=test -e RUSTFS_SECRET_KEY=test-secret \
  -e RUSTFS_ADDRESS=":9000" "$S3_IMAGE" >/dev/null
docker run -d --name "$src" --network "$net" "$MONGO_IMAGE" mongod --replSet rs0 --bind_ip_all >/dev/null
wait_for "S3" aws_s3 s3api list-buckets
aws_s3 s3api create-bucket --bucket montaro-backups >/dev/null
aws_s3 s3api create-bucket --bucket empty-backups >/dev/null
wait_for "MongoDB sursă" src_eval "db.runCommand({ping: 1}).ok"
src_eval "rs.initiate({_id: 'rs0', members: [{_id: 0, host: '$src:27017'}]})" >/dev/null
wait_for "primarul sursă" src_eval "if (!db.hello().isWritablePrimary) quit(1)"

src_eval "
const d = db.getSiblingDB('montaro');
d.users.insertMany([{_id: 'u1', email_lower: 'a@example.com'}, {_id: 'u2', email_lower: 'b@example.com'}]);
d.trails.insertOne({_id: 't1', slug: 'traseu-de-test', status: 'active'});
d.import_runs.insertOne({_id: 'i1', kind: 'osm', status: 'succeeded', finished_at: new Date('2026-01-15T03:00:00Z')});
" >/dev/null

pbm_src_env=(-e "PBM_MONGODB_URI=mongodb://$src:27017/?replicaSet=rs0" -e BACKUP_S3_ENDPOINT -e BACKUP_S3_REGION
  -e BACKUP_S3_BUCKET -e BACKUP_S3_ACCESS_KEY -e BACKUP_S3_SECRET_KEY -e BACKUP_ENCRYPTION_KEY -e BACKUP_ALLOW_UNENCRYPTED)

echo "test_restore: creez backup-ul"
export BACKUP_S3_BUCKET=montaro-backups
docker run -d --name "$agent" --network "$net" "${pbm_src_env[@]}" "$PBM_IMAGE" pbm-agent >/dev/null
wait_for "configurația PBM sursă" docker run --rm --network "$net" "${pbm_src_env[@]}" \
  -v "$backup_dir:/backup:ro" --entrypoint sh "$PBM_IMAGE" \
  -c 'sh /backup/render-config.sh > /tmp/pbm-config.yaml && pbm config --file /tmp/pbm-config.yaml'
agent_ready() {
  docker run --rm --network "$net" "${pbm_src_env[@]}" "$PBM_IMAGE" pbm status 2>&1 \
    | grep -Eq 'pbm-agent .*OK'
}
wait_for "agentul PBM" agent_ready
docker run --rm --network "$net" "${pbm_src_env[@]}" "$PBM_IMAGE" pbm backup --type=logical --wait >/dev/null \
  || fail "crearea backup-ului a eșuat"

docker run --rm --network "$net" "${pbm_src_env[@]}" "$PBM_IMAGE" pbm list >&2 || true
docker logs "$agent" 2>&1 | grep -i "dump collection" | tail -20 >&2 || true

echo "test_restore: restore-test.sh pe backup-ul creat (trebuie să reușească)"
output=$(RESTORE_TEST_NETWORK="$net" bash "$backup_dir/restore-test.sh") || {
  echo "$output" >&2
  fail "restore-test.sh a eșuat pe un backup bun"
}
echo "$output"
grep -q "utilizatori=2 trasee=1" <<<"$output" || fail "numerele restaurate nu corespund"
grep -q "ultimul_import=2026-01-15" <<<"$output" || fail "data ultimului import lipsește"

echo "test_restore: restore-test.sh pe un bucket fără backup-uri (trebuie să eșueze)"
if BACKUP_S3_BUCKET=empty-backups RESTORE_TEST_WAIT_SECONDS=30 RESTORE_TEST_NETWORK="$net" \
  bash "$backup_dir/restore-test.sh"; then
  fail "restore-test.sh trebuia să eșueze fără backup"
fi

leftovers=$(docker ps -a --format '{{.Names}}' | grep -c "^montaro-restore-test-" || true)
[[ "$leftovers" == 0 ]] || fail "au rămas containere temporare după restore-test.sh"
echo "test_restore: OK"
