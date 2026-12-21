#!/usr/bin/env bash
# Restaura una copia JSON (scripts/backup-json.sh, rama `citypulse-backups`) en una BD que
# ya tenga TODAS las migraciones aplicadas. Vacía y recarga las tablas de la copia.
#
# Uso: TARGET_DB_URL='postgresql://…' bash scripts/restore-json.sh <dir con meta.json y tables/>
#   TARGET_DB_URL es un SECRETO (Supabase → Project Settings → Database → Session pooler).
# Después: recrear las claves de la API (supabase/scripts/api-client.sql) y, si hace
# falta, regenerar los informes PDF. Probado en `npm run db:restore-test`.
set -euo pipefail
DIR="${1:?Indica el directorio de la copia}"
: "${TARGET_DB_URL:?Define TARGET_DB_URL}"
[ -f "$DIR/meta.json" ] || { echo "No existe $DIR/meta.json" >&2; exit 1; }
TAG='cpbackup7f3a'
if grep -rqF "\$$TAG\$" "$DIR"; then echo "La copia contiene el delimitador reservado" >&2; exit 1; fi
{
  printf 'select public.backup_import($%s$' "$TAG"
  printf '{"meta":'; cat "$DIR/meta.json"; printf ',"tables":{'
  sep=''
  for f in "$DIR"/tables/*.jsonl; do
    t="$(basename "$f" .jsonl)"
    [[ "$t" =~ ^[a-z_]+$ ]] || { echo "Nombre de tabla inesperado: $t" >&2; exit 1; }
    printf '%s"%s":' "$sep" "$t"; jq -cs . "$f"; sep=','
  done
  printf '}}$%s$::jsonb);\n' "$TAG"
} | psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -X -q -At
