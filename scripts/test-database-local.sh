#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
container="quiznight-contract-test-$$"
image="postgres:17-alpine@sha256:b0f9560a2de083e2cc7382e75f808c7381a32852a7ec49117deedb300e552b24"
cleanup() { docker rm -f "$container" >/dev/null 2>&1 || true; }
trap cleanup EXIT
# No exposed ports or network: trust authentication stays inside this disposable fixture.
docker run --name "$container" --network none -e POSTGRES_HOST_AUTH_METHOD=trust -d "$image" >/dev/null
ready=false
for ((i=0; i<100; i++)); do
  # The entrypoint starts a temporary database during initialization. Wait for
  # postgres to replace PID 1 so tests cannot race its shutdown and restart.
  if docker exec "$container" sh -c 'test "$(cat /proc/1/comm)" = postgres && pg_isready -U postgres' >/dev/null 2>&1; then ready=true; break; fi
  sleep 0.2
done
if [[ "$ready" != true ]]; then docker logs "$container" >&2; exit 1; fi
run_sql() { docker exec -i "$container" psql -X -U postgres -v ON_ERROR_STOP=1 -q < "$1"; }
run_sql tests/local-supabase.sql
for migration in supabase/migrations/*.sql; do run_sql "$migration"; done
run_sql tests/database.sql
run_sql tests/live-flow.sql
run_sql tests/special-rounds.sql
run_sql tests/tastings.sql
run_sql tests/event-refinements.sql
run_sql tests/event-lifecycle.sql
run_sql tests/question-blocks.sql
run_sql tests/event-branding.sql
run_sql tests/host-registration.sql
run_sql tests/tasting-presenter.sql
run_sql tests/granular-points.sql
if [[ "${QUIZ_CAPACITY_CHECK:-0}" == 1 ]]; then python3 scripts/check-capacity-local.py "$container"; fi
printf 'Isolated database migration and RPC checks passed.\n'
