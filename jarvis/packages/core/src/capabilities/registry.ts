import { z } from 'zod';
import { AppInput, type Capability, type CapabilityStatus, type Principal } from '@jarvis/shared';
import type { Database } from '../storage/db';
import type { AuditLog } from '../security/audit';
import { defineTool, type ToolDefinition, type ToolRegistry } from '../tools/registry';
import type { ConnectorManager } from '../connectors/framework';

type AppRow = { id: string; name: string; description: string; integration: Capability['integration']; base_url: string; capabilities: string; connector: string | null; builtin: number; enabled: number; notes: string; created_at: string; updated_at: string };

/**
 * Aplicaciones del ecosistema del usuario, con su integración REAL (auditada en AUDITORIA-2.0.md).
 * No se inventan APIs: lo que aún no existe se marca como tal en «notes».
 */
const BUILTIN_APPS: Omit<AppRow, 'created_at' | 'updated_at' | 'builtin' | 'enabled'>[] = [
  { id: 'orbita', name: 'Órbita · Recordatorios IA', integration: 'pull', base_url: 'https://orbita-recordatorios.ample.run', connector: 'orbita',
    description: 'Recordatorios y calendario (Android, iOS y web). La app se conecta a JARVIS (API v1) y recoge sus órdenes.',
    capabilities: JSON.stringify([
      { name: 'getReminders', description: 'Listar recordatorios (pendientes o completados)' },
      { name: 'getTodayTasks', description: 'Tareas de hoy' },
      { name: 'getNextReminder', description: 'Próximo recordatorio' },
      { name: 'createReminder', description: 'Crear recordatorio (requiere «Permitir cambios» en la app)' },
      { name: 'updateReminder', description: 'Modificar recordatorio (requiere «Permitir cambios»)' },
      { name: 'completeReminder', description: 'Completar recordatorio (requiere «Permitir cambios»)' },
      { name: 'deleteReminder', description: 'Borrar recordatorio (requiere «Permitir cambios»)' },
    ]),
    notes: 'Especificación: reminders-app/docs/JARVIS_API.md. Las órdenes llegan cuando la app está abierta en primer plano.' },
  { id: 'boveda', name: 'Bóveda de apps', integration: 'rest', base_url: '', connector: 'boveda',
    description: 'Catálogo privado de aplicaciones, enlaces, notas y archivos (Netlify).',
    capabilities: JSON.stringify([
      { name: 'items', description: 'Listar las fichas del catálogo (apps, enlaces, notas)' },
      { name: 'item', description: 'Leer una ficha concreta' },
    ]),
    notes: 'La API actual pide el código de acceso (sesión por cookie). Para no guardar ese código, la Bóveda necesita un token de servicio de solo lectura (cambio pequeño en boveda/netlify/functions/api.ts).' },
  { id: 'citypulse', name: 'CityPulse', integration: 'rest', base_url: '', connector: 'citypulse',
    description: 'Inteligencia territorial de Nerja y Torrox: indicadores, oportunidades y comparativas con fuente y fecha.',
    capabilities: JSON.stringify([
      { name: 'stats', description: 'GET /v1/stats?city=' },
      { name: 'opportunities', description: 'GET /v1/opportunities?city=&sector=&category=' },
      { name: 'opportunity', description: 'GET /v1/opportunities/{id}' },
      { name: 'analysis', description: 'POST /v1/analysis (asíncrono) y GET /v1/analysis/{run_id}' },
      { name: 'compare', description: 'GET /v1/compare?a=&b=&topics=' },
      { name: 'data-status', description: 'GET /v1/data-status' },
    ]),
    notes: 'API diseñada en citypulse/docs/04-integraciones.md §4.4; CityPulse la implementará en su Fase 10. Hasta entonces el conector informará de que no responde.' },
  { id: 'pf_business', name: 'PF Business', integration: 'none', base_url: '', connector: 'pfbusiness',
    description: 'Gestión empresarial: clientes, proyectos, oportunidades, ingresos y gastos.',
    capabilities: '[]',
    notes: 'No localizada en los repositorios accesibles. Cuando se conozca su arquitectura se definirá su integración.' },
];

/**
 * Registro central de capacidades (JARVIS 2.0): qué puede hacer cada herramienta interna,
 * conector y aplicación del ecosistema, y en qué estado está. Lo consultan la interfaz y los agentes.
 */
export class CapabilityRegistry {
  constructor(private db: Database, private tools: ToolRegistry, private connectors: ConnectorManager, private audit: AuditLog) {
    const now = new Date().toISOString();
    const ins = this.db.prepare(`INSERT INTO apps (id, name, description, integration, base_url, capabilities, connector, builtin, enabled, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET description = excluded.description, integration = excluded.integration,
      capabilities = excluded.capabilities, connector = excluded.connector, notes = excluded.notes WHERE apps.builtin = 1`);
    for (const a of BUILTIN_APPS) ins.run(a.id, a.name, a.description, a.integration, a.base_url, a.capabilities, a.connector, a.notes, now, now);
  }

  list(): Capability[] {
    const connectors = this.connectors.list();
    const connectorIds = new Set(connectors.map((c) => c.id));
    const apps = (this.db.prepare('SELECT * FROM apps ORDER BY builtin DESC, name').all() as AppRow[]).map((a): Capability => {
      const conn = a.connector ? connectors.find((c) => c.id === a.connector) : undefined;
      let status: CapabilityStatus;
      if (!a.enabled) status = 'disabled';
      else if (conn) status = conn.enabled ? 'ready' : 'needs_setup';
      else status = a.integration === 'none' ? 'unavailable' : a.base_url ? 'ready' : 'needs_setup';
      return {
        id: a.id, name: a.name, kind: 'app', description: a.description, status, integration: a.integration,
        actions: conn?.operations.length ? conn.operations : (JSON.parse(a.capabilities) as Capability['actions']),
        notes: a.notes, ...(a.base_url ? { baseUrl: a.base_url } : {}),
      };
    });
    const appConnectors = new Set(apps.map((a) => (this.db.prepare('SELECT connector FROM apps WHERE id = ?').get(a.id) as { connector: string | null }).connector));
    const conns = connectors.filter((c) => !appConnectors.has(c.id)).map((c): Capability => ({
      id: c.id, name: c.name, kind: 'connector', description: c.description, status: c.enabled ? 'ready' : 'needs_setup', integration: 'tool',
      actions: c.operations, notes: c.official ? '' : (c.warning ?? 'No oficial'),
    }));
    // Herramientas internas agrupadas por prefijo (fs, app, system…), sin las de los conectores.
    const groups = new Map<string, Capability['actions']>();
    for (const t of this.tools.describe()) {
      const prefix = t.name.split('.')[0]!;
      if (connectorIds.has(prefix)) continue;
      if (!groups.has(prefix)) groups.set(prefix, []);
      groups.get(prefix)!.push({ name: t.name, description: t.description, risk: t.risk });
    }
    const builtin = [...groups.entries()].map(([id, actions]): Capability => ({
      id: `builtin.${id}`, name: id, kind: 'builtin', description: `Herramientas internas «${id}»`, status: 'ready', integration: 'tool', actions, notes: '',
    }));
    return [...apps, ...conns, ...builtin];
  }

  addApp(by: Principal, input: unknown): Capability {
    if (by.kind !== 'user') throw new Error('Solo el usuario registra aplicaciones');
    const a = AppInput.parse(input);
    const exists = this.db.prepare('SELECT builtin FROM apps WHERE id = ?').get(a.id) as { builtin: number } | undefined;
    if (exists?.builtin) throw new Error('Esa aplicación viene incluida; configúrala desde su conector');
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO apps (id, name, description, integration, base_url, capabilities, connector, builtin, enabled, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, NULL, 0, 1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, description = excluded.description,
      integration = excluded.integration, base_url = excluded.base_url, capabilities = excluded.capabilities, notes = excluded.notes, updated_at = excluded.updated_at`)
      .run(a.id, a.name, a.description, a.integration, a.baseUrl, JSON.stringify(a.capabilities), a.notes, now, now);
    this.audit.append({ principal: by, action: 'app.register', target: a.id, outcome: 'success' });
    return this.list().find((c) => c.id === a.id)!;
  }

  setAppEnabled(by: Principal, id: string, enabled: boolean): boolean {
    if (by.kind !== 'user') throw new Error('Solo el usuario activa aplicaciones');
    return this.db.prepare('UPDATE apps SET enabled = ?, updated_at = ? WHERE id = ?').run(enabled ? 1 : 0, new Date().toISOString(), id).changes > 0;
  }

  removeApp(by: Principal, id: string): boolean {
    if (by.kind !== 'user') throw new Error('Solo el usuario borra aplicaciones');
    const r = this.db.prepare('DELETE FROM apps WHERE id = ? AND builtin = 0').run(id).changes > 0;
    if (r) this.audit.append({ principal: by, action: 'app.remove', target: id, outcome: 'success' });
    return r;
  }

  tool(): ToolDefinition {
    return defineTool({
      name: 'capabilities.list',
      description: 'Registro central: qué aplicaciones, conectores y herramientas tiene JARVIS, qué puede hacer cada una y si está lista. Úsalo para saber a quién encargar algo.',
      parameters: z.object({ kind: z.enum(['app', 'connector', 'builtin']).optional(), onlyReady: z.boolean().optional() }).strict(),
      permissions: [], risk: 'low', sideEffects: false, risks: [],
      returns: 'Lista de capacidades con estado y acciones.',
      execute: ({ kind, onlyReady }) => this.list()
        .filter((c) => (!kind || c.kind === kind) && (!onlyReady || c.status === 'ready'))
        .map((c) => ({ id: c.id, name: c.name, kind: c.kind, status: c.status, description: c.description, actions: c.actions.map((x) => x.name), notes: c.notes || undefined })),
    }) as ToolDefinition;
  }
}
