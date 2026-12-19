#!/usr/bin/env bash
set -euo pipefail
# Disposable loopback-only rehearsal. No cloud account, registry login or real secrets.
umask 077
export COMPOSE_DISABLE_ENV_FILE=1 COMPOSE_ENV_FILES=/dev/null
export COMPOSE_PROJECT_NAME="pecheck$(openssl rand -hex 6)"
export PE_SECRET_DIR
PE_SECRET_DIR=$(mktemp -d)
export HTTPS_BIND=127.0.0.1 HTTPS_PORT=18443
export API_IMAGE="$COMPOSE_PROJECT_NAME-api:local" WEB_IMAGE="$COMPOSE_PROJECT_NAME-web:local"
export MONGO_IMAGE=mongo:8 REDIS_IMAGE=redis:7-alpine
compose() { docker compose --env-file /dev/null -p "$COMPOSE_PROJECT_NAME" -f compose.production.yaml "$@"; }
cleanup(){
  compose down -v >/dev/null || true
  rm -f -- "$PE_SECRET_DIR"/{mongo_url,mongo_root,jwt,tls_key,tls_cert}
  rmdir "$PE_SECRET_DIR"
}
trap cleanup EXIT
openssl rand -hex 32 > "$PE_SECRET_DIR/jwt"
openssl rand -hex 32 > "$PE_SECRET_DIR/mongo_root"
printf 'mongodb://explorer_api:%s@mongo:27017/explorer?authSource=explorer' "$(openssl rand -hex 24)" > "$PE_SECRET_DIR/mongo_url"
openssl req -newkey rsa:2048 -nodes -x509 -days 1 -subj /CN=localhost -addext subjectAltName=DNS:localhost -keyout "$PE_SECRET_DIR/tls_key" -out "$PE_SECRET_DIR/tls_cert" 2>/dev/null
chmod 0444 "$PE_SECRET_DIR"/{mongo_root,mongo_url,jwt}
compose config --quiet
if [[ -n "${PE_REUSE_LOCAL_BUILD:-}" ]]; then
  [[ "$PE_REUSE_LOCAL_BUILD" =~ ^pecheck[a-f0-9]{12}$ ]]
  export API_IMAGE="$PE_REUSE_LOCAL_BUILD-api:local" WEB_IMAGE="$PE_REUSE_LOCAL_BUILD-web:local"
  docker image inspect "$API_IMAGE" "$WEB_IMAGE" >/dev/null
else
  docker build --target api -t "$API_IMAGE" .
  docker build --target web -t "$WEB_IMAGE" .
fi
PE_LOG_REGION=us-east-1 docker compose --env-file /dev/null -f compose.production.yaml -f compose.cloudwatch.yaml config --quiet
compose up -d --wait --wait-timeout 120 mongo api web
compose exec -T web nginx -t
compose exec -T mongo mongosh --quiet --eval 'try { db.getSiblingDB("explorer").runCommand({find:"products"}); quit(1) } catch (e) { if(e.code!==13) throw e }'
echo 'PASS anonymous MongoDB access denied'
compose exec -T api node --input-type=module <<'NODE'
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const url='http://127.0.0.1:3000/api/';
const ready=await (await fetch(url+'health/ready')).json();
assert.equal(ready.storage,'mongo');
assert.equal(ready.cache,'off');
const result=await fetch(url+'register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:randomUUID()+'@example.test',name:'TLS check',password:randomUUID()})});
assert.equal(result.status,201);
console.log('PASS authenticated MongoDB write with Redis offline');
NODE
probe(){ curl --cacert "$PE_SECRET_DIR/tls_cert" -sS --resolve localhost:18443:127.0.0.1 -o /dev/null -w '%{http_code}' "https://localhost:18443/$1"; }
[[ "$(probe '')" == 200 && "$(probe api/products)" == 200 && "$(probe api/health/ready)" == 404 ]]
echo 'PASS local TLS, catalog and private probes'
compose up -d redis
compose exec -T api node --input-type=module <<'NODE'
for(let n=0;n<30;n++){
 const result=await (await fetch('http://127.0.0.1:3000/api/health/ready')).json();
 if(result.cache==='redis')break;
 if(n===29)throw Error('Cache did not reconnect');
 await new Promise(r=>setTimeout(r,500));
}
console.log('PASS cache reconnect');
NODE
