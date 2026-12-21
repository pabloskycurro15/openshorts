#!/usr/bin/env bash
# Prueba de restauración: BD con todos los datos de prueba → copia (mismo formato que
# scripts/backup.sh) → BD nueva con sólo las migraciones → restauración → comparación
# tabla a tabla (filas y huella MD5) y comprobación de RLS e inmutabilidad.
set -euo pipefail
shopt -s nullglob
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
WORK="$(mktemp -d)"
PORT="${PGPORT_TEST:-54331}"
cleanup() { "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
RUNAS=()
if [ "$(id -u)" = "0" ]; then chown -R postgres "$WORK"; RUNAS=(runuser -u postgres --); fi
"${RUNAS[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
"${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -w start >/dev/null
export PGOPTIONS="-c search_path=public,extensions -c client_min_messages=warning"
psqlq() { local db="$1"; shift; psql -h "$WORK" -p "$PORT" -U postgres -d "$db" -v ON_ERROR_STOP=1 -q "$@"; }
schema() { psqlq "$1" -f "$HERE/supabase_stub.sql"; for m in "$ROOT"/migrations/*.sql; do psqlq "$1" -f "$m"; done; }

echo "→ origen: migraciones + seed + datos de todas las pruebas"
schema postgres
psqlq postgres -f "$ROOT/seed.sql"
for t in "$HERE"/[0-9][0-9]_*_test.sql; do psqlq postgres -f "$t" >/dev/null 2>&1; done

echo "→ copia (pg_dump --data-only, formato custom)"
"${RUNAS[@]}" pg_dump -h "$WORK" -p "$PORT" -U postgres -d postgres --format=custom --data-only --no-owner --no-privileges \
  --schema=public --schema=citypulse --file="$WORK/backup.dump" 2>/dev/null  # avisos esperados: FK circular (supersedes_id)

echo "→ destino: BD nueva con sólo las migraciones, vaciada"
psqlq postgres -c "create database restored"
schema restored
psqlq restored -c "do \$\$ declare t text; begin
  for t in select format('%I.%I', schemaname, tablename) from pg_tables where schemaname in ('public','citypulse') loop
    execute 'alter table ' || t || ' disable trigger user'; execute 'truncate ' || t || ' cascade'; execute 'alter table ' || t || ' enable trigger user';
  end loop; end \$\$;"

echo "→ restauración con scripts/restore.sh (el mismo método que en Supabase, sin superusuario)"
"${RUNAS[@]}" env PATH="$PATH" TARGET_DB_URL="postgresql://postgres@/restored?host=$WORK&port=$PORT" bash "$ROOT/../scripts/restore.sh" "$WORK/backup.dump"

FINGERPRINT="select string_agg(format('%s=%s:%s', t, n, h), E'\n' order by t) from (
  select format('%I.%I', schemaname, tablename) t,
    (xpath('/row/n/text()', query_to_xml(format('select count(*) n from %I.%I', schemaname, tablename), false, true, '')))[1]::text n,
    (xpath('/row/h/text()', query_to_xml(format('select md5(coalesce(string_agg(x::text, ''|'' order by x::text), '''')) h from %I.%I x', schemaname, tablename), false, true, '')))[1]::text h
  from pg_tables where schemaname in ('public','citypulse')) s"
A="$(psqlq postgres -At -c "$FINGERPRINT")"
B="$(psqlq restored -At -c "$FINGERPRINT")"
if [ "$A" != "$B" ]; then echo "FALLO: los datos restaurados difieren"; diff <(echo "$A") <(echo "$B") || true; exit 1; fi
TABLES=$(echo "$A" | wc -l); ROWS=$(echo "$A" | sed -E 's/.*=([0-9]+):.*/\1/' | paste -sd+ | bc)
echo "OK: $TABLES tablas y $ROWS filas idénticas (recuento y huella MD5)"

psqlq restored -c "do \$\$ begin
  if exists (select 1 from pg_tables where schemaname = 'public' and not rowsecurity) then raise exception 'FALLO: tabla sin RLS tras restaurar'; end if;
  begin update public.indicator_observations set value = value + 1 where true; raise exception 'FALLO: histórico mutable tras restaurar';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  if (select max(id) from public.integration_audit_log) is not null then
    perform nextval(pg_get_serial_sequence('public.integration_audit_log', 'id'));
  end if;
end \$\$;"
echo "OK: RLS activa e histórico inmutable en la BD restaurada"

echo "→ copia JSON como la diaria de GitHub (rol anon → scripts/backup-json.sh)"
psqlq postgres -At -c "set role anon" -c "select public.backup_export()" > "$WORK/export.json"
CITYPULSE_EXPORT_FILE="$WORK/export.json" bash "$ROOT/../scripts/backup-json.sh" "$WORK/json"
if grep -rqE 'key_hash|app_admins' "$WORK/json"; then echo "FALLO: la copia pública incluye credenciales o administradores"; exit 1; fi

echo "→ destino JSON: BD nueva con migraciones y seed (la restauración debe sustituirlo)"
psqlq postgres -c "create database restored_json"
schema restored_json
psqlq restored_json -f "$ROOT/seed.sql"
"${RUNAS[@]}" env PATH="$PATH" TARGET_DB_URL="postgresql://postgres@/restored_json?host=$WORK&port=$PORT" bash "$ROOT/../scripts/restore-json.sh" "$WORK/json" >/dev/null
FP_JSON="$(printf '%s' "$FINGERPRINT" | sed "s/from pg_tables where schemaname in ('public','citypulse')/& and tablename = any (citypulse.backup_tables())/")"
A="$(psqlq postgres -At -c "$FP_JSON")"
B="$(psqlq restored_json -At -c "$FP_JSON")"
if [ "$A" != "$B" ]; then echo "FALLO: la copia JSON restaurada difiere"; diff <(echo "$A") <(echo "$B") || true; exit 1; fi
TABLES=$(echo "$A" | wc -l); ROWS=$(echo "$A" | sed -E 's/.*=([0-9]+):.*/\1/' | paste -sd+ | bc)
echo "OK: copia JSON → $TABLES tablas y $ROWS filas idénticas (recuento y huella MD5)"
psqlq restored_json -c "do \$\$ begin
  begin update public.indicator_observations set value = value + 1 where true; raise exception 'FALLO: histórico mutable tras restaurar JSON';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  insert into public.notifications (kind, title, dedupe_key) values ('update_error', 'tras restaurar', 'restore-json-test');
end \$\$;"
echo "OK: tras restaurar JSON los disparadores vuelven a actuar y las secuencias siguen"
