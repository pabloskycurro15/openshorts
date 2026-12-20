import type { Boundary } from '../../data/comparator'

type Ring = number[][]
export const polygons = (b: Boundary): Ring[][] => (b.type === 'Polygon' ? [b.coordinates] : b.coordinates)

export interface MapProjection { width: number; height: number; path: (b: Boundary) => string; point: (lon: number, lat: number) => [number, number] }

/** Proyección equirectangular corregida por la latitud media: suficiente a escala municipal. */
export function project(boundaries: Boundary[], width = 480, pad = 12): MapProjection | null {
  const pts = boundaries.flatMap((b) => polygons(b).flat(2) as unknown as number[][])
  if (pts.length === 0) return null
  const lons = pts.map((p) => p[0]!), lats = pts.map((p) => p[1]!)
  const [x0, x1, y0, y1] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)]
  const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180)
  const s = (width - 2 * pad) / Math.max((x1 - x0) * k, 1e-9)
  const height = Math.round((y1 - y0) * s + 2 * pad)
  const point = (lon: number, lat: number): [number, number] => [pad + (lon - x0) * k * s, pad + (y1 - lat) * s]
  const path = (b: Boundary) => polygons(b).map((poly) => poly.map((ring) =>
    ring.map((p, i) => { const [x, y] = point(p[0]!, p[1]!); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}` }).join('') + 'Z').join('')).join('')
  return { width, height, path, point }
}

export function centroid(b: Boundary): [number, number] {
  // Centro del mayor anillo exterior (aproximación para colocar la etiqueta).
  const rings = polygons(b).map((p) => p[0]!).sort((r1, r2) => r2.length - r1.length)
  const r = rings[0]!
  return [r.reduce((s, p) => s + p[0]!, 0) / r.length, r.reduce((s, p) => s + p[1]!, 0) / r.length]
}

