import { useEffect, useRef, useState } from 'react'
import maplibregl, { type GeoJSONSource, type LngLatBoundsLike } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { mapStyleUrl } from '../../config/env'
import type { EstablishmentFeature, MapFeatures } from '../../data/geo'
import { SOURCE_COLOR } from './filters'

function supportsWebGL(): boolean {
  try {
    const c = document.createElement('canvas')
    return Boolean(c.getContext('webgl2') ?? c.getContext('webgl'))
  } catch {
    return false
  }
}

const EMPTY = { type: 'FeatureCollection' as const, features: [] }

function boundsOf(data: MapFeatures): LngLatBoundsLike | null {
  const [w, so, e, n] = data.bbox ?? []
  return w !== undefined && so !== undefined && e !== undefined && n !== undefined ? [[w, so], [e, n]] : null
}

/**
 * Mapa base + límite municipal + puntos. Recibe los puntos YA filtrados.
 * La atribución incluye siempre el mapa base (© OpenStreetMap / OpenFreeMap) y las
 * fuentes de los datos mostrados.
 */
export default function MapView({ data, points, attribution, selectedId, onSelect }: {
  data: MapFeatures
  points: EstablishmentFeature[]
  attribution: string[]
  selectedId: string | null
  onSelect: (id: string | null) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const [ready, setReady] = useState(false)
  // Sin WebGL (navegador antiguo o desactivado) se informa en vez de mostrar un hueco.
  const [failed, setFailed] = useState<string | null>(() => (supportsWebGL() ? null : 'el navegador no tiene WebGL activado'))
  const onSelectRef = useRef(onSelect)
  useEffect(() => { onSelectRef.current = onSelect }, [onSelect])

  // Crear el mapa una vez por ciudad.
  useEffect(() => {
    if (!container.current || failed) return
    const map = new maplibregl.Map({
      container: container.current,
      style: mapStyleUrl,
      bounds: boundsOf(data) ?? undefined,
      fitBoundsOptions: { padding: 24 },
      attributionControl: { compact: true, customAttribution: attribution },
    })
    mapRef.current = map
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    map.on('error', (e) => { if (!map.isStyleLoaded()) setFailed(e.error?.message ?? 'Error al cargar el mapa base') })
    map.on('load', () => {
      map.addSource('boundary', { type: 'geojson', data: data.boundary ? { type: 'Feature', geometry: data.boundary, properties: {} } : EMPTY })
      map.addLayer({ id: 'boundary-fill', type: 'fill', source: 'boundary', paint: { 'fill-color': '#e76624', 'fill-opacity': 0.04 } })
      map.addLayer({ id: 'boundary-line', type: 'line', source: 'boundary', paint: { 'line-color': '#e76624', 'line-width': 1.5, 'line-opacity': 0.7 } })
      map.addSource('points', { type: 'geojson', data: EMPTY, promoteId: 'id' })
      map.addLayer({
        id: 'points', type: 'circle', source: 'points',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 3, 16, 7],
          'circle-color': ['match', ['get', 'sourceId'], 'junta.rta', SOURCE_COLOR['junta.rta'] ?? '#f08a3c',
            ['osm.overpass', 'osm.geofabrik'], SOURCE_COLOR['osm.geofabrik'] ?? '#4aa3ff', '#b8c0cc'],
          'circle-opacity': ['case', ['get', 'missing'], 0.35, 0.9],
          'circle-stroke-color': ['case', ['boolean', ['feature-state', 'selected'], false], '#ffffff', '#0b0d12'],
          'circle-stroke-width': ['case', ['boolean', ['feature-state', 'selected'], false], 2.5, 1],
        },
      })
      map.on('click', 'points', (e) => {
        const id = e.features?.[0]?.properties?.id
        if (typeof id === 'string') onSelectRef.current(id)
      })
      map.on('click', (e) => {
        if (map.queryRenderedFeatures(e.point, { layers: ['points'] }).length === 0) onSelectRef.current(null)
      })
      map.on('mouseenter', 'points', () => { map.getCanvas().style.cursor = 'pointer' })
      map.on('mouseleave', 'points', () => { map.getCanvas().style.cursor = '' })
      // Atribución plegada (botón «i») para no tapar el mapa, sobre todo en móvil.
      map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
      setReady(true)
    })
    return () => { setReady(false); mapRef.current = null; map.remove() }
    // La atribución y los datos se fijan al crear el mapa de cada ciudad.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.cityId])

  useEffect(() => {
    if (!ready) return
    const src = mapRef.current?.getSource('points') as GeoJSONSource | undefined
    src?.setData({ type: 'FeatureCollection', features: points })
  }, [ready, points])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !selectedId) return
    map.setFeatureState({ source: 'points', id: selectedId }, { selected: true })
    return () => { if (map.getSource('points')) map.setFeatureState({ source: 'points', id: selectedId }, { selected: false }) }
  }, [ready, selectedId, points])

  if (failed) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-sm text-ink-300">
        No se pudo mostrar el mapa: {failed}
      </div>
    )
  }
  return <div ref={container} className="h-full w-full" role="region" aria-label={`Mapa de ${data.name}`} />
}
