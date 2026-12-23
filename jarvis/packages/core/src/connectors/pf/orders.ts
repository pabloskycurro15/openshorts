import type { OfficeField } from '@jarvis/shared';
import type { PfId } from './catalog';

/** Una petición al agente: consulta (GET) o encargo (POST). */
export type PfCall = (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) => Promise<Record<string, unknown>>;
type Values = Record<string, string>;
interface Order { label: string; note?: string; fields: OfficeField[]; run: (v: Values, call: PfCall) => Promise<unknown> }

const name = { key: 'name', label: 'Negocio', required: true, placeholder: 'Nombre del negocio' };
const sector = { key: 'sector', label: 'A qué se dedica', placeholder: 'Panadería, peluquería…' };
const city = { key: 'city', label: 'Municipio' };
const lines = (s: string | undefined) => (s ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
const some = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && !(Array.isArray(v) && !v.length)));
const business = (v: Values) => some({ name: v.name, sector: v.sector, city: v.city });
const euros = (s: string) => {
  const n = Number(s.replace(/[€\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  if (!(n > 0)) throw new Error('Escribe el importe en euros, por ejemplo 250 o 99,90');
  return n;
};
const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
/** El cliente de ese nombre; si no existe todavía, se da de alta. */
async function client(call: PfCall, v: Values): Promise<string> {
  const found = ((await call('GET', '/v1/clients')).items as { id: string; name: string }[] | undefined)?.find((c) => norm(c.name) === norm(v.name));
  if (found) return found.id;
  const r = await call('POST', '/v1/clients', some({ name: v.name, sector: v.sector }));
  const id = (r.id ?? (r.client as { id?: string } | undefined)?.id) as string | undefined;
  if (!id) throw new Error('No se ha podido dar de alta el cliente');
  return id;
}

/** Un encargo sencillo por agente, para darle trabajo desde su sala sin necesitar IA. Lo demás se le pide a JARVIS. */
export const PF_ORDERS: Partial<Record<PfId, Order>> = {
  'contact-researcher': { label: 'Buscar los contactos de un negocio', note: 'Mira páginas públicas: necesita Internet.', fields: [name, { ...city, required: true }, { key: 'web', label: 'Su web, si la sabes', placeholder: 'https://' }],
    run: (v, c) => c('POST', '/v1/tasks', { businesses: [some({ name: v.name, city: v.city, website: v.web })] }) },
  commerce: { label: 'Buscar oportunidades', note: 'Trabaja con los negocios que ya tenga, o con los de CityPulse si está conectado.', fields: [{ key: 'category', label: 'Tipo de negocio', required: true, placeholder: 'Peluquerías' }, { ...city, required: true }, { key: 'count', label: 'Cuántos', placeholder: '20' }],
    run: (v, c) => c('POST', '/v1/tasks', { request: some({ category: v.category, municipality: v.city, count: v.count ? Math.min(100, Math.max(1, Math.trunc(Number(v.count)) || 20)) : undefined }) }) },
  'email-writer': { label: 'Redactar un correo comercial', note: 'Escribe el borrador. No lo envía.', fields: [name, sector, city, { key: 'email', label: 'Su correo' }, { key: 'serviceId', label: 'Qué le ofreces', required: true, options: [] }],
    run: (v, c) => c('POST', '/v1/tasks', { businesses: [some({ ...business(v), email: v.email })], serviceId: v.serviceId }) },
  'project-manager': { label: 'Planificar un proyecto', fields: [{ key: 'title', label: 'Nombre del proyecto' }, { key: 'request', label: 'Qué hay que conseguir', long: true, required: true, placeholder: 'Una web con reservas para una peluquería, en un mes…' }],
    run: (v, c) => c('POST', '/v1/projects', some({ title: v.title, request: v.request })) },
  quality: { label: 'Revisar un texto o una web', fields: [{ key: 'title', label: 'Qué es', required: true, placeholder: 'Correo para un cliente' }, { key: 'workType', label: 'Tipo', required: true, options: [['documento', 'Documento'], ['email', 'Correo'], ['web', 'Página web (HTML)'], ['propuesta', 'Propuesta'], ['generico', 'Otro']] }, { key: 'request', label: 'Qué se había pedido', required: true }, { key: 'result', label: 'El trabajo, pegado aquí', long: true, required: true }],
    run: (v, c) => c('POST', '/v1/reviews', { sourceAgent: 'persona', title: v.title, workType: v.workType, request: v.request, result: v.result }) },
  research: { label: 'Investigar una pregunta', note: 'Lee solo las páginas o el documento que le indiques.', fields: [{ key: 'question', label: 'Pregunta', required: true }, { key: 'sources', label: 'Páginas, una por línea', long: true, placeholder: 'https://' }, { key: 'document', label: 'O pega aquí un documento', long: true }],
    run: (v, c) => {
      if (!v.sources && !v.document) throw new Error('Indícale alguna página o pega un documento: no se inventa las respuestas');
      return c('POST', '/v1/tasks', { type: 'investigacion', input: some({ question: v.question, sources: lines(v.sources), document: v.document, documentTitle: v.document ? 'Documento pegado' : undefined }) });
    } },
  analysis: { label: 'Analizar una tabla', fields: [{ key: 'question', label: 'Qué quieres saber', required: true, placeholder: '¿Qué servicio vende más?' }, { key: 'source', label: 'De dónde salen los datos', required: true, placeholder: 'Ventas de mi tienda' }, { key: 'csv', label: 'La tabla en CSV', long: true, required: true, placeholder: 'fecha;servicio;importe' }],
    run: (v, c) => c('POST', '/v1/tasks', { type: 'analisis', input: { question: v.question, source: { label: v.source }, csv: v.csv } }) },
  design: { label: 'Crear una guía de estilo', fields: [name, sector, { key: 'style', label: 'Estilo', options: [['cercana', 'Cercano'], ['moderna', 'Moderno'], ['elegante', 'Elegante']] }],
    run: (v, c) => c('POST', '/v1/tasks', { type: 'identidad', input: some({ business: business(v), style: v.style }) }) },
  dev: { label: 'Construir una web', note: 'Lo que falte queda marcado en la web. No la publica.', fields: [name, sector, city, { key: 'headline', label: 'Titular' }, { key: 'intro', label: 'Presentación', long: true }, { key: 'services', label: 'Servicios, uno por línea', long: true }],
    run: (v, c) => c('POST', '/v1/tasks', { type: 'web', input: some({ business: business(v), headline: v.headline, intro: v.intro, services: lines(v.services).map((s) => ({ name: s })) }) }) },
  marketing: { label: 'Preparar una campaña', note: 'No publica ni gasta.', fields: [name, sector, { key: 'briefing', label: 'Qué quieres conseguir', long: true, required: true, placeholder: 'Más reservas en Instagram durante enero, con 200 € de presupuesto…' }],
    run: async (v, c) => c('POST', '/v1/campaigns', { clientId: await client(c, v), briefing: v.briefing }) },
  'client-support': { label: 'Registrar una consulta', note: 'Prepara la respuesta. No la envía.', fields: [{ ...name, label: 'Cliente' }, { key: 'subject', label: 'Asunto', required: true }, { key: 'message', label: 'Qué dice el cliente', long: true, required: true }],
    run: async (v, c) => c('POST', '/v1/tickets', { clientId: await client(c, v), subject: v.subject, message: v.message }) },
  finance: { label: 'Apuntar un movimiento', note: 'Solo lo anota: no mueve dinero.', fields: [{ key: 'kind', label: 'Qué es', required: true, options: [['ingreso:cobrado', 'Ingreso cobrado'], ['ingreso:facturado', 'Factura por cobrar'], ['gasto:pagado', 'Gasto pagado']] }, { key: 'concept', label: 'Concepto', required: true }, { key: 'amount', label: 'Importe en euros', required: true }],
    run: (v, c) => { const [kind, status] = v.kind!.split(':'); return c('POST', '/v1/movements', { kind, status, concept: v.concept, amount: euros(v.amount!) }); } },
  reports: { label: 'Preparar un informe', note: 'Antes lee los resultados de los demás agentes. No lo envía.', fields: [{ key: 'type', label: 'Cuál', required: true, options: [['semanal', 'De la semana'], ['diario', 'De hoy']] }],
    run: (v, c) => c('POST', '/v1/tasks', { type: 'sincronizar_y_generar', input: { type: v.type } }) },
};

/** Lo que ve la interfaz: qué se le puede encargar desde su sala. */
export function orderForm(id: PfId, services: [string, string][]) {
  const o = PF_ORDERS[id];
  if (!o) return null;
  return { label: o.label, note: o.note ?? null, fields: o.fields.map((f) => (f.key === 'serviceId' ? { ...f, options: services } : f)) };
}

export async function placeOrder(id: PfId, raw: Values, services: [string, string][], call: PfCall) {
  const o = PF_ORDERS[id];
  if (!o) throw new Error('A este agente no se le encarga nada desde aquí');
  const v: Values = {};
  for (const f of orderForm(id, services)!.fields) {
    const x = (raw[f.key] ?? '').trim();
    if (f.key === 'serviceId' && !services.length) throw new Error('Primero rellena los datos de tu agencia en Agentes → Agentes PF');
    if (f.required && !x) throw new Error(`Falta «${f.label}»`);
    if (x && f.options && !f.options.some(([k]) => k === x)) throw new Error(`Elige una opción en «${f.label}»`);
    if (x) v[f.key] = x;
  }
  return o.run(v, call);
}
