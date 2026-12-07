#!/usr/bin/env bash
# Creates the synthetic perf school in an ISOLATED database. Refuses anything but a local or
# staging/dev/test host, and never runs against the production DATABASE_URL implicitly.
#
#   PERF_DB_URL='postgresql://mafed:<pw>@127.0.0.1:15433/mafed_perf?schema=public' \
#   PERF_PASSWORD='<password for all perf accounts>' \
#   [PSQL='docker exec -i mafed-perf-pg2 psql -U mafed -d mafed_perf'] \
#   [PERF_GROW_TO=4800] \
#   bash scripts/perf/setup-local-db.sh
set -euo pipefail
: "${PERF_DB_URL:?PERF_DB_URL is required}"
: "${PERF_PASSWORD:?PERF_PASSWORD is required}"
HOST=$(node -e "console.log(new URL(process.argv[1]).hostname)" "$PERF_DB_URL")
case "$HOST" in
  localhost|127.0.0.1|::1|*.localhost|*staging*|*-dev*|*.dev.*|*test*) ;;
  *) echo "Refusing to seed perf data into host '$HOST' (not local/staging/dev/test)." >&2; exit 2 ;;
esac
HERE="$(cd "$(dirname "$0")" && pwd)"
API="$HERE/../../apps/api"
PSQL=${PSQL:-"psql $PERF_DB_URL"}

cd "$API"
DATABASE_URL="$PERF_DB_URL" DIRECT_URL="$PERF_DB_URL" npx prisma migrate deploy
DATABASE_URL="$PERF_DB_URL" DIRECT_URL="$PERF_DB_URL" BOOTSTRAP_ADMIN_USERNAME=perfadmin \
  BOOTSTRAP_ADMIN_PASSWORD="$PERF_PASSWORD" npx tsx prisma/seed.ts
$PSQL -q -v ON_ERROR_STOP=1 < "$HERE/dataset.sql"

# Optional growth: add students in steps of 1200 up to PERF_GROW_TO.
start=1201
while [ "${PERF_GROW_TO:-1200}" -ge $((start + 1199)) ]; do
  $PSQL -q -v ON_ERROR_STOP=1 -v start=$start -v count=1200 < "$HERE/growth.sql"
  start=$((start + 1200))
done
$PSQL -tAc "select 'students', count(*) from student union all select 'attendance', count(*) from attendance_record union all select 'users', count(*) from user_account"
echo "Perf dataset ready."
