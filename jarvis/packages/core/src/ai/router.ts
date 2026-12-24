import type { AiSettings, TaskDivision } from '@jarvis/shared';
import { divisionOf } from '../agents/definitions';
import { classifyDivision } from '../agents/division';

/**
 * Repartidor de tareas entre modelos. Clasifica cada mensaje con reglas locales
 * (instantáneo y gratis: no gasta una llamada a la IA para decidir) y propone una
 * cadena de modelos, del preferido al de respaldo.
 *
 *  sencilla → Gemini Flash-Lite (gratis) → Claude Haiku → GPT Terra
 *  media    → GPT Terra → Claude Sonnet → Claude Opus
 *  compleja → Claude Opus → Claude Sonnet → GPT Terra
 *
 * Reglas extra: las acciones sobre el equipo (archivos, apps, comandos) van a Claude,
 * que usa mejor las herramientas; lo sensible nunca va al nivel gratuito de Google
 * (Google puede usar esos datos).
 */
export type Tier = 'simple' | 'medium' | 'complex';
export interface RouteCandidate { provider: string; model: string }
export interface RouteDecision { tier: Tier; reason: string; sensitive: boolean; action: boolean; web: boolean; chain: RouteCandidate[] }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const COMPLEX = /\b(planifica|plan de|estrategia|programa(r|me)?|codigo|script|depura|bug|refactoriza|arquitectura|crea(r|me)? (una|la|un) (web|pagina|app|aplicacion)|disena|investiga|analiza|compara|informe|paso a paso|optimiza|razona|demuestra|calcula .{20,}|negocio|contrato|presupuesto detallado)\b/;
const ACTION = /\b(archivo|archivos|carpeta|fichero|documento|abre|abrir|cierra|cerrar|ejecuta|ejecutar|comando|borra|borrar|elimina|mueve|mover|renombra|crea (el|un) archivo|guarda|escribe en|ventana|aplicacion|programa (abierto|instalado)|proceso|navegador|pagina web de)\b/;
const SIMPLE = /^(hola|buenas|buenos dias|buenas (tardes|noches)|gracias|vale|ok|adios|hasta luego|que tal|como estas)\b|\b(que hora|que dia|fecha|chiste|traduce|resume (esto|en una frase)|define|que significa|sinonimo|cuanto es \d)/;
const WEB = /\b(busca(r|me)? (en )?(internet|la web|google|online)|en internet|noticias|actualidad|ultima hora|hoy en dia|precio actual|cotizacion|que tiempo hace|horario de|telefono de|direccion de|web de|negocios de|tiendas? de|bares? (de|en))\b/;
const SENSITIVE = /\b(contrasena|password|clave|pin|dni|nie|pasaporte|tarjeta|iban|cuenta bancaria|banco|nomina|salud|medico|diagnostico|enfermedad|medicacion|terapia|abogado|denuncia|direccion de casa|telefono personal|secreto)\b/;

/** ¿El texto contiene datos sensibles? (contraseñas, banco, salud, identidad…) */
export const isSensitive = (text: string) => SENSITIVE.test(norm(text));

export function classify(message: string): Omit<RouteDecision, 'chain'> {
  const m = norm(message);
  const sensitive = SENSITIVE.test(m);
  const action = ACTION.test(m);
  const web = WEB.test(m);
  if (COMPLEX.test(m) || m.length > 700) return { tier: 'complex', reason: m.length > 700 ? 'mensaje largo' : 'tarea compleja', sensitive, action, web };
  if (action) return { tier: 'medium', reason: 'acción sobre el equipo', sensitive, action, web };
  if (web) return { tier: 'medium', reason: 'necesita buscar en internet', sensitive, action, web };
  if (SIMPLE.test(m) || m.length < 90) return { tier: 'simple', reason: 'consulta sencilla', sensitive, action, web };
  return { tier: 'medium', reason: 'consulta normal', sensitive, action, web };
}

export const M = {
  opus: { provider: 'anthropic', model: 'claude-opus-5-5' },
  sonnet: { provider: 'anthropic', model: 'claude-sonnet-5-5' },
  haiku: { provider: 'anthropic', model: 'claude-haiku-5-5' },
  terra: { provider: 'openai', model: 'gpt-6.1-terra' },
  local: { provider: 'ollama', model: 'local' },
} as const;

/**
 * Coloca la IA local (si está configurada): primera en lo sensible (los datos no salen del
 * equipo) y en lo sencillo si el usuario lo prefiere; si no, último respaldo gratis (sin Internet).
 */
function withLocal(chain: RouteCandidate[], o: { settings: AiSettings; sensitive?: boolean; simple?: boolean }): RouteCandidate[] {
  if (!o.settings.localModel) return chain;
  if (o.sensitive || (o.simple && o.settings.preferLocal)) return [M.local, ...chain];
  return [...chain, M.local];
}

/** Lo sencillo, del más barato al más caro. Con Gemini de pago, Haiku cuesta menos. */
const simpleChain = (google: RouteCandidate[], s: AiSettings): RouteCandidate[] => (s.googlePaid ? [M.haiku, ...google, M.terra, M.sonnet] : [...google, M.haiku, M.terra, M.sonnet]);

/** Cadena por nivel (la usan los agentes, que ya saben qué dificultad tiene su trabajo). */
export function chainForTier(tier: Tier, o: { settings: AiSettings; configured: Set<string>; freeModels: string[]; coolingDown: (c: RouteCandidate) => boolean; web?: boolean; action?: boolean }): RouteCandidate[] {
  const free = o.settings.allowFreeGoogle ? o.freeModels.map((model) => ({ provider: 'google', model })) : [];
  let chain: RouteCandidate[];
  // Gemini gratis también es el último respaldo en tareas medias y complejas (el modelo más capaz primero):
  // así JARVIS funciona aunque solo haya clave de Google.
  const freeStrong = [...free].reverse();
  if (o.web && o.settings.webSearch) chain = [...(tier === 'complex' ? [M.opus, M.sonnet] : [M.sonnet, M.opus]), ...freeStrong];
  else if (o.action) chain = [...(tier === 'complex' ? [M.opus, M.sonnet, M.terra] : [M.sonnet, M.opus, M.terra]), ...freeStrong];
  else if (tier === 'simple') chain = simpleChain(free, o.settings);
  else if (tier === 'medium') chain = [M.terra, M.sonnet, M.opus, ...freeStrong];
  else chain = [M.opus, M.sonnet, M.terra, ...freeStrong];
  chain = withLocal(chain, { settings: o.settings, simple: tier === 'simple' });
  const usable = chain.filter((x) => o.configured.has(x.provider) && !o.coolingDown(x));
  return usable.length ? usable : chain.filter((x) => o.configured.has(x.provider));
}

/**
 * Cadena de candidatos para una tarea. `freeModels` son los modelos gratuitos de Google
 * (en orden). Se filtran los proveedores sin clave y los modelos en pausa.
 */
export function route(
  message: string,
  opts: { settings: AiSettings; configured: Set<string>; freeModels: string[]; coolingDown: (c: RouteCandidate) => boolean },
): RouteDecision {
  const c = classify(message);
  const free = opts.settings.allowFreeGoogle && !c.sensitive ? opts.freeModels.map((model) => ({ provider: 'google', model })) : [];
  let chain: RouteCandidate[];
  const freeStrong = [...free].reverse();
  if (c.web && opts.settings.webSearch) {
    // Solo Claude tiene la búsqueda web integrada; sin Claude, Gemini responde sin buscar.
    chain = [...(c.tier === 'complex' ? [M.opus, M.sonnet] : [M.sonnet, M.opus]), ...freeStrong];
  } else if (c.action) {
    // Las herramientas las maneja mejor Claude; Gemini gratis como último respaldo.
    chain = [...(c.tier === 'complex' ? [M.opus, M.sonnet, M.terra] : [M.sonnet, M.opus, M.terra]), ...freeStrong];
  } else if (c.tier === 'simple') chain = simpleChain(free, opts.settings);
  else if (c.tier === 'medium') chain = [M.terra, M.sonnet, M.opus, ...freeStrong];
  else chain = [M.opus, M.sonnet, M.terra, ...freeStrong];
  chain = withLocal(chain, { settings: opts.settings, sensitive: c.sensitive, simple: c.tier === 'simple' });
  const usable = chain.filter((x) => opts.configured.has(x.provider) && !opts.coolingDown(x));
  // Si todo está en pausa, mejor intentarlo igualmente que no responder.
  const fallback = chain.filter((x) => opts.configured.has(x.provider));
  return { ...c, chain: usable.length ? usable : fallback };
}

// ───────────── JARVIS 2.0: papeles de los modelos y plan de ruta ─────────────

export type ModelRole = 'planner' | 'analyst' | 'classifier' | 'fast' | 'reviewer';
const ROLE_TIER: Record<ModelRole, Tier> = { planner: 'complex', analyst: 'complex', classifier: 'simple', fast: 'simple', reviewer: 'complex' };

/**
 * Cadena para un papel: primero el modelo que el usuario asignó a ese papel (Opus planifica,
 * GPT analiza, Haiku clasifica…) y detrás la cadena normal de su nivel como respaldo.
 */
export function chainForRole(
  role: ModelRole,
  o: { settings: AiSettings; configured: Set<string>; freeModels: string[]; coolingDown: (c: RouteCandidate) => boolean; lookup: (modelId: string) => RouteCandidate | null; action?: boolean },
): RouteCandidate[] {
  const preferred = o.settings.roles?.[role] ? o.lookup(o.settings.roles[role]) : null;
  const base = chainForTier(ROLE_TIER[role], o);
  const first = preferred && o.configured.has(preferred.provider) && !o.coolingDown(preferred) ? [preferred] : [];
  const seen = new Set<string>();
  return [...first, ...base].filter((c) => {
    const k = `${c.provider}/${c.model}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export type Priority = 'low' | 'normal' | 'high';
export interface RoutePlan {
  /** A qué parte de JARVIS va la petición (general si Jarvis Home está desactivado o no está claro). */
  division: TaskDivision;
  tier: Tier;
  reason: string;
  /** Papel del modelo principal. */
  role: ModelRole;
  /** Agente sugerido (null = responde JARVIS directamente). */
  agent: string | null;
  /** Agentes que intervendrían en una tarea combinada, en orden. */
  team: string[];
  /** Grupos de herramientas que probablemente hagan falta. */
  tools: string[];
  priority: Priority;
  /** Revisión del supervisor antes de entregar. */
  supervision: boolean;
  sensitive: boolean;
  /** Coste estimado en USD con el primer modelo de la cadena (aproximado). */
  estimatedCostUsd: number;
  chain: RouteCandidate[];
}

const HOME_RULES: { agent: string; re: RegExp; tools: string[] }[] = [
  { agent: 'cocina', re: /\b(receta|recetas|menu|menus|comida|comidas|cena|cenas|cenar|desayuno|cocinar|ingredientes)\b/, tools: ['recipes.*', 'menu.*'] },
  { agent: 'compras', re: /\b(la compra|compras|supermercado|despensa|nevera|ofertas?)\b/, tools: ['shopping.*', 'pantry.*'] },
  { agent: 'mantenimiento', re: /\b(averia|averias|reparar|reparacion|mantenimiento|limpieza|caldera|electrodomestic[oa]s?|lavadora)\b/, tools: ['maintenance.*', 'incidents.*'] },
  { agent: 'casa_inteligente', re: /\b(luz|luces|termostato|calefaccion|temperatura de casa|sensor|sensores|home assistant|persianas?|cerradura)\b/, tools: ['smarthome.*'] },
  { agent: 'finanzas_hogar', re: /\b(gastos?|presupuesto|recibos?|facturas?|cuentas de casa)\b/, tools: ['expenses.*', 'budgets.*'] },
  { agent: 'familia', re: /\b(familia|familiar|cumpleanos|hij[oa]s?|ninos|colegio|extraescolares)\b/, tools: ['events.*'] },
  { agent: 'asistente_personal', re: /\b(mi dia|resumen del dia|mi agenda|que tiempo|organiza(me)? (el|mi) dia)\b/, tools: ['home.overview', 'events.*'] },
  { agent: 'hogar', re: /\b(la casa|en casa|hogar|domestic[oa]s?|habitacion|habitaciones|plan semanal)\b/, tools: ['home.*', 'tasks.*'] },
];
const AGENT_RULES: { agent: string; re: RegExp; tools: string[] }[] = [
  { agent: 'citypulse', re: /\b(citypulse|ciudad|ciudades|municipio|nerja|torrox|barrio|zona|territori|mercado local|poblacion|turismo|oportunidad(es)? (en|de negocio)|abrir un negocio)/, tools: ['citypulse.*'] },
  { agent: 'equipo_pf', re: /\b(agentes? (de )?pf|equipo pf|pf (contact|commerce|email|project|quality|research|analysis|design|dev|marketing|client|finance|reports?)|campana|propuesta|captar|captacion|correos? comercial(es)?|ficha(s)? de contacto|datos de contacto|landing|pagina web para|maqueta|guia de estilo|informe (para|del) cliente|soporte|control de calidad)/, tools: ['pf.*'] },
  { agent: 'pf_business', re: /\b(pf business|pf digital|cliente|clientes|proyecto(s)? de la empresa|factura|ingresos|gastos|empresa|negocio|oportunidad(es)? comercial)/, tools: ['pfbusiness.*'] },
  { agent: 'boveda', re: /\b(boveda|mis apps|mis aplicaciones|catalogo de apps|que apps tengo)/, tools: ['boveda.*'] },
  { agent: 'orbita', re: /\b(orbita|recordatorio|recuerdame|avisame|recordar|agenda|calendario|cita)/, tools: ['orbita.*', 'calendar.*'] },
  { agent: 'monitor', re: /\b(esta(n)? (caid[ao]s?|online|funcionando)|disponibilidad|monitoriza|vigila mis|estado de mis (apps|aplicaciones|webs|servicios))/, tools: ['monitor.*'] },
  { agent: 'recuperacion', re: /\b(tareas? (fallidas?|interrumpidas?)|reintenta|recupera la tarea|continua la tarea)/, tools: ['recovery.*'] },
  { agent: 'planificador', re: /\b(haz(me)? un plan|plan de (accion|trabajo|proyecto)|planifica|por fases|hoja de ruta)/, tools: ['plans.*'] },
  { agent: 'finanzas', re: /\b(balance|gastos fijos|presupuesto de la empresa|mis cuentas|ingresos y gastos)/, tools: ['finance.*'] },
  { agent: 'informes', re: /\b(informe (diario|semanal|de la empresa|de mantenimiento)|resumen (del dia|de la semana))/, tools: ['routines.run'] },
  { agent: 'constructor_apps', re: /\b(desarrolla|repositorio|ensayo|banco de pruebas)/, tools: ['builder.*', 'fs.*'] },
  { agent: 'vision', re: /\b(imagen|captura|foto|pantallazo)/, tools: ['vision.*'] },
  { agent: 'conocimiento', re: /\b(mi cerebro|que sabes (de|sobre)|segundo cerebro|contradicciones)/, tools: ['brain.*'] },
  { agent: 'programador', re: /\b(codigo|programa(r|me)|script|bug|depura|refactoriza|compila)/, tools: ['fs.*', 'command.*'] },
  { agent: 'documental', re: /\b(documento|redacta|resume el archivo|informe escrito|carta|contrato)/, tools: ['fs.*'] },
  { agent: 'automatizacion', re: /\b(todos los (dias|lunes|martes|miercoles|jueves|viernes|sabados|domingos)|cada (dia|semana|mes|lunes|\d+ (horas|minutos))|programa (una|la) tarea|automatiza)/, tools: ['automations.*'] },
  { agent: 'investigador', re: /\b(investiga|busca informacion|averigua|fuentes|referencias|contrasta|verifica)/, tools: ['memory.search', 'web'] },
  { agent: 'analista', re: /\b(analiza|compara|evalua|pros y contras|conclusion|patron|rentab|viabilidad)/, tools: ['memory.search'] },
];
const URGENT = /\b(urgente|ya mismo|ahora mismo|cuanto antes|inmediatamente|emergencia)\b/;
const LOW = /\b(cuando puedas|sin prisa|mas adelante|algun dia)\b/;

/**
 * Plan de ruta completo (JARVIS 2.0): modelo, agente(s), herramientas, prioridad, supervisión y coste
 * estimado. Reglas locales: decidir no gasta ninguna llamada a la IA.
 */
export function routePlan(
  message: string,
  o: { settings: AiSettings; configured: Set<string>; freeModels: string[]; coolingDown: (c: RouteCandidate) => boolean; lookup: (modelId: string) => RouteCandidate | null; enabledAgents: string[]; homeActive?: boolean; price: (c: RouteCandidate) => { input: number; output: number } | null },
): RoutePlan {
  const base = route(message, o);
  const m = norm(message);
  // Con Jarvis Home activo, primero la división: así «los gastos de casa» no van a PF Business ni al revés.
  const division = o.homeActive ? classifyDivision(message) : 'general';
  const rules = !o.homeActive ? AGENT_RULES
    : [...(division === 'pf' ? [] : HOME_RULES), ...AGENT_RULES.filter((r) => division !== 'home' || divisionOf(r.agent) === 'core')];
  const matches = rules.filter((r) => r.re.test(m) && o.enabledAgents.includes(r.agent));
  const team = matches.map((r) => r.agent);
  const combined = team.length > 1 || (base.tier === 'complex' && /\b(y luego|despues|ademas|y (prepara|organiza|analiza|envia))\b/.test(m));
  let role: ModelRole = base.tier === 'simple' ? 'fast' : base.tier === 'complex' ? 'planner' : 'classifier';
  if (team[0] === 'analista' || /\b(segunda opinion|analiza|evalua)/.test(m)) role = 'analyst';
  if (combined) role = 'planner';
  // Lo sensible no sale hacia papeles que puedan usar Gemini gratis: se respeta la cadena de route().
  const chain = base.sensitive || base.web || base.action ? base.chain : chainForRole(role, o);
  const first = chain[0];
  const p = first ? o.price(first) : null;
  // Estimación: prompt de sistema + herramientas (~3k), el mensaje, y la salida según el nivel; × pasos.
  const steps = combined ? 6 : base.tier === 'complex' ? 3 : base.action ? 2 : 1;
  const inTok = 3000 + message.length / 3.5;
  const outTok = base.tier === 'simple' ? 300 : base.tier === 'medium' ? 900 : 2500;
  const estimatedCostUsd = p ? Math.round(((inTok * p.input + outTok * p.output) * steps) / 1_000_000 * 10_000) / 10_000 : 0;
  return {
    division, tier: base.tier, reason: base.reason, role,
    agent: team[0] ?? null, team: combined ? team : team.slice(0, 1),
    tools: [...new Set(matches.flatMap((r) => r.tools).concat(base.web ? ['web'] : []))],
    priority: URGENT.test(m) ? 'high' : LOW.test(m) ? 'low' : 'normal',
    supervision: combined || (base.tier === 'complex' && (team.length > 0 || base.action)),
    sensitive: base.sensitive, estimatedCostUsd, chain,
  };
}
