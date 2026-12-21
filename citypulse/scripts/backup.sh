#!/usr/bin/env bash
# Copia de seguridad de los DATOS de CITYPULSE (esquemas public y citypulse).
# El esquema no se copia: se reconstruye con las migraciones del repositorio, que son
# la fuente de verdad. La restauración está probada en `npm run db:restore-test`.
#
# Uso:  SUPABASE_DB_URL='postgresql://…' bash scripts/backup.sh [directorio]
#   - SUPABASE_DB_URL: cadena de conexión (Supabase → Project Settings → Database →
#     Connection string, «Session pooler»). Es un SECRETO: no la guardes en el repo.
#   - Si CITYPULSE_BACKUP_RECIPIENT tiene una clave pública de `age`, la copia se cifra.
# NUNCA subas la copia a un repositorio ni a artefactos públicos de CI.
set -euo pipefail
: "${SUPABASE_DB_URL:?Define SUPABASE_DB_URL (secreto, fuera del repositorio)}"
DIR="${1:-./backups}"
mkdir -p "$DIR"; chmod 700 "$DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$DIR/citypulse-$STAMP.dump"
umask 077
pg_dump "$SUPABASE_DB_URL" --format=custom --data-only --no-owner --no-privileges \
  --schema=public --schema=citypulse --file="$OUT"
pg_restore --list "$OUT" >/dev/null   # el archivo es legible
if [ -n "${CITYPULSE_BACKUP_RECIPIENT:-}" ]; then
  age -r "$CITYPULSE_BACKUP_RECIPIENT" -o "$OUT.age" "$OUT" && rm -f "$OUT" && OUT="$OUT.age"
fi
sha256sum "$OUT" > "$OUT.sha256"
echo "Copia creada: $OUT ($(du -h "$OUT" | cut -f1))"
echo "No incluye: usuarios de Auth (recrear el admin), PDFs de Storage (regenerables) ni secretos (Vault)."
