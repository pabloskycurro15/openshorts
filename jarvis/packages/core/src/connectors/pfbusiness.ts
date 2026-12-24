import { z } from 'zod';
import { defineTool, type ToolDefinition } from '../tools/registry';
import type { ConnectorCtx, ConnectorDef } from './framework';

/**
 * PF Business (la app «PFP»). No tiene servidor para sus datos: movimientos, proyectos y tareas viven en el
 * navegador donde se usa. JARVIS lee la copia que la propia app exporta («Exportar JSON»), así que lo que sabe
 * es de la fecha de esa copia, y cada respuesta lo dice. Solo lectura: no puede escribir en la app.
 */
const num = z.coerce.number().finite().catch(0);
const str = z.coerce.string().max(4000).catch('');
const list = <T extends z.ZodType>(s: T) => z.array(s).max(20_000).catch([]);
const Copy = z.object({
  savings: num, goal: num,
  movements: z.array(z.object({ concept: str, amount: num, type: z.enum(['income', 'expense']), date: str, category: str, project: str, notes: str })).max(20_000),
  projects: z.array(z.object({ name: str, status: str, created: str, target: str, budget: num, url: str, description: str, notes: str })).max(5000),
  items: list(z.object({ name: str, status: str, price: num, cost: num, expenses: num, finalProfit: num.optional(), published: str, soldDate: str, notes: str })),
  nfc: z.object({ stock: num, operations: list(z.object({ type: z.enum(['purchase', 'sale']), units: num, price: num, date: str, note: str })) }).catch({ stock: 0, operations: [] }),
  videos: list(z.object({ name: str, platform: str, status: str, tool: str, estimatedCost: num, actualCost: num, income: num, url: str, notes: str })),
  goals: list(z.object({ name: str, status: str, amount: num, progress: num, due: str, description: str })),
  tasks: list(z.object({ name: str, priority: str, due: str, project: str, status: str, done: z.boolean().catch(false) })),
});
type Copy = z.infer<typeof Copy>;
interface Saved { exportedAt: string; importedAt: string; data: Copy }

const SECRET = 'copy';
/** Pasados estos días, la copia se considera vieja y se avisa. */
const OLD_DAYS = 7;
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const cents = (n: number) => Math.round(n * 100) / 100;

export function pfBusinessConnector(): ConnectorDef {
  const read = (ctx: ConnectorCtx): Saved | null => { const s = ctx.getSecret(SECRET); return s ? (JSON.parse(s) as Saved) : null; };
  const need = (ctx: ConnectorCtx) => { const s = read(ctx); if (!s) throw new Error('Falta la copia de PF Business: expórtala en la app y cárgala en Conectores'); return s; };
  const age = (s: Saved) => Math.max(0, Math.floor((Date.now() - Date.parse(s.exportedAt)) / 86_400_000));
  const stamp = (s: Saved) => ({ copyFrom: s.exportedAt, daysOld: age(s), note: `Datos de la copia de hace ${age(s)} día(s): no incluye lo apuntado después${age(s) >= OLD_DAYS ? '. Conviene cargar una nueva' : ''}.` });
  const sum = (m: Copy['movements'], type: 'income' | 'expense') => cents(m.filter((x) => x.type === type).reduce((a, x) => a + x.amount, 0));

  const tools = (ctx: ConnectorCtx): ToolDefinition[] => {
    const ro = { permissions: ['pfbusiness.read'], risk: 'low' as const, sideEffects: false, risks: [] as string[], external: true };
    const run = <T>(op: string, f: (d: Copy) => T) => { const s = need(ctx); const out = f(s.data); ctx.log(op, 'ok', 'Consulta de la copia'); return { ...stamp(s), ...out }; };
    return [
      defineTool({ ...ro, name: 'pfbusiness.summary', description: 'Resumen de PF Business: capital disponible, ingresos, gastos, objetivo de ahorro, proyectos por estado y tareas pendientes.', parameters: z.object({}).strict(), returns: 'Cifras calculadas con lo registrado y fecha de la copia.',
        execute: () => run('summary', (d) => {
          const income = sum(d.movements, 'income'); const expenses = sum(d.movements, 'expense');
          const projects: Record<string, number> = {};
          for (const p of d.projects) projects[p.status || 'Sin estado'] = (projects[p.status || 'Sin estado'] ?? 0) + 1;
          return { available: cents(d.savings + income - expenses), startingCapital: d.savings, income, expenses, savingsGoal: d.goal, projects, pendingTasks: d.tasks.filter((t) => !t.done).length, goals: d.goals };
        }) }),
      defineTool({ ...ro, name: 'pfbusiness.movements', description: 'Ingresos y gastos registrados en PF Business, con totales. Filtra por tipo, fechas, categoría o proyecto.',
        parameters: z.object({ type: z.enum(['income', 'expense']).optional(), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), category: z.string().max(60).optional(), project: z.string().max(120).optional(), limit: z.number().int().min(1).max(200).default(50) }).strict(),
        returns: 'Totales de todo lo que coincide y los movimientos más recientes.',
        execute: (a) => run('movements', (d) => {
          const m = d.movements.filter((x) => (!a.type || x.type === a.type) && (!a.from || x.date >= a.from) && (!a.to || x.date <= a.to) && (!a.category || norm(x.category).includes(norm(a.category))) && (!a.project || norm(x.project).includes(norm(a.project))))
            .sort((x, y) => y.date.localeCompare(x.date));
          return { count: m.length, income: sum(m, 'income'), expenses: sum(m, 'expense'), movements: m.slice(0, a.limit) };
        }) }),
      defineTool({ ...ro, name: 'pfbusiness.projects', description: 'Proyectos de PF Business con su estado, presupuesto, enlace y notas.', parameters: z.object({ query: z.string().max(120).optional(), status: z.string().max(40).optional() }).strict(), returns: 'Proyectos que coinciden.',
        execute: (a) => run('projects', (d) => { const p = d.projects.filter((x) => (!a.status || norm(x.status) === norm(a.status)) && (!a.query || norm(`${x.name} ${x.description} ${x.notes}`).includes(norm(a.query)))); return { count: p.length, projects: p.slice(0, 100) }; }) }),
      defineTool({ ...ro, name: 'pfbusiness.tasks', description: 'Tareas de PF Business. Por defecto, solo las pendientes.', parameters: z.object({ includeDone: z.boolean().default(false), project: z.string().max(120).optional() }).strict(), returns: 'Tareas con prioridad, fecha y proyecto.',
        execute: (a) => run('tasks', (d) => { const t = d.tasks.filter((x) => (a.includeDone || !x.done) && (!a.project || norm(x.project).includes(norm(a.project)))); return { count: t.length, tasks: t.slice(0, 200) }; }) }),
      defineTool({ ...ro, name: 'pfbusiness.activities', description: 'Actividades de PF Business: artículos de Vinted, tarjetas NFC (existencias y operaciones) y vídeos.', parameters: z.object({ kind: z.enum(['vinted', 'nfc', 'videos']) }).strict(), returns: 'Lo registrado en esa actividad.',
        execute: (a) => run('activities', (d) => (a.kind === 'vinted' ? { count: d.items.length, items: d.items.slice(0, 200) } : a.kind === 'nfc' ? { stock: d.nfc.stock, operations: d.nfc.operations.slice(-200) } : { count: d.videos.length, videos: d.videos.slice(0, 200) })) }),
    ] as ToolDefinition[];
  };

  return {
    id: 'pfbusiness', name: 'PF Business', official: true,
    description: 'Consulta tus ingresos, gastos, proyectos y tareas de PF Business (solo lectura).',
    warning: 'La app guarda los datos en el navegador donde la usas. En ella, entra en Configuración → «Exportar JSON» y carga aquí el archivo. JARVIS sabrá lo que había en esa copia, no lo que apuntes después.',
    docsUrl: 'https://github.com/pabloskycurro15/openshorts',
    fields: [],
    tools,
    secretKeys: [SECRET],
    test: async (ctx) => { const s = read(ctx); return s ? { ok: true, detail: `Copia de hace ${age(s)} día(s): ${s.data.movements.length} movimientos y ${s.data.projects.length} proyectos` } : { ok: false, detail: 'Primero carga la copia que exporta PF Business' }; },
    status: (ctx) => { const s = read(ctx); return s ? { exportedAt: s.exportedAt, old: age(s) >= OLD_DAYS, movements: s.data.movements.length, projects: s.data.projects.length, tasks: s.data.tasks.length } : { exportedAt: null }; },
    actions: {
      import: async (ctx, body) => {
        const r = Copy.safeParse(body.data);
        if (!r.success) throw new Error('Ese archivo no es una copia de PF Business. En la app: Configuración → «Exportar JSON»');
        const now = new Date().toISOString();
        const when = z.iso.datetime().safeParse(body.exportedAt);
        const exportedAt = when.success && when.data < now ? when.data : now;
        ctx.setSecret(SECRET, JSON.stringify({ exportedAt, importedAt: now, data: r.data } satisfies Saved));
        ctx.log('importar', 'info', `${r.data.movements.length} movimientos, ${r.data.projects.length} proyectos`);
        return { movements: r.data.movements.length, projects: r.data.projects.length, tasks: r.data.tasks.length };
      },
    },
  };
}
