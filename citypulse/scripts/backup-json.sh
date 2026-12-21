#!/usr/bin/env bash
# Copia de seguridad de CITYPULSE en JSON (formato citypulse-backup/1). La usa a diario
# .github/workflows/citypulse-backup.yml, que la guarda en la rama `citypulse-backups`.
#
# Uso:
#   CITYPULSE_URL=https://<ref>.supabase.co CITYPULSE_PUBLIC_KEY=<clave pública> bash scripts/backup-json.sh <dir>
#   CITYPULSE_EXPORT_FILE=<json ya exportado> bash scripts/backup-json.sh <dir>   (pruebas)
#
# La clave pública es la misma que lleva la web: con ella sólo se lee lo que ya es público
# (RPC public.backup_export). Resultado en <dir>:
#   meta.json            formato, versión de esquema, fecha y filas por tabla
#   tables/<tabla>.jsonl una fila por línea, ordenadas por clave primaria
# Requiere curl y jq.
set -euo pipefail
DIR="${1:?Indica el directorio de destino}"
TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT
if [ -n "${CITYPULSE_EXPORT_FILE:-}" ]; then
  cp "$CITYPULSE_EXPORT_FILE" "$TMP"
else
  : "${CITYPULSE_URL:?Falta CITYPULSE_URL}" "${CITYPULSE_PUBLIC_KEY:?Falta CITYPULSE_PUBLIC_KEY}"
  curl -fsS --retry 3 --retry-delay 10 -X POST "$CITYPULSE_URL/rest/v1/rpc/backup_export" \
    -H "apikey: $CITYPULSE_PUBLIC_KEY" -H 'Content-Type: application/json' -d '{}' -o "$TMP"
fi
jq -e '.meta.format == "citypulse-backup/1" and (.tables | type == "object")' "$TMP" >/dev/null \
  || { echo "La respuesta no es una copia válida" >&2; exit 1; }
rm -rf "$DIR/tables"; mkdir -p "$DIR/tables"
jq '.meta' "$TMP" > "$DIR/meta.json"
for t in $(jq -r '.tables | keys[]' "$TMP"); do
  [[ "$t" =~ ^[a-z_]+$ ]] || { echo "Nombre de tabla inesperado: $t" >&2; exit 1; }
  jq -c --arg t "$t" '.tables[$t][]' "$TMP" > "$DIR/tables/$t.jsonl"
done
echo "Copia en $DIR: $(jq -r '[.counts[]] | add' "$DIR/meta.json") filas en $(jq -r '.counts | length' "$DIR/meta.json") tablas"
