#!/usr/bin/env bash
# Restaura una copia de scripts/backup.sh en una BD que YA tiene las migraciones aplicadas
# y está VACÍA de datos (p. ej. un proyecto Supabase nuevo tras `supabase db push`).
# Usa session_replication_role=replica (permitido al rol postgres de Supabase) en lugar de
# --disable-triggers (que exige superusuario): ni las claves ajenas circulares ni los
# disparadores de inmutabilidad/versionado interfieren con la carga.
#
# Uso: TARGET_DB_URL='postgresql://…' bash scripts/restore.sh citypulse-XXXX.dump[.age]
set -euo pipefail
: "${TARGET_DB_URL:?Define TARGET_DB_URL (secreto)}"
FILE="${1:?Indica el archivo de copia}"
if [ -f "$FILE.sha256" ]; then sha256sum -c "$FILE.sha256"; fi
if [[ "$FILE" == *.age ]]; then
  : "${CITYPULSE_BACKUP_IDENTITY:?Define CITYPULSE_BACKUP_IDENTITY (clave privada de age) para descifrar}"
  TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT
  age -d -i "$CITYPULSE_BACKUP_IDENTITY" -o "$TMP" "$FILE"; FILE="$TMP"
fi
pg_restore --data-only --no-owner --no-privileges -f - "$FILE" \
  | PGOPTIONS="-c session_replication_role=replica" psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -q --single-transaction -o /dev/null
echo "Restauración completada. Recrea el usuario administrador y ejecuta supabase/scripts/grant-admin.sql."
