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
docker compose stop api mongo
docker compose up -d --wait mongo api
probe read
docker compose stop redis
probe degraded
docker compose start redis
probe restored
docker compose exec -T -e "CHECK_PROJECT=$COMPOSE_PROJECT_NAME" api node --input-type=module < scripts/verify-checkout.mjs
echo 'Persistence and cache checks passed'
