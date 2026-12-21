#!/usr/bin/env node
/**
 * Demostración de CITYPULSE como agente de JARVIS.
 *
 * NO es JARVIS: simula, con llamadas HTTP reales a la API v1, las peticiones que JARVIS
 * haría al agente CITYPULSE. Escribe una transcripción en Markdown.
 *
 * Uso:
 *   CITYPULSE_API_URL=https://<proyecto>.supabase.co/functions/v1/api-v1 \
 *   CITYPULSE_API_KEY=cp_xxxxxxxx_… \
 *   node scripts/jarvis-demo.mjs [salida.md]
 *
 * La clave necesita: stats:read, compare:read, data_status:read, places:read, prospects:write.
 * Al marcar un local para la demostración lo desmarca al final (queda en el historial).
 */
import { writeFileSync } from 'node:fs';

const BASE = process.env.CITYPULSE_API_URL;
const KEY = process.env.CITYPULSE_API_KEY;
if (!BASE || !KEY) {
  console.error('Faltan CITYPULSE_API_URL y CITYPULSE_API_KEY');
  process.exit(1);
}

const out = [];
const say = (s = '') => { out.push(s); console.log(s); };
let calls = 0;

async function api(method, path, body) {
  calls++;
  const started = Date.now();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${KEY}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, ms: Date.now() - started, json };
}

function step(n, user, request) {
  say(`## ${n}. «${user}»`);
  say();
  say(`JARVIS → CITYPULSE: \`${request}\``);
  say();
}
const meta = (r) => `_HTTP ${r.status} · ${r.ms} ms_`;
const table = (head, rows) => {
  say(`| ${head.join(' | ')} |`);
  say(`|${head.map(() => '---').join('|')}|`);
  for (const r of rows) say(`| ${r.map((c) => String(c ?? '').replace(/\|/g, '/')).join(' | ')} |`);
  say();
};
const cityName = (id) => ({ nerja: 'Nerja', torrox: 'Torrox' })[id] ?? id;
const prospectRows = (items) => items.map((p) => [p.position, cityName(p.city), p.name, p.category, p.need.label, p.score]);

say('# Demostración: JARVIS consulta al agente CITYPULSE');
say();
say(`Fecha: ${new Date().toISOString()} · API: \`/functions/v1/api-v1\``);
say();
say('> Simulación de las peticiones de JARVIS con llamadas reales a la API v1 de CITYPULSE (datos de producción).');
say('> Las frases entre comillas son ejemplos de lo que el usuario le pediría a JARVIS; JARVIS las traduce a estas llamadas.');
say();

// 1. Descubrimiento
{
  step(1, '¿Qué sabes hacer?', 'GET /v1/openapi.json');
  const r = await api('GET', '/v1/openapi.json');
  const paths = Object.entries(r.json?.paths ?? {}).flatMap(([p, ops]) => Object.entries(ops).map(([m, o]) => [`${m.toUpperCase()} ${p}`, o.summary, o['x-scope']]));
  say(meta(r));
  say();
  table(['Operación', 'Para qué sirve', 'Permiso'], paths);
}

// 2. Municipios
{
  step(2, '¿Qué municipios cubres?', 'GET /v1/cities');
  const r = await api('GET', '/v1/cities');
  say(meta(r));
  say();
  table(['Id', 'Municipio', 'Código INE', 'Provincia'], (r.json?.data ?? []).map((c) => [c.id, c.name, c.ineCode, c.province]));
}

// 3. Resumen de un municipio
{
  step(3, 'Dame los datos principales de Torrox', 'GET /v1/stats?city=torrox');
  const r = await api('GET', '/v1/stats?city=torrox');
  say(meta(r));
  say();
  const ind = r.json?.data?.indicators?.indicators ?? [];
  table(['Indicador', 'Valor', 'Periodo', 'Naturaleza', 'Fuente'],
    ind.slice(0, 8).map((i) => [i.name, `${Number(i.value).toLocaleString('es-ES')} ${i.unit}`, i.periodEnd, i.nature, i.source?.name]));
  const sectors = r.json?.data?.sectors?.sectors ?? [];
  say(`Negocios registrados por sector (fuentes cargadas, no el censo real): ${sectors.slice(0, 5).map((s) => `${s.sector} ${s.registered}`).join(', ')}…`);
  say();
}

// 4. Comparación
{
  step(4, 'Compara Nerja y Torrox', 'GET /v1/compare?cities=nerja,torrox');
  const r = await api('GET', '/v1/compare?cities=nerja,torrox');
  say(meta(r));
  say();
  const rows = (r.json?.data?.cities ?? []).map((c) => {
    const get = (code) => c.indicators?.indicators?.find((i) => i.code === code);
    const v = (code) => { const i = get(code); return i ? `${Number(i.value).toLocaleString('es-ES')} (${i.periodEnd})` : 'sin dato'; };
    return [cityName(c.city), v('population.total'), v('employment.registered_unemployed'), v('economy.household_income_mean')];
  });
  table(['Municipio', 'Población', 'Paro registrado', 'Renta media por hogar (€)'], rows);
  say(`Nota de CITYPULSE: ${r.json?.data?.note ?? ''}`);
  say();
}

// 5. Top 20 prospectos
let top;
{
  step(5, 'Hazme un listado de 20 locales de Nerja y Torrox que puedan necesitar una web, una app o una automatización',
    'GET /v1/prospects?cities=nerja,torrox&limit=20');
  const r = await api('GET', '/v1/prospects?cities=nerja,torrox&limit=20');
  top = r.json?.data;
  say(`${meta(r)} · ${top?.candidates} candidatos · método ${top?.method?.version}`);
  say();
  table(['#', 'Municipio', 'Local', 'Categoría', 'Posible necesidad (hipótesis)', 'Puntos'], prospectRows(top?.items ?? []));
  const p = top?.items?.[0];
  if (p) {
    say(`Por qué «${p.name}» tiene ${p.score} puntos:`);
    for (const b of p.scoreBreakdown) say(`- +${b.points} · ${b.evidence} (${b.nature})`);
    say();
  }
  say('Avisos que CITYPULSE devuelve con la lista (JARVIS debe transmitirlos):');
  for (const n of top?.notes ?? []) say(`- ${n}`);
  say();
}

// 6. Siguientes 20
{
  step(6, 'Dame los siguientes 20', `GET /v1/prospects?cities=nerja,torrox&limit=20&offset=${top?.nextOffset}`);
  const r = await api('GET', `/v1/prospects?cities=nerja,torrox&limit=20&offset=${top?.nextOffset}`);
  const items = r.json?.data?.items ?? [];
  const repeated = items.filter((i) => top.items.some((t) => t.ref === i.ref)).length;
  say(`${meta(r)} · repetidos respecto a la página anterior: ${repeated}`);
  say();
  table(['#', 'Municipio', 'Local', 'Categoría', 'Posible necesidad (hipótesis)', 'Puntos'], prospectRows(items));
}

// 7. Filtro por necesidad
{
  step(7, 'Solo los que puedan necesitar reserva de citas, los 5 mejores de Torrox', 'GET /v1/prospects?cities=torrox&need=citas&limit=5');
  const r = await api('GET', '/v1/prospects?cities=torrox&need=citas&limit=5');
  say(`${meta(r)} · ${r.json?.data?.candidates} candidatos con esa necesidad en Torrox`);
  say();
  table(['#', 'Local', 'Categoría', 'Dirección', 'Puntos'], (r.json?.data?.items ?? []).map((p) => [p.position, p.name, p.category,
    [p.address?.street, p.address?.number].filter(Boolean).join(' ') || 'sin dirección en la fuente', p.score]));
}

// 8. Marcar como contactado
const first = top?.items?.[0];
{
  step(8, `Ya he hablado con ${first?.name}: márcalo como contactado`, `POST /v1/prospects/${first?.ref}/status  {"status":"contacted"}`);
  const r = await api('POST', `/v1/prospects/${first?.ref}/status`, { status: 'contacted' });
  say(meta(r));
  say();
  say(`Respuesta: estado \`${r.json?.data?.status}\`, anterior \`${r.json?.data?.previous ?? 'ninguno'}\`, firmado por \`${r.json?.data?.setBy}\`.`);
  say();
}

// 9. La lista ya no lo incluye
{
  step(9, 'Vuelve a darme los 20', 'GET /v1/prospects?cities=nerja,torrox&limit=20');
  const r = await api('GET', '/v1/prospects?cities=nerja,torrox&limit=20');
  const items = r.json?.data?.items ?? [];
  const gone = !items.some((i) => i.ref === first?.ref);
  const entered = items.filter((i) => !top.items.some((t) => t.ref === i.ref)).map((i) => i.name);
  say(`${meta(r)} · candidatos: ${r.json?.data?.candidates} (antes ${top?.candidates}) · marcados: ${r.json?.data?.marked}`);
  say();
  say(`- «${first?.name}» ${gone ? 'ya no aparece' : 'SIGUE APARECIENDO (error)'}.`);
  say(`- Entra en la lista: ${entered.join(', ') || 'ninguno'}.`);
  say();
}

// 10. Error claro
{
  step(10, 'Dame los que necesiten «vender más»', 'GET /v1/prospects?need=vender');
  const r = await api('GET', '/v1/prospects?need=vender');
  say(meta(r));
  say();
  say(`CITYPULSE no inventa una categoría; responde: «${r.json?.error?.message}». JARVIS puede reformular con una necesidad válida.`);
  say();
}

// 11. Frescura de datos
{
  step(11, '¿Cómo de actualizados están los datos?', 'GET /v1/data-status');
  const r = await api('GET', '/v1/data-status');
  say(meta(r));
  say();
  const src = Array.isArray(r.json?.data) ? r.json.data : [];
  table(['Fuente', 'Última ejecución correcta'], src.map((s) => {
    const ok = (s.lastRuns ?? []).filter((x) => x.status === 'succeeded').map((x) => x.finishedAt).sort().pop();
    return [s.name, ok ? ok.slice(0, 16).replace('T', ' ') : 'sin ejecuciones'];
  }));
}

// Limpieza
{
  const r = await api('POST', `/v1/prospects/${first?.ref}/status`, { status: 'none' });
  say('---');
  say();
  say(`Limpieza de la demostración: «${first?.name}» desmarcado (HTTP ${r.status}). El historial conserva ambas marcas.`);
  say();
  say(`Total: ${calls} llamadas a la API.`);
}

const file = process.argv[2];
if (file) writeFileSync(file, out.join('\n') + '\n');
