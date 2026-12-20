#!/usr/bin/env bash
# Aplica migraciones + seed en un PostgreSQL 16 + PostGIS efímero y ejecuta las pruebas.
# Requisitos: binarios de PostgreSQL 16 y la extensión PostGIS instalados localmente.
set -euo pipefail
shopt -s nullglob
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
WORK="$(mktemp -d)"
PORT="${PGPORT_TEST:-54329}"
cleanup() { "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
RUNAS=()
if [ "$(id -u)" = "0" ]; then chown -R postgres "$WORK"; RUNAS=(runuser -u postgres --); fi
"${RUNAS[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
"${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -w start >/dev/null
export PGOPTIONS="-c search_path=public,extensions"
PSQL=(psql -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -f "$HERE/supabase_stub.sql"
for m in "$ROOT"/migrations/*.sql; do echo "→ migración $(basename "$m")"; "${PSQL[@]}" -f "$m"; done
"${PSQL[@]}" -f "$ROOT/seed.sql"
for t in "$HERE"/[0-9][0-9]_*_test.sql; do echo "→ prueba $(basename "$t")"; "${PSQL[@]}" -f "$t" 2>&1 | sed 's/^psql:[^:]*:[0-9]*: //'; done
