#!/usr/bin/env bash
# Recorta un extracto regional de OpenStreetMap (Geofabrik, ODbL) al límite de un municipio
# y genera el envío `citypulse-osm-extract/1` que consume el conector `osm.geofabrik`.
#
#   scripts/osm-extract.sh <region.osm.pbf> <id_relacion_osm> <salida.json>
#
# Requiere osmium-tool (>= 1.14) y jq. No hace peticiones de red.
set -euo pipefail

pbf=$1 rel=$2 out=$3
[[ $rel =~ ^[0-9]+$ ]] || { echo "Id de relación no válido: $rel" >&2; exit 2; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# 1. Límite municipal: la relación con sus vías y nodos, exportada como polígono.
osmium getid --add-referenced --overwrite "$pbf" "r$rel" -o "$work/rel.osm.pbf"
osmium export "$work/rel.osm.pbf" --geometry-types=polygon --add-unique-id=type_id \
  -f geojsonseq -x print_record_separator=false --overwrite -o "$work/rel.geojsonseq"
# osmium identifica las áreas como "a<2·id+1>" si vienen de una relación (y "a<2·id>" si de una vía).
jq -c --arg id "a$((rel * 2 + 1))" 'select(.id == $id)' "$work/rel.geojsonseq" > "$work/boundary.geojson"
[[ -s $work/boundary.geojson ]] || { echo "La relación r$rel no forma un polígono en el extracto" >&2; exit 3; }

# 2. Recorte al límite (estrategia «smart»: conserva completas las vías y multipolígonos del borde).
osmium extract --polygon "$work/boundary.geojson" --strategy smart --overwrite "$pbf" -o "$work/city.osm.pbf"

# 3. Candidatos a establecimiento: las mismas claves que usa la taxonomía. El conector
#    clasifica y descarta lo que no reconoce (p. ej. amenity=bench).
osmium tags-filter --overwrite "$work/city.osm.pbf" \
  nwr/amenity nwr/shop nwr/tourism nwr/office nwr/healthcare nwr/leisure -o "$work/pois.osm.pbf"
osmium export "$work/pois.osm.pbf" --add-unique-id=type_id \
  -f geojsonseq -x print_record_separator=false --overwrite -o "$work/pois.geojsonseq"

# 4. Envío. Se quitan ya aquí las etiquetas de contacto (minimización también en tránsito);
#    el conector vuelve a filtrarlas, porque no confía en el cliente.
ts=$(osmium fileinfo -g header.option.osmosis_replication_timestamp "$pbf" 2>/dev/null || true)
jq -n -c \
  --arg ts "$ts" --arg at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --argjson rel "$rel" \
  --slurpfile b "$work/boundary.geojson" --slurpfile pois "$work/pois.geojsonseq" '
  def nocontact: with_entries(select(.key | test("(^|:)(phone|mobile|fax|email|whatsapp|telegram|facebook|instagram|twitter|tiktok|youtube|linkedin|vk|pinterest)(:|$)|^(operator|owner)$") | not));
  { format: "citypulse-osm-extract/1",
    osmTimestamp: (if $ts == "" then null else $ts end),
    extractedAt: $at,
    relationId: $rel,
    boundary: ($b[0] // null),
    pois: [$pois[] | .properties |= ((. // {}) | nocontact)] }' > "$out"

echo "r$rel: $(jq '.pois | length' "$out") elementos candidatos → $out" >&2
