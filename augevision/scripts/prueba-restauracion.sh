#!/usr/bin/env bash
# Prueba de restauración: copia cifrada con age del Supabase LOCAL, restaurada en una base
# desechable y comparada con el original (filas, contenido, políticas RLS y permisos).
set -euo pipefail
cd "$(dirname "$0")/.."
C=${CONTENEDOR_BD:-supabase_db_augevision}; D=restauracion_prueba; T=$(mktemp -d); trap 'docker exec "$C" dropdb -U supabase_admin --if-exists --force $D >/dev/null 2>&1 || true; rm -rf "$T"' EXIT
command -v age >/dev/null || { echo "Falta age (https://age-encryption.org)"; exit 1; }
q() { docker exec -i "$C" psql -U supabase_admin -d "$1" -qAtX -v ON_ERROR_STOP=1; }
age-keygen -o "$T/clave" 2>/dev/null; pub=$(age-keygen -y "$T/clave")
inicio=$(date +%s)
# La copia nunca toca el disco sin cifrar.
docker exec "$C" pg_dump -U supabase_admin -d postgres -Fc -n public -n privado -n auth -n storage | age -r "$pub" -o "$T/copia.age"
head -c 21 "$T/copia.age" | grep -q "age-encryption.org/v1"
echo "✓ copia cifrada: $(du -h "$T/copia.age" | cut -f1)"
age-keygen -o "$T/otra" 2>/dev/null
if age -d -i "$T/otra" "$T/copia.age" >/dev/null 2>&1; then echo "Se ha descifrado con otra clave"; exit 1; fi
echo "✓ con otra clave no se abre"
docker exec "$C" dropdb -U supabase_admin --if-exists --force $D 2>/dev/null; docker exec "$C" createdb -U supabase_admin -T template0 $D
printf '%s\n' "$(q postgres <<<"select format('create schema if not exists %I; create extension if not exists %I with schema %I;', n.nspname, e.extname, n.nspname) from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname in ('pgcrypto','uuid-ossp','unaccent','pg_trgm','citext','btree_gist')")" | q $D 2>/dev/null
echo 'drop schema public cascade' | q $D 2>/dev/null
age -d -i "$T/clave" "$T/copia.age" | docker exec -i "$C" pg_restore -U supabase_admin -d $D --exit-on-error
echo "✓ restaurada en $(( $(date +%s) - inicio )) s"
huella() { q "$1" <<'SQL'
select format('select %L, count(*), md5(coalesce(string_agg(t::text, %L order by t::text), %L)) from %I.%I t;', schemaname||'.'||tablename, '|', '', schemaname, tablename)
from pg_tables where schemaname in ('public','privado','auth','storage') order by 1
\gexec
select 'politica', schemaname, tablename, policyname, roles, cmd, qual, with_check from pg_policies order by 2,3,4;
select 'rls', c.oid::regclass, c.relrowsecurity, (select array_agg(x::text order by x::text) from unnest(coalesce(c.relacl, acldefault('r', c.relowner))) x) from pg_class c where relkind in ('r','v') and relnamespace::regnamespace::text in ('public','privado') order by c.oid::regclass::text;
select 'funcion', p.oid::regprocedure, (select array_agg(x::text order by x::text) from unnest(coalesce(p.proacl, acldefault('f', p.proowner))) x), p.prosecdef from pg_proc p where pronamespace::regnamespace::text in ('public','privado') order by p.oid::regprocedure::text;
SQL
}
huella postgres > "$T/a"; huella $D > "$T/b"
diff "$T/a" "$T/b" > "$T/dif" || { echo "La copia no coincide:"; head -20 "$T/dif"; exit 1; }
echo "✓ $(grep -cE '^(public|privado|auth|storage)\.' "$T/a") tablas, $(grep -c '^politica' "$T/a") políticas y $(grep -c '^funcion' "$T/a") funciones idénticas"
echo "Los archivos de vídeo no están en esta copia: van aparte (docs/incidentes-y-copias.md)."
