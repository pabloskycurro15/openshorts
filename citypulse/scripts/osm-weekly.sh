#!/usr/bin/env bash
# Trabajo semanal de OpenStreetMap para CITYPULSE (lo ejecuta GitHub Actions; ver
# .github/workflows/citypulse-osm.yml). Descarga UNA vez el extracto regional, lo recorta
# por municipio con osm-extract.sh y envía cada recorte a la Edge Function `ingest`.
#
# Variables:
#   CITYPULSE_FUNCTION_URL  https://<ref>.supabase.co/functions/v1/ingest
#   Autenticación (una de las dos):
#     · en GitHub Actions con `permissions: id-token: write`: token OIDC de GitHub, pedido
#       antes de cada envío (sin secretos; lo verifica supabase/functions/ingest/oidc.ts);
#     · CITYPULSE_PUSH_SECRET: secreto de envío (Vault `citypulse_push_secret`); nunca se imprime
#   CITYPULSE_OSM_CITIES    "nerja:345092 torrox:347400" (id CityPulse : relación OSM)
#   CITYPULSE_OSM_REGION    ruta en los espejos (por defecto europe/spain/andalucia)
#
# Fuentes (ODbL, © OpenStreetMap contributors), por orden: Geofabrik (diario, con MD5) y
# el espejo de openstreetmap.fr. Una descarga por semana: uso acorde a ambos servicios.
set -euo pipefail

: "${CITYPULSE_FUNCTION_URL:?Falta CITYPULSE_FUNCTION_URL}"
if [ -z "${CITYPULSE_PUSH_SECRET:-}" ] && [ -z "${ACTIONS_ID_TOKEN_REQUEST_URL:-}" ]; then
  echo "::error::Sin autenticación: da al flujo 'id-token: write' o define CITYPULSE_PUSH_SECRET"; exit 1
fi
cities=${CITYPULSE_OSM_CITIES:-"nerja:345092 torrox:347400"}
region=${CITYPULSE_OSM_REGION:-europe/spain/andalucia}
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
ua="CityPulse/1.0 (private territorial analysis tool; weekly extract)"
pbf=$work/region.osm.pbf

download() { # $1 = URL base sin extensión
  local url="$1-latest.osm.pbf"
  echo "Descargando $url"
  curl -fsSL --retry 3 --retry-delay 30 -A "$ua" -o "$pbf" "$url" || return 1
  if curl -fsSL -A "$ua" -o "$work/region.md5" "$url.md5" 2>/dev/null; then
    (cd "$work" && sed "s#  .*#  region.osm.pbf#" region.md5 | md5sum -c --status) || { echo "MD5 no coincide"; return 1; }
  fi
  # Lectura completa: detecta descargas truncadas aunque no haya MD5.
  osmium fileinfo -e "$pbf" > /dev/null || { echo "El fichero no es un PBF válido"; return 1; }
}

download "https://download.geofabrik.de/$region" \
  || download "https://download.openstreetmap.fr/extracts/$region" \
  || { echo "::error::No se pudo descargar el extracto de OSM de ningún espejo"; exit 1; }
echo "Extracto: $(du -h "$pbf" | cut -f1), datos a $(osmium fileinfo -g header.option.osmosis_replication_timestamp "$pbf" || echo '¿?')"

# Las credenciales van en un fichero de cabeceras (no en la línea de órdenes ni en el log).
umask 077
write_headers() {
  if [ -n "${ACTIONS_ID_TOKEN_REQUEST_URL:-}" ]; then
    # Token nuevo para cada envío (caducan en minutos); audiencia propia de CITYPULSE.
    local tok
    tok=$(curl -fsS -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
      "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=citypulse-ingest" | jq -r '.value')
    printf 'x-citypulse-oidc: %s\nContent-Type: application/gzip\n' "$tok" > "$work/headers"
  else
    printf 'x-citypulse-push: %s\nContent-Type: application/gzip\n' "$CITYPULSE_PUSH_SECRET" > "$work/headers"
  fi
}

failed=0
for entry in $cities; do
  city=${entry%%:*} rel=${entry##*:}
  [[ $city =~ ^[a-z0-9-]+$ && $rel =~ ^[0-9]+$ ]] || { echo "::error::Entrada no válida: $entry"; failed=1; continue; }
  if ! "$here/osm-extract.sh" "$pbf" "$rel" "$work/$city.json"; then
    echo "::error::$city: no se pudo recortar el extracto"; failed=1; continue
  fi
  gzip -9 -c "$work/$city.json" > "$work/$city.json.gz"
  write_headers
  code=$(curl -sS -o "$work/$city.out" -w '%{http_code}' -m 170 -X POST \
    -H "@$work/headers" --data-binary "@$work/$city.json.gz" \
    "$CITYPULSE_FUNCTION_URL?source=osm.geofabrik&city=$city") || code=000
  # Resumen sin datos sensibles: estado, error y totales de la ejecución.
  summary=$(jq -c '{status, skipped, reason, error, totals: .stats.totals, parse: .stats.parse}' "$work/$city.out" 2>/dev/null || head -c 300 "$work/$city.out")
  echo "$city → HTTP $code $summary"
  status=$(jq -r '.status // (if .skipped then "skipped" else "error" end)' "$work/$city.out" 2>/dev/null || echo error)
  case "$code:$status" in
    200:succeeded|200:skipped) ;;
    200:partial) echo "::warning::$city: ejecución parcial" ;;
    *) echo "::error::$city: la ingesta falló"; failed=1 ;;
  esac
done
exit $failed
