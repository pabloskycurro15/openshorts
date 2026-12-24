import type { OfficeAgent, OfficeField, OfficeFound } from '@jarvis/shared';

/** CityPulse en la casa 3D: qué está consultando y qué se le puede pedir desde su sala. */
const WORK: Record<string, string> = {
  prospects: 'Buscando negocios', places: 'Buscando locales', mark_prospect: 'Marcando un negocio', cities: 'Mirando sus municipios', zones: 'Mirando las zonas',
  stats: 'Leyendo estadísticas', compare: 'Comparando municipios', opportunities: 'Buscando oportunidades', opportunity: 'Leyendo una oportunidad', data_status: 'Revisando sus datos', report: 'Abriendo un informe',
};
const cityName = (id: string) => id.replace(/(^|-)\p{L}/gu, (m) => m.toUpperCase()).replace(/-/g, ' ');

/** `what` es una herramienta (citypulse.prospects) o una ruta de su API (/v1/prospects). */
export function cityWork(what: string, args: { cities?: string | string[]; city?: string }): { doing: string; about: string | null } {
  const key = what.replace(/^(citypulse\.|\/v1\/)/, '').replace(/-/g, '_');
  const cities = [args.cities ?? args.city ?? []].flat().join(',').split(',').filter(Boolean).slice(0, 6);
  return { doing: WORK[key] ?? 'Consultando sus datos', about: cities.length ? cities.map(cityName).join(', ').slice(0, 120) : null };
}

const FIELDS: OfficeField[] = [
  { key: 'city', label: 'Municipio', required: true, placeholder: 'Nerja' },
  { key: 'need', label: 'Qué podrían necesitar', options: [['citas', 'Reservar citas'], ['restauracion', 'Restaurantes y bares'], ['pedidos', 'Pedidos'], ['alojamiento', 'Alojamientos'], ['socios', 'Socios y clases'], ['servicios', 'Servicios'], ['comercio', 'Tiendas']] },
  { key: 'count', label: 'Cuántos', placeholder: '10' },
];

export const cityRoom = (connected: boolean) => ({
  id: 'citypulse' as const, name: 'CityPulse', role: 'Negocios, zonas y estadísticas de los municipios que tiene cargados, siempre con su fuente.', model: null,
  missing: connected ? [] : ['Su dirección y su clave'], installed: true, running: connected, starting: false, busy: false, lastError: null, unplugged: !connected,
  order: connected ? { label: 'Buscar negocios', note: 'Posibles clientes que podrían necesitar web, app o automatización. La necesidad es una hipótesis.', fields: FIELDS } satisfies OfficeAgent['order'] : null,
});

type Item = { name?: string; category?: string; address?: { street?: string; number?: string }; web?: { status?: string }; need?: { label?: string } };
/** Encargo de la persona desde la sala. `search` pasa por la herramienta de siempre, con sus permisos y su registro. */
export async function cityOrder(raw: Record<string, string>, search: (args: Record<string, unknown>) => Promise<unknown>): Promise<{ found: OfficeFound[]; note: string }> {
  const city = (raw.city ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!city) throw new Error('Falta «Municipio»');
  const need = (raw.need ?? '').trim();
  if (need && !FIELDS[1]!.options!.some(([k]) => k === need)) throw new Error('Elige una opción en «Qué podrían necesitar»');
  const limit = Math.min(50, Math.max(1, Math.trunc(Number(raw.count)) || 10));
  const { data } = (await search({ cities: [city], limit, ...(need ? { needs: [need], perNeed: limit } : {}) })) as { data?: { items?: Item[]; candidates?: number } };
  const found = (data?.items ?? []).filter((i) => i.name).map((i) => ({
    name: i.name!,
    detail: [[i.address?.street, i.address?.number].filter(Boolean).join(' '), i.web?.status === 'not_listed' ? 'no consta su web' : i.web?.status === 'listed' ? 'ya tiene web' : '', i.need?.label ? `podría necesitar: ${i.need.label}` : ''].filter(Boolean).join(' · '),
  }));
  const note = !found.length ? `CityPulse no tiene negocios así en ${cityName(city)}. No significa que no existan.`
    : `${found.length}${data?.candidates && data.candidates > found.length ? ` de ${data.candidates} posibles` : ''}. Que no conste su web no prueba que no la tengan: compruébalo antes de escribirles.`;
  return { found, note };
}
