import { z } from 'zod';
import { ROUTINES, ROUTINE_LABEL, type BrainItem, type Principal, type RoutineId } from '@jarvis/shared';
import type { Jarvis } from '../app';
import { fold } from '../memory/store';
import { runDiagnostics } from '../maintenance/diagnostics';
import { defineTool, type ToolDefinition } from '../tools/registry';
import { zonedDate } from '../kernel/time';

export interface RoutineOptions { place?: string; calendar?: boolean; email?: boolean }
const eur = (n: number) => `${n.toLocaleString('es-ES', { maximumFractionDigits: 2 })} €`;
const block = (title: string, lines: string[]) => (lines.length ? [`${title}\n${lines.join('\n')}`] : []);
const MAX = 1900;

/**
 * Informes y rutinas. Todo sale de los registros de JARVIS, sin IA y sin coste; lo que no está
 * conectado se dice, no se rellena. Los usan el Agente Informes, las automatizaciones, Telegram y Mi cerebro.
 */
export class Routines {
  constructor(private j: () => Jarvis) {}

  /** Una IA recibe el informe sin lo privado; el usuario (app, Telegram, sus automatizaciones), completo. */
  private shared = false;
  private items(module: BrainItem['module']) { return this.j().brain.list({ module, lifecycle: 'all' }).filter((i) => i.lifecycle !== 'historic' && !(this.shared && i.privacy === 'private')); }
  private tasks() { return this.j().board.list({ kind: 'item', open: true, limit: 100 }).filter((t) => t.division !== 'home' && t.division !== 'both'); }
  private today() { return zonedDate(new Date(), this.j().ai.budget.getSettings().timezone); }

  /** Lo primero del día: vencidas, para hoy, de prioridad alta y pasos de planes que ya se pueden hacer. */
  priorities(): string[] {
    const today = this.today();
    const t = this.tasks();
    const steps = this.j().plans.list(true).flatMap((p) => p.steps.filter((s) => s.status === 'doing' || (s.status === 'pending' && !s.blocked)).slice(0, 2).map((s) => ({ s, p })));
    const top = this.items('project').filter((p) => p.importance >= 5 && p.subcategory !== 'terminado');
    return [
      ...t.filter((x) => x.dueDate && x.dueDate < today).map((x) => `• ${x.name} (venció el ${x.dueDate})`), ...t.filter((x) => x.dueDate === today).map((x) => `• ${x.name} (hoy)`),
      ...t.filter((x) => x.priority === 'high' && (!x.dueDate || x.dueDate > today)).map((x) => `• ${x.name} (prioridad alta)`), ...steps.map(({ s, p }) => `• ${s.title} (plan «${p.title}»)`), ...top.map((p) => `• Avanzar en ${p.entity ?? p.title}`),
    ].slice(0, 6);
  }
  private projects(): string[] {
    const open = this.items('project').filter((p) => p.subcategory !== 'terminado');
    return open.slice(0, 10).map((p) => `• ${p.entity ?? p.title} — ${p.subcategory || 'sin estado'}`);
  }
  private alerts(): string[] {
    const j = this.j();
    const b = j.ai.budget.state();
    return [
      ...j.watch.list().filter((t) => t.downSince).map((t) => `• ${t.name} no funciona: ${t.detail}`), ...(j.monitor.unacknowledged() ? [`• ${j.monitor.unacknowledged()} alerta(s) de seguridad sin revisar`] : []),
      ...(j.recovery.list().filter((t) => t.status === 'failed').length ? [`• ${j.recovery.list().filter((t) => t.status === 'failed').length} tarea(s) fallidas que puedes continuar`] : []),
      ...(b.blocked ? ['• Presupuesto de IA agotado: solo uso modelos gratuitos o locales'] : b.warn ? [`• Llevas el ${Math.round(b.ratio * 100)} % del presupuesto de IA`] : []),
      ...(j.tools.listApprovals('pending').length ? [`• ${j.tools.listApprovals('pending').length} acción(es) esperan tu confirmación`] : []),
    ];
  }
  private money(): string[] {
    const s = this.j().ledger.summary();
    return s.entries && !this.shared ? [`• Este mes: ${eur(s.income)} de ingresos, ${eur(s.expense)} de gastos (saldo ${eur(s.balance)})`] : [];
  }
  private recent(days: number, module: BrainItem['module'], sub?: string): BrainItem[] {
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    return this.items(module).filter((i) => i.createdAt >= since && (!sub || i.subcategory === sub));
  }

  /** Consulta un servicio con la identidad y los permisos de quien pide la rutina. */
  private async ask<T>(who: Principal, tool: string, args: unknown, show: (out: T) => string[], off: string): Promise<string[]> {
    const t = this.j().tools.get(tool);
    if (!t || (t.available && !t.available())) return [`• ${off}`];
    const r = await this.j().tools.invoke(who, tool, args);
    if (r.status === 'ok') return show(r.output as T);
    return [`• No disponible: ${r.status === 'error' ? r.error : r.status === 'denied' ? r.reason : 'necesita tu confirmación'}`];
  }

  /** `shared`: el texto va a leerlo una IA, así que se deja fuera lo privado. */
  build(id: RoutineId, who: Principal, o: RoutineOptions = {}, shared = false): Promise<string> {
    const view = Object.create(this) as Routines;
    view.shared = shared;
    return view.compose(id, who, o);
  }

  private async compose(id: RoutineId, who: Principal, o: RoutineOptions): Promise<string> {
    const j = this.j();
    const date = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: j.ai.budget.getSettings().timezone });
    const tasks = this.tasks();
    const list = (l: string[], none: string) => (l.length ? l : [`• ${none}`]);
    const goals = () => this.items('goal').filter((g) => /€|euro|capital|ingres|ahorr/i.test(`${g.title} ${g.content}`)).slice(0, 4).map((g) => `• ${g.title}${g.lifecycle === 'pending' ? ' (por aclarar)' : ''}`);
    const clients = () => this.items('client').slice(0, 8).map((c) => `• ${c.title}${fold(c.content) !== fold(c.title) ? `: ${c.content.slice(0, 120)}` : ''}`);
    let parts: string[];
    if (id === 'buenos_dias') {
      const [weather, agenda, mail] = await Promise.all([
        o.place ? this.ask<{ place: string; today: { sky: string; max: number; min: number; rainChance: number } }>(who, 'weather.forecast', { place: o.place }, (w) => [`• ${w.today.sky}, de ${w.today.min} a ${w.today.max} °C, lluvia ${w.today.rainChance} %`], 'Sin servicio del tiempo') : [],
        o.calendar ? this.ask<{ title: string; start: string; allDay: boolean }[]>(who, 'calendar.events', { from: this.today(), to: `${this.today()}T23:59:59` }, (l) => list(l.map((e) => `• ${e.allDay ? 'Todo el día' : e.start.slice(11, 16)} ${e.title}`), 'Nada en la agenda'), 'Calendario sin conectar (Conectores → Google)') : [],
        o.email ? this.ask<{ from: string; subject: string }[]>(who, 'gmail.search', { query: 'is:unread is:important newer_than:2d', limit: 5 }, (l) => list(l.map((m) => `• ${m.from.replace(/<.*>/, '').trim()}: ${m.subject}`), 'Ningún correo importante sin leer'), 'Correo sin conectar (Conectores → Google)') : [],
      ]);
      parts = [`Buenos días. Es ${date}.`, ...block('El tiempo', weather), ...block('Agenda', agenda), ...block('Correos importantes', mail), ...block('Prioridades', list(this.priorities(), 'Nada urgente apuntado')), ...block('Proyectos abiertos', this.projects()),
        ...block('Tareas pendientes', tasks.length ? [`• ${tasks.length} en total`] : ['• Ninguna']), ...block('Clientes', clients()), ...block('Objetivos económicos', goals()), ...block('Decisiones de esta semana', this.recent(7, 'timeline', 'decisión').slice(0, 5).map((d) => `• ${d.content}`)), ...block('Atención', this.alerts())];
    } else if (id === 'pf_digital') {
      const commercial = tasks.filter((t) => /client|propuesta|presupuesto|llamar|seguimiento|contact|venta|reuni/i.test(`${t.name} ${t.description}`));
      const apps = j.watch.list();
      parts = [`PF Digital, ${date}`, ...block('Tareas comerciales', list(commercial.slice(0, 8).map((t) => `• ${t.name}${t.dueDate ? ` (${t.dueDate})` : ''}`), 'Ninguna apuntada')), ...block('Clientes y seguimientos', list(clients(), 'Ningún cliente guardado')), ...block('Proyectos', list(this.projects(), 'Ninguno abierto')),
        ...block('Cuentas apuntadas', this.money()), ...block('Aplicaciones', list(apps.map((t) => `• ${t.name}: ${t.up === null ? 'sin comprobar' : t.up ? `funciona (${t.ms} ms)` : t.detail}`), 'Ninguna en vigilancia')), ...block('Oportunidades', [j.connectors.isEnabled('citypulse') ? '• Pídeme «dame 20 negocios que necesiten web» y las busco en CityPulse' : '• CityPulse sin conectar (Conectores)']), ...block('Atención', this.alerts())];
    } else if (id === 'noche') {
      parts = [`Resumen del ${date}`, j.autopilot.report(), ...block('Hoy has decidido', this.recent(1, 'timeline', 'decisión').map((d) => `• ${d.content}`)), ...block('Avances', this.recent(1, 'timeline', 'proyecto').map((d) => `• ${d.content}`)), ...block('Cuentas apuntadas', this.money()), ...block('Para mañana', list(this.priorities(), 'Nada urgente apuntado')), ...block('Atención', this.alerts())];
    } else if (id === 'mantenimiento') {
      const [d, apps] = [runDiagnostics(j), await j.watch.checkAll()];
      const bad = d.checks.filter((c) => c.status !== 'ok');
      const errors = j.watch.errors();
      parts = [`Mantenimiento, ${date}`, ...block('Sistema', bad.length ? bad.map((c) => `• ${c.label}: ${c.detail}`) : [`• Todo en orden (${d.checks.length} comprobaciones)`]), ...block('Aplicaciones', list(apps.map((t) => `• ${t.name}: ${t.up ? 'funciona' : t.up === null ? 'sin comprobar' : t.detail}`), 'Ninguna en vigilancia')),
        ...block('Integraciones', errors.length ? [...new Map(errors.map((e) => [e.connector, e])).values()].map((e) => `• ${e.connector}: ${e.detail.slice(0, 120)}`) : ['• Sin errores en 24 horas'])];
    } else {
      const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const n = (s: string) => j.tasks.list().filter((t) => t.status === s && (t.finishedAt ?? '') >= since).length;
      const spent = (j.db.prepare('SELECT COALESCE(SUM(cost_usd), 0) AS s FROM ai_usage WHERE ts >= ?').get(since) as { s: number }).s;
      parts = ['Informe de la semana', ...block('Trabajo', [`• ${n('done')} tarea(s) terminadas y ${n('failed')} con fallo`, `• Gasto en IA: ${spent.toFixed(2)} $`]), ...block('Avances', this.recent(7, 'timeline', 'proyecto').map((d) => `• ${d.content}`)), ...block('Decisiones', this.recent(7, 'timeline', 'decisión').map((d) => `• ${d.content}`)),
        ...block('Proyectos abiertos', this.projects()), ...block('Planes', j.plans.list(true).map((p) => `• ${p.title}: ${Math.round(p.progress * 100)} %`)), ...block('Clientes nuevos', this.recent(7, 'client').map((c) => `• ${c.title}`)), ...block('Cuentas apuntadas', this.money()), ...block('Objetivos económicos', goals()), ...block('Por aclarar', j.brain.list({ lifecycle: 'pending' }).slice(0, 5).map((i) => `• ${i.title}`)), ...block('Atención', this.alerts())];
    }
    const text = parts.join('\n\n');
    return text.length > MAX ? `${text.slice(0, MAX).replace(/\n[^\n]*$/, '')}\n…` : text;
  }

  tools(): ToolDefinition[] {
    return [defineTool({
      name: 'routines.run', external: true,
      description: 'Prepara un informe con los datos reales de JARVIS, sin coste de IA: buenos_dias, pf_digital, noche, mantenimiento o semanal. Con send=true lo manda además como aviso (app, móvil y Telegram, según los ajustes de avisos). place = ciudad para el tiempo; calendar y email usan Google si está conectado.',
      parameters: z.object({ routine: z.enum(ROUTINES), send: z.boolean().default(false), place: z.string().max(100).optional(), calendar: z.boolean().default(false), email: z.boolean().default(false) }).strict(),
      permissions: (a) => ['reports.read', ...(a.routine === 'buenos_dias' ? [...(a.place ? ['weather.read'] : []), ...(a.calendar ? ['connector.google.calendar.read'] : []), ...(a.email ? ['connector.google.gmail.read'] : [])] : [])],
      risk: 'low', sideEffects: false, risks: ['Resume datos de tu empresa y de tus proyectos'], returns: 'El texto del informe.',
      execute: async (a, ctx) => {
        const agent = ctx.principal.kind === 'agent';
        const text = await this.build(a.routine, ctx.principal, a, agent);
        this.j().brain.access(ctx.principal, 'informe', 1, ROUTINE_LABEL[a.routine]);
        if (a.send) this.j().bus.emit('notification', { title: ROUTINE_LABEL[a.routine], body: agent ? await this.build(a.routine, ctx.principal, a) : text, source: 'report' });
        return agent ? `${text}\n\n(Los datos privados no se incluyen aquí${a.send ? '; el aviso enviado sí los lleva' : ''}.)` : text;
      },
    }) as ToolDefinition];
  }
}
