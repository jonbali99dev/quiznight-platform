#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
container="quiznight-contract-test-$$"
image="postgres:17-alpine@sha256:b0f9560a2de083e2cc7382e75f808c7381a32852a7ec49117deedb300e552b24"
cleanup() { docker rm -f "$container" >/dev/null 2>&1 || true; }
trap cleanup EXIT
# No exposed ports or network: trust authentication stays inside this disposable fixture.
docker run --name "$container" --network none -e POSTGRES_HOST_AUTH_METHOD=trust -d "$image" >/dev/null
for ((i=0; i<100; i++)); do
  if docker exec "$container" pg_isready -U postgres >/dev/null 2>&1; then break; fi
  sleep 0.2
done
run_sql() { docker exec -i "$container" psql -X -U postgres -v ON_ERROR_STOP=1 -q < "$1"; }
run_sql tests/local-supabase.sql
for migration in supabase/migrations/*.sql; do run_sql "$migration"; done
run_sql tests/database.sql
printf 'Isolated database migration and RPC checks passed.\n'
