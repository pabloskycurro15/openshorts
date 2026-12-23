import { z } from 'zod';
import { defineTool } from '../tools/registry';
import type { ConnectorCtx, ConnectorDef } from './framework';
import { jsonFetch } from './http';

type HaState = { entity_id: string; state: string; attributes?: Record<string, unknown>; last_changed?: string };

/** Dispositivo normalizado: otro sistema (p. ej. un puente de Apple Home) solo tendría que devolver esto. */
export interface SmartDevice { id: string; name: string; domain: string; state: string; unit: string | null; area: null; sensitive: boolean; attributes: Record<string, unknown>; changedAt: string | null }

/** Lo que el conector necesita de un sistema domótico. Home Assistant es la primera implementación. */
export interface SmartHomeProvider {
  list(): Promise<SmartDevice[]>;
  call(domain: string, service: string, data: Record<string, unknown>): Promise<void>;
}

const SENSITIVE = ['lock', 'alarm_control_panel', 'cover', 'valve', 'siren'];
/** Dicen dónde está la gente o la graban: solo si se escriben una a una en los ajustes. */
const PERSONAL = ['person', 'device_tracker', 'camera', 'calendar', 'zone', 'todo'];
const SENSORS = ['sensor', 'binary_sensor', ...PERSONAL];
const CONTROL: Record<string, string[]> = {
  light: ['turn_on', 'turn_off'], switch: ['turn_on', 'turn_off'], fan: ['turn_on', 'turn_off'], input_boolean: ['turn_on', 'turn_off'],
  media_player: ['turn_on', 'turn_off'], climate: ['turn_on', 'turn_off', 'set_temperature'],
};
const SENSITIVE_SERVICES: Record<string, string[]> = {
  lock: ['lock', 'unlock'], cover: ['open_cover', 'close_cover', 'stop_cover'], valve: ['open_valve', 'close_valve'], siren: ['turn_on', 'turn_off'],
  alarm_control_panel: ['alarm_arm_home', 'alarm_arm_away', 'alarm_disarm'],
};
const SHOWN = ['brightness', 'temperature', 'current_temperature', 'hvac_action', 'current_position', 'device_class', 'media_title', 'percentage'];
const ENTITY = z.string().regex(/^[a-z_]+\.[a-z0-9_]+$/, 'Usa el id de Home Assistant, p. ej. light.salon');
const domainOf = (id: string) => id.split('.')[0]!;

const list = (v: string | undefined) => (v ?? '').split(/[,\n;]/).map((x) => x.trim().toLowerCase()).filter(Boolean);
/** «light.salon» o «light.*». */
const matches = (patterns: string[], id: string) => patterns.some((p) => p === id || (p.endsWith('.*') && id.startsWith(p.slice(0, -1))));

/** Sin cifrado solo dentro de casa: el token no puede viajar en claro por Internet. */
export function checkUrl(raw: string): string {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error('La dirección no es válida (ejemplo: http://homeassistant.local:8123)'); }
  const h = u.hostname;
  const local = h === 'localhost' || h.endsWith('.local') || h.endsWith('.lan') || h.endsWith('.home.arpa') || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d/.test(h) || /^\[(::1|f[cd])/i.test(h);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new Error('Fuera de tu red local usa https://: el token viajaría sin cifrar');
  if (u.username || u.password) throw new Error('No pongas usuario ni contraseña en la dirección');
  return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
}

function provider(ctx: ConnectorCtx): SmartHomeProvider {
  const call = <T>(path: string, init: RequestInit = {}) => {
    const token = ctx.get('token');
    if (!token || !ctx.get('url')) throw new Error('Falta configurar la dirección y el token de Home Assistant');
    return jsonFetch<T>(ctx.fetch, `${checkUrl(ctx.get('url')!)}${path}`, { ...init, redirect: 'error', timeoutMs: 15_000, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
  };
  return {
    async list() {
      return (await call<HaState[]>('/api/states')).map((s) => {
        const a = s.attributes ?? {};
        const domain = domainOf(s.entity_id);
        return { id: s.entity_id, name: typeof a.friendly_name === 'string' ? a.friendly_name : s.entity_id, domain, state: s.state, unit: typeof a.unit_of_measurement === 'string' ? a.unit_of_measurement : null, area: null,
          sensitive: SENSITIVE.includes(domain), attributes: Object.fromEntries(SHOWN.filter((k) => a[k] !== undefined && a[k] !== null).map((k) => [k, a[k]])), changedAt: s.last_changed ?? null };
      });
    },
    async call(domain, service, data) { await call(`/api/services/${domain}/${service}`, { method: 'POST', body: JSON.stringify(data) }); },
  };
}

export function homeAssistantConnector(active: () => boolean): ConnectorDef {
  const visible = (ctx: ConnectorCtx, id: string) => {
    const d = domainOf(id);
    if (PERSONAL.includes(d)) return list(ctx.get('sensors')).includes(id);
    if (SENSORS.includes(d)) return matches(list(ctx.get('sensors')), id);
    return matches(list(ctx.get('devices')), id);
  };
  const devices = async (ctx: ConnectorCtx) => (await provider(ctx).list()).filter((d) => visible(ctx, d.id));
  const act = async (ctx: ConnectorCtx, entity: string, service: string, extra: Record<string, unknown> = {}) => {
    if (!visible(ctx, entity)) throw new Error(`«${entity}» no está en la lista de dispositivos autorizados del conector`);
    const p = provider(ctx);
    if (!(await p.list()).some((d) => d.id === entity)) throw new Error(`Home Assistant no tiene «${entity}»`);
    await p.call(domainOf(entity), service, { entity_id: entity, ...extra });
    // Se devuelve lo que dice el aparato después, no lo que se pidió.
    const after = (await p.list()).find((d) => d.id === entity);
    return { requested: service, state: after?.state ?? 'desconocido', attributes: after?.attributes ?? {}, note: 'Estado leído justo después; algunos aparatos tardan unos segundos.' };
  };
  const space = { space: 'home' as const };
  const need = () => { if (!active()) throw new Error('Activa antes Jarvis Home en la sección Hogar'); };

  return {
    id: 'homeassistant',
    name: 'Home Assistant (casa inteligente)',
    description: 'Consulta y maneja los dispositivos que autorices: luces, clima, enchufes, sensores y rutinas. Lo sensible (cerraduras, alarma, puertas, persianas, agua) pide siempre el PIN de un adulto.',
    official: true,
    warning: 'El equipo donde corre JARVIS debe poder llegar a tu Home Assistant. El token da acceso completo a tu casa: crea un usuario de Home Assistant sin permisos de administrador solo para JARVIS.',
    docsUrl: 'https://developers.home-assistant.io/docs/api/rest/',
    fields: [
      { key: 'url', label: 'Dirección', secret: false, required: true, placeholder: 'http://homeassistant.local:8123' },
      { key: 'token', label: 'Token de acceso de larga duración', secret: true, required: true, help: 'Home Assistant → tu perfil → Seguridad → Tokens de acceso de larga duración.' },
      { key: 'devices', label: 'Dispositivos autorizados', secret: false, required: false, default: 'light.*, climate.*', help: 'Separados por comas: «light.salon» o «light.*». Las cerraduras y puertas también hay que añadirlas aquí.' },
      { key: 'sensors', label: 'Sensores autorizados', secret: false, required: false, placeholder: 'sensor.temperatura_salon', help: 'Solo se leen los que escribas. Personas, cámaras y localizadores, uno a uno.' },
      { key: 'routines', label: 'Rutinas sin PIN', secret: false, required: false, placeholder: 'scene.cena', help: 'Escenas y scripts que se pueden lanzar sin PIN. Las demás lo piden: podrían abrir una puerta.' },
    ],
    async test(ctx) {
      checkUrl(ctx.get('url') ?? '');
      const all = await provider(ctx).list();
      return { ok: true, detail: `Conectado: ${all.filter((d) => visible(ctx, d.id)).length} de ${all.length} dispositivos autorizados` };
    },
    tools: (ctx) => [
      defineTool({ ...space, name: 'smarthome.devices', description: 'Dispositivos y sensores autorizados, con su estado real en este momento. Filtra por tipo (light, climate, sensor…) o por nombre.',
        parameters: z.object({ domain: z.string().max(40).optional(), query: z.string().max(80).optional() }).strict(), permissions: ['connector.homeassistant.read'], risk: 'low', sideEffects: false, risks: ['Muestra a la IA el estado de tu casa'], returns: 'Lista de dispositivos.',
        async execute(a) { need(); const q = a.query?.toLowerCase(); return (await devices(ctx)).filter((d) => (!a.domain || d.domain === a.domain) && (!q || `${d.id} ${d.name}`.toLowerCase().includes(q))).slice(0, 200); } }),
      defineTool({ ...space, name: 'smarthome.control', description: 'Enciende, apaga o regula luces, enchufes, ventiladores, multimedia o clima autorizados.',
        parameters: z.object({ entity: ENTITY, action: z.enum(['turn_on', 'turn_off', 'set_temperature']), brightness: z.number().int().min(1).max(100).optional().describe('% (luces)'), temperature: z.number().min(5).max(30).optional().describe('°C (clima)') }).strict(),
        permissions: ['connector.homeassistant.control'], risk: 'medium', sideEffects: true, risks: ['Cambia un aparato de tu casa'], returns: 'Estado del aparato después de actuar.',
        async execute(a) {
          need();
          const d = domainOf(a.entity);
          if (!CONTROL[d]?.includes(a.action)) throw new Error(SENSITIVE.includes(d) ? 'Es un dispositivo sensible: usa smarthome.sensitive' : `«${a.action}» no se puede usar con ${d}`);
          if (a.action === 'set_temperature' && a.temperature === undefined) throw new Error('Indica la temperatura');
          return act(ctx, a.entity, a.action, { ...(d === 'light' && a.action === 'turn_on' && a.brightness ? { brightness_pct: a.brightness } : {}), ...(a.action === 'set_temperature' ? { temperature: a.temperature } : {}) });
        } }),
      defineTool({ ...space, name: 'smarthome.routine', description: 'Lanza una escena o un script de Home Assistant (p. ej. scene.cena). Si no está en la lista de rutinas sin PIN, lo autoriza un adulto.',
        parameters: z.object({ id: z.string().regex(/^(scene|script)\.[a-z0-9_]+$/, 'Usa scene.… o script.…') }).strict(), adult: (a: { id: string }) => !list(ctx.get('routines')).includes(a.id),
        permissions: ['connector.homeassistant.control'], risk: 'medium', sideEffects: true, risks: ['Lanza una rutina que puede cambiar varios aparatos'], returns: 'Confirmación de que Home Assistant la aceptó.',
        async execute(a) { need(); const p = provider(ctx); if (!(await p.list()).some((d) => d.id === a.id)) throw new Error(`Home Assistant no tiene «${a.id}»`); await p.call(domainOf(a.id), 'turn_on', { entity_id: a.id }); return { launched: a.id }; } }),
      defineTool({ ...space, name: 'smarthome.sensitive', description: 'Acciones sensibles: cerraduras, alarma, puertas, persianas, agua y sirenas. Siempre las autoriza un adulto con su PIN.',
        parameters: z.object({ entity: ENTITY, action: z.string().max(40) }).strict(), adult: () => true,
        permissions: ['connector.homeassistant.sensitive'], risk: 'critical', sideEffects: true, risks: ['Afecta a la seguridad de tu casa'], returns: 'Estado del aparato después de actuar.',
        async execute(a) { need(); const d = domainOf(a.entity); if (!SENSITIVE_SERVICES[d]?.includes(a.action)) throw new Error(`Acción no admitida para ${d}. Opciones: ${(SENSITIVE_SERVICES[d] ?? []).join(', ') || 'ninguna'}`); return act(ctx, a.entity, a.action); } }),
    ],
  };
}
