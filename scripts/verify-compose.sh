#!/usr/bin/env bash
set -euo pipefail
# Restrict disruption to the dedicated verification project.
[[ "${COMPOSE_PROJECT_NAME:-}" == explorercheck ]] || { echo 'Set COMPOSE_PROJECT_NAME=explorercheck for an isolated test stack'; exit 1; }
run_id=$(openssl rand -hex 12)
probe() {
  docker compose exec -T -e "RUN_ID=$run_id" -e "STEP=$1" api node --input-type=module < scripts/verify-compose.mjs
}
trap 'docker compose start mongo redis api >/dev/null' EXIT
probe write
docker compose stop mongo
docker compose exec -T api node --input-type=module <<'NODE'
import assert from 'node:assert/strict';
const probe = (path, method='GET') => fetch('http://127.0.0.1:3000/api/'+path,{method,signal:AbortSignal.timeout(8000)});
assert.equal((await probe('health/live')).status,200);
assert.equal((await probe('health/ready')).status,503);
assert.equal((await probe('products')).status,503);
assert.equal((await probe('orders','POST')).status,503);
console.log('PASS liveness independent, readiness and traffic fail closed');
NODE
docker compose stop api
docker compose up -d --wait mongo api
probe read
docker compose stop redis
docker compose restart --no-deps api
docker compose exec -T api node --input-type=module <<'NODE'
for(let i=0;i<40;i++){
  const result=await fetch('http://127.0.0.1:3000/api/health/ready').catch(()=>null);
  if(result?.ok && (await result.json()).cache==='off')break;
  if(i===39)throw Error('Cold start without Redis failed');
  await new Promise(resolve=>setTimeout(resolve,500));
}
console.log('PASS Redis cold start fallback');
NODE
probe degraded
docker compose start redis
probe restored
docker compose exec -T -e "CHECK_PROJECT=$COMPOSE_PROJECT_NAME" api node --input-type=module < scripts/verify-checkout.mjs
echo 'Persistence and cache checks passed'
