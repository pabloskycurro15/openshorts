import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { HomeSettings, type HomeSnapshot, type HouseAgent, type HouseState, type IntegrationStatus, type OfficeState, type Principal, type ToolResult } from '@jarvis/shared';
import type { Jarvis } from '../app';
import { AGENTS, isMain } from '../agents/definitions';
import { AdultAuthError, HOME_GRANTS } from '../home/access';
import { PF_IDS } from '../connectors/pf/catalog';
import { cityOrder } from '../connectors/citypulse-office';
import { placeOrder } from '../connectors/pf/orders';
import { plain } from '../connectors/pf/live';
import { overview } from '../home/tools';
import { addDays } from '../home/store';

const USER: Principal = { kind: 'user', id: 'owner' };

/** Estado real de los agentes por zonas: la casa 3D enseña los agentes PF con officeState. */
export function houseState(j: Jarvis): HouseState {
  const p = j.tasks.presence.all();
  const view = (id: string): HouseAgent => {
    const a = AGENTS.find((x) => x.id === id)!;
    return { id, name: a.name, ...p.get(id)!, paused: !j.tasks.isEnabled(id), needsSetup: j.tasks.needs(a) };
  };
  const zone = (d: 'pf' | 'home') => AGENTS.filter((a) => a.division === d && isMain(a.id)).map((a) => view(a.id));
  const active = j.tasks.list().filter((t) => ['planning', 'running', 'reviewing'].includes(t.status)).length;
  return {
    updatedAt: new Date().toISOString(),
    core: { state: j.permissions.isLockdown() ? 'offline' : active ? 'executing' : 'idle', activeTasks: active, pendingApprovals: j.tools.listApprovals('pending').length, lockdown: j.permissions.isLockdown() },
    zones: [{ id: 'pf', name: 'JARVIS PF', active: true, agents: zone('pf') }, { id: 'home', name: 'JARVIS HOME', active: j.home.active(), agents: zone('home') }],
    shared: AGENTS.filter((a) => !isMain(a.id)).map((a) => view(a.id)),
  };
}

/** La casa de la empresa en 3D: qué hace de verdad cada agente PF en este instante. */
export function officeState(j: Jarvis): OfficeState {
  const h = houseState(j);
  const helpers = [...h.zones[0]!.agents, ...h.shared].filter((a) => ['working', 'collaborating', 'reviewing'].includes(a.presence)).map((a) => ({ name: a.name, activity: a.activity }));
  return { updatedAt: h.updatedAt, core: h.core, helpers, ...j.pfLive.state() };
}

/** Qué está conectado de verdad y qué falta por configurar. Nada aparece conectado sin estarlo. */
export function integrations(j: Jarvis): IntegrationStatus[] {
  const list = j.connectors.list();
  const google = list.find((c) => c.id === 'google');
  const ha = list.find((c) => c.id === 'homeassistant');
  const g = (id: string, name: string, extra: () => string | null = () => null): IntegrationStatus => {
    const needs = !google ? ['El conector de Google no está instalado'] : [
      ...google.fields.filter((f) => f.required && !f.configured).map((f) => `Rellena «${f.label}» en Conectores → Google`),
      ...(google.status.authorized ? [] : ['Pulsa «Conectar con Google» y autoriza']),
      ...(google.enabled ? [] : ['Activa el conector']),
    ];
    if (!needs.length) { const e = extra(); if (e) needs.push(e); }
    return { id, name, connector: 'google', needs, status: needs.length ? 'needs_setup' : 'connected', detail: needs.length ? 'Falta configurar' : `Conectado${google?.status.account ? ` como ${google.status.account as string}` : ''}` };
  };
  const haNeeds = ha ? [...ha.fields.filter((f) => f.required && !f.configured).map((f) => `Rellena «${f.label}» en Conectores → Home Assistant`), ...(ha.enabled ? [] : ['Activa el conector']), ...(j.home.active() ? [] : ['Activa Jarvis Home'])] : ['El conector no está instalado'];
  return [
    g('google-calendar', 'Google Calendar'),
    g('google-tasks', 'Google Tasks', () => (google?.status.tasks ? null : 'Vuelve a pulsar «Conectar con Google»: Tasks necesita un permiso nuevo')),
    g('gmail', 'Gmail'),
    g('google-drive', 'Google Drive'),
    { id: 'homeassistant', name: 'Home Assistant', connector: 'homeassistant', needs: haNeeds, status: haNeeds.length ? 'needs_setup' : 'connected', detail: haNeeds.length ? 'Falta configurar' : 'Conectado' },
    { id: 'apple-home', name: 'Apple Home', connector: null, status: 'unavailable', detail: 'Apple solo deja controlar HomeKit desde una app de iPhone, iPad o Mac firmada con su permiso: JARVIS no puede conectarse directamente.', needs: ['Alternativa que sí funciona: añade tus aparatos a Home Assistant (admite HomeKit y Matter) y conéctalo aquí'] },
    { id: 'weather', name: 'Tiempo (Open-Meteo)', connector: null, status: 'connected', detail: 'Gratis y sin clave: se consulta al pedirlo', needs: j.home.active() && !j.home.settings().place ? ['Opcional: escribe tu localidad en Hogar → Ajustes'] : [] },
  ];
}

export function registerHomeRoutes(app: FastifyInstance, j: Jarvis) {
  const s = j.homeStore;
  app.get('/api/house', async () => houseState(j));
  app.get('/api/office', async () => officeState(j));
  // Encargo dado por la persona desde la sala de un agente. Pasa por las mismas herramientas (permisos y auditoría) que usa JARVIS.
  app.post('/api/office/order', async (req, reply) => {
    const b = z.object({ agent: z.enum([...PF_IDS, 'citypulse']), fields: z.record(z.string().max(40), z.string().max(40_000)) }).strict().parse(req.body);
    const done = (r: ToolResult) => { if (r.status !== 'ok') throw new Error(r.status === 'error' ? r.error : r.status === 'denied' ? r.reason : 'Está esperando tu permiso en Seguridad y permisos'); return r.output; };
    const { agent } = b;
    if (agent === 'citypulse') {
      // Consultar no cambia nada, pero en emergencia la casa dice que nadie trabaja: que sea verdad.
      if (j.permissions.isLockdown()) return reply.code(400).send({ error: 'Modo emergencia activo: nadie trabaja' });
      try { return { ok: true, status: null, ...(await cityOrder(b.fields, async (args) => done(await j.tools.invoke(USER, 'citypulse.prospects', args)))) }; } catch (err) { return reply.code(400).send({ error: (err as Error).message }); }
    }
    const services = (j.pfLive.state().agents.find((a) => a.id === agent)?.order?.fields.find((f) => f.key === 'serviceId')?.options ?? []);
    try {
      let output: unknown = null;
      await placeOrder(agent, b.fields, services, async (method, path, body) => {
        output = done(await j.tools.invoke(USER, method === 'GET' ? 'pf.read' : 'pf.work', method === 'GET' ? { agent, path } : { agent, method, path, body }));
        return ((method === 'GET' ? output : (output as { result?: unknown }).result) ?? {}) as Record<string, unknown>;
      });
      const o = output as { status?: string; result?: { task?: { error?: string | null }; error?: string | null } } | null;
      if (/^(error|fallid)/.test(o?.status ?? '')) throw new Error(o?.result?.task?.error ?? o?.result?.error ?? 'El agente no ha podido terminarlo: mira su panel');
      return { ok: true, status: o?.status ?? null };
    } catch (err) { return reply.code(400).send({ error: plain((err as Error).message) }); }
  });
  app.get('/api/integrations', async () => integrations(j));
  app.get('/api/board', async (req) => {
    const q = z.object({ division: z.enum(['pf', 'home']).optional(), open: z.enum(['true', 'false']).optional(), kind: z.enum(['goal', 'item']).optional() }).parse(req.query);
    return j.board.list({ division: q.division, kind: q.kind, open: q.open === 'true' });
  });
  app.delete('/api/board/:id', async (req, reply) => (j.board.delete((req.params as { id: string }).id) ? { deleted: true } : reply.code(404).send({ error: 'No encontrada' })));

  app.get('/api/home/settings', async () => ({ settings: j.home.settings(), pinSet: j.home.pinSet(), grants: HOME_GRANTS }));
  app.get('/api/home/state', async (req): Promise<HomeSnapshot> => {
    const { month } = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() }).parse(req.query);
    const today = s.today();
    return {
      settings: j.home.settings(), pinSet: j.home.pinSet(), today, overview: overview(s, j.board, USER),
      members: s.members(), tasks: j.board.list({ division: 'home' }), incidents: s.incidents(), maintenance: s.maintenance(),
      pantry: s.pantry(), shopping: s.shopping(), prices: s.prices(), recipes: s.recipes(), menu: s.menu(addDays(today, -7), addDays(today, 21)),
      events: s.events(addDays(today, -1), addDays(today, 90)), expenses: s.expenses({ month: month ?? today.slice(0, 7) }), budgets: s.budgets(), finance: s.summary(month), activity: s.activity(),
    };
  });
  app.put('/api/home/settings', async (req, reply) => {
    const { adultPin, ...patch } = HomeSettings.partial().extend({ adultPin: z.string().max(20).optional() }).parse(req.body);
    try {
      // Activar, desactivar o abrir los datos a modelos gratuitos lo decide un adulto.
      const cur = j.home.settings();
      if ((patch.active !== undefined && patch.active !== cur.active) || (patch.allowFreeModels && !cur.allowFreeModels)) j.home.verify(adultPin);
      return j.home.configure(USER, patch);
    } catch (err) {
      return err instanceof AdultAuthError ? reply.code(403).send({ error: err.message, code: err.code }) : reply.code(400).send({ error: (err as Error).message });
    }
  });
  app.put('/api/home/pin', async (req, reply) => {
    const b = z.object({ pin: z.string().max(20), current: z.string().max(20).optional() }).strict().parse(req.body);
    try {
      j.home.setPin(USER, b.pin, b.current);
      return { ok: true };
    } catch (err) {
      return err instanceof AdultAuthError ? reply.code(403).send({ error: err.message, code: err.code }) : reply.code(400).send({ error: (err as Error).message });
    }
  });
}
