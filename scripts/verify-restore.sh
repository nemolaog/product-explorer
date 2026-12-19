#!/usr/bin/env bash
set -euo pipefail
[[ "${COMPOSE_PROJECT_NAME:-}" == explorercheck ]] || { echo 'Use explorercheck only'; exit 1; }
# Never attach to the application's persistent MongoDB volume.
umask 077
work=$(mktemp -d)
run=$(openssl rand -hex 10)
node_id=''
cleanup() {
  if [[ -n "$node_id" ]]; then docker stop "$node_id" >/dev/null; fi
  rm -f -- "$work/archive.gz" "$work/digest"
  rmdir "$work"
}
trap cleanup EXIT
start_mongo() {
  host="pe-$run-$1"
  node_id=$(docker run --rm -d --network explorercheck_default --name "$host" --tmpfs /data/db mongo:8)
  for _ in {1..30}; do
    if docker exec "$node_id" mongosh --quiet --eval 'db.runCommand({ping:1}).ok' >/dev/null 2>&1; then return; fi
    sleep 1
  done
  echo 'Temporary MongoDB readiness timeout' >&2
  exit 1
}
probe() {
  docker compose exec -T -e "RUN_ID=$run" -e "PHASE=$1" -e "MONGO_URL=mongodb://$host:27017/drill" \
    -e REDIS_URL= -e ADMIN_EMAIL= -e ADMIN_PASSWORD= -e HOST=127.0.0.1 -e PORT=0 \
    api node --input-type=module < scripts/verify-restore.mjs
}
start_mongo source
probe source
probe digest | grep '^digest ' > "$work/digest"
docker exec "$node_id" mongodump --db drill --gzip --archive > "$work/archive.gz"
test -s "$work/archive.gz"
hash=$(sha256sum "$work/archive.gz")
docker stop "$node_id" >/dev/null
node_id=''
echo 'Source stopped. Starting an empty MongoDB instance.'
start_mongo restored
echo "$hash" | sha256sum -c -
docker exec -i "$node_id" mongorestore --stopOnError --gzip --archive --nsInclude='drill.*' < "$work/archive.gz"
probe digest | grep '^digest ' | diff - "$work/digest"
echo 'PASS identical documents and indexes before application startup'
probe restored
echo 'PASS synthetic archive recovery matrix'
