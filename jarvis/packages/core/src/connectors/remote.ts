import { levelOf, type ApprovalRequest, type NotifyType, type Principal, type ToolResult } from '@jarvis/shared';
import type { Jarvis } from '../app';
import { agentDef } from '../agents/definitions';
import { describeTrigger } from '../automations/manager';
import { ScheduleError, parseSchedule } from '../automations/schedule';
import { looksLikeSecret } from '../security/secrets';

/** El propietario, actuando desde un canal remoto ya identificado (queda así en la auditoría). */
const OWNER: Principal = { kind: 'user', id: 'telegram' };

export interface ApprovalCard { id: string; text: string; level: 1 | 2 | 3; adult: boolean }

/** Lo que un canal de mensajería puede pedir al núcleo, además de conversar. */
export interface RemoteHub {
  /** Responde a «/orden …». null = no es una orden conocida. */
  command(text: string): Promise<string | null>;
  card(a: ApprovalRequest): ApprovalCard;
  approval(id: string): ApprovalRequest | undefined;
  resolve(id: string, approve: boolean): Promise<ToolResult>;
  wants(type: NotifyType): boolean;
  transcribe(audio: Uint8Array): Promise<string>;
  /** Mira una foto que manda el usuario. No se guarda. */
  see(image: Uint8Array, mediaType: string, question: string): Promise<string>;
  /** ¿Este aviso espera al resumen agrupado? */
  holds(source: string): boolean;
}

const HELP = `Escríbeme o mándame una nota de voz. También:
/status — cómo está todo
/tasks — objetivos y tareas en marcha
/schedule — lo programado (o «/schedule cada lunes a las 9 recuérdame…»)
/report — informe de las últimas 24 h
/buenosdias — agenda, prioridades y proyectos
/cerebro — lo que sé de tu empresa y qué falta
/perfil — lo que sé de ti
/proyectos — tus proyectos
/autopilot — piloto automático (on, off o ahora)
/agents — el equipo de agentes
/models — modelos de IA y gasto
/pause y /resume — parar o reanudar lo automático
/help — esta ayuda`;

const ALIAS: Record<string, string> = {
  start: 'help', ayuda: 'help', estado: 'status', agentes: 'agents', modelos: 'models', tareas: 'tasks', programar: 'schedule', horario: 'schedule', informe: 'report', piloto: 'autopilot', pausa: 'pause', reanudar: 'resume', buenos_dias: 'buenosdias', buenos: 'buenosdias', brain: 'cerebro', yo: 'perfil', projects: 'proyectos',
};
const TASK: Record<string, string> = { planning: 'planificando', running: 'en marcha', reviewing: 'en revisión', done: 'terminada', failed: 'con fallo', cancelled: 'detenida' };

export function createRemoteHub(j: () => Jarvis): RemoteHub {
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-ES', { timeZone: j().ai.budget.getSettings().timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
  // Lo de casa no se detalla fuera de la app.
  const title = (t: { title: string; division: string }) => (t.division === 'home' || t.division === 'both' ? 'Una tarea de casa' : t.title);

  const ask = async (q: string) => (await j().askBrain(q, 'telegram'))?.text;
  const run: Record<string, (arg: string) => string | Promise<string>> = {
    help: () => HELP,
    status: () => {
      const { tasks, automations, tools, ai, permissions, autopilot, proactive } = j();
      const b = ai.budget.state();
      const active = tasks.list().filter((t) => ['planning', 'running', 'reviewing'].includes(t.status)).length;
      return [
        permissions.isLockdown() ? '⛔ Modo emergencia: solo respondo a /status y /help' : proactive.paused() ? '⏸ En pausa: no hago nada por mi cuenta (/resume)' : '🟢 Funcionando',
        ai.status().configured ? '' : '⚠️ Falta una clave de IA en Configuración',
        `Tareas en marcha: ${active}`,
        `Esperan tu confirmación: ${tools.listApprovals('pending').length}`,
        `Automatizaciones activas: ${automations.list().filter((a) => a.enabled).length}`,
        `Piloto automático: ${autopilot.settings().enabled ? 'encendido' : 'apagado'}`,
        `Gasto del mes: ${b.spent.toFixed(2)} de ${b.limit.toFixed(2)} $`,
      ].filter(Boolean).join('\n');
    },
    agents: () => j().tasks.agents().filter((a) => a.status !== 'needs_setup').map((a) => `${a.status === 'disabled' ? '⏸' : a.status === 'busy' ? '🔵' : '⚪️'} ${a.name}${a.status === 'busy' ? ' — trabajando' : a.status === 'disabled' ? ' — pausado' : ''}`).join('\n')
      + `\n\n${j().tasks.agents().filter((a) => a.status === 'needs_setup').length} más esperan que actives lo que necesitan.`,
    models: () => {
      const s = j().ai.status();
      const on = new Set<string>(s.providers.filter((p) => p.configured).map((p) => p.id));
      const list = s.models.filter((m) => on.has(m.provider)).map((m) => `• ${m.label}`);
      return `${list.length ? `Disponibles:\n${list.join('\n')}` : 'Ninguno: falta una clave de IA en Configuración.'}\n\nUso: ${s.settings.model === 'auto' ? 'reparto automático' : s.settings.model}\nGasto del mes: ${s.spentMonthUsd.toFixed(2)} de ${s.settings.monthlyLimitUsd.toFixed(2)} $`;
    },
    tasks: () => {
      const l = j().tasks.list().slice(0, 8);
      return l.length ? l.map((t) => `${t.state === 'APPROVAL_REQUIRED' ? '🔐' : t.status === 'done' ? '✅' : t.status === 'failed' ? '❌' : t.status === 'cancelled' ? '⏹' : '⏳'} ${title(t)} — ${t.state === 'APPROVAL_REQUIRED' ? 'espera tu confirmación' : TASK[t.status] ?? t.status}`).join('\n') : 'No hay objetivos. Pídeme algo y me pongo.';
    },
    schedule: async (arg) => {
      const m = j().automations;
      if (!arg) {
        const l = m.list().filter((a) => a.enabled).sort((a, b) => (a.nextRunAt ?? '~').localeCompare(b.nextRunAt ?? '~'));
        const p = m.list().filter((a) => a.proposed).length;
        return `${l.length ? l.slice(0, 15).map((a) => `• ${a.name} — ${describeTrigger(a.trigger)}${a.nextRunAt ? ` (próxima: ${when(a.nextRunAt)})` : ''}`).join('\n') : 'No hay nada programado.'}${p ? `\n\n${p} propuesta(s) por revisar en la app.` : ''}`;
      }
      try {
        const s = parseSchedule(arg, new Date(), j().ai.budget.getSettings().timezone);
        if (!s.draft) return `Entiendo «${s.description}», pero no qué tengo que hacer. Escríbelo todo junto: /schedule cada lunes a las 9 recuérdame revisar el correo`;
        const reminder = s.draft.action.mode === 'steps';
        const draft = reminder && s.draft.action.mode === 'steps' ? { ...s.draft, action: { mode: 'steps', steps: [{ tool: 'telegram.send', args: { text: `⏰ ${String(s.draft.action.steps[0]!.args.body)}` } }] } } : s.draft;
        const a = m.create(OWNER, draft);
        // Un recordatorio solo te escribe a ti y no cuesta nada: se activa. Lo que usa IA lo revisas en la app.
        if (reminder) return `✅ ${s.description}: ${m.setEnabled(OWNER, a.id, true).name}\nPróximo aviso: ${when(s.nextRunAt)}`;
        return `📝 He preparado «${a.name}» (${s.description}). Usa IA, así que revísala y actívala en Automatizaciones.`;
      } catch (err) {
        if (err instanceof ScheduleError) return err.message;
        throw err;
      }
    },
    report: () => j().autopilot.report(),
    buenosdias: () => j().routines.build('buenos_dias', OWNER, { calendar: j().connectors.isEnabled('google'), email: j().connectors.isEnabled('google') }),
    cerebro: async () => {
      const o = j().brain.overview();
      const n = o.byModule;
      return [`🧠 Tengo ${o.total} datos tuyos`, `Proyectos ${n.project} · Clientes ${n.client} · Empresa ${n.business} · Objetivos ${n.goal} · Decisiones y avances ${n.timeline}`, ...(o.conflicts.length ? [`⚠️ ${o.conflicts.length} contradicción(es)`] : []), ...(o.suggestions.length ? ['', ...o.suggestions.map((s) => `• ${s}`)] : []), '', 'Háblame normal: «He conseguido un nuevo cliente: …», «Recuerda que…», «¿Qué te dije sobre…?»'].join('\n');
    },
    perfil: async () => (await ask('qué sabes sobre mí')) ?? 'Todavía no sé nada de ti.',
    proyectos: async () => (await ask('mis proyectos')) ?? 'No tengo ningún proyecto guardado.',
    autopilot: async (arg) => {
      const p = j().autopilot;
      if (/^(on|encender|enciende|activar|activa)$/i.test(arg)) p.configure(OWNER, { enabled: true });
      else if (/^(off|apagar|apaga|desactivar|desactiva)$/i.test(arg)) p.configure(OWNER, { enabled: false });
      else if (/^(ahora|now|ya)$/i.test(arg)) { const r = await p.run('Pedido por Telegram', true); return `${r.summary}.\nCoste: ${r.costUsd.toFixed(3)} $. Las propuestas están en la app, en Piloto automático.`; }
      else if (arg) return 'Usa /autopilot on, /autopilot off o /autopilot ahora.';
      const v = p.view();
      return [`Piloto automático: ${v.settings.enabled ? 'encendido' : 'apagado'}${v.settings.enabled && v.blocked ? ` (parado: ${v.blocked})` : ''}`, `Objetivos: ${v.goals.filter((g) => g.enabled).length}`, `Propuestas sin contestar: ${v.proposals.filter((x) => x.status === 'proposed').length}`,
        ...(v.nextRunAt ? [`Próximo repaso: ${when(v.nextRunAt)}`] : []), `Gasto del mes: ${v.spentMonthUsd.toFixed(2)} de ${v.settings.monthlyLimitUsd.toFixed(2)} $`].join('\n');
    },
    pause: () => { j().proactive.set(OWNER, true); return '⏸ En pausa: ni automatizaciones ni piloto. Sigo contestando si me escribes. /resume para seguir.'; },
    resume: () => { j().proactive.set(OWNER, false); return '▶️ Sigo con lo automático.'; },
  };

  return {
    async command(text) {
      const m = /^\/([a-záéíóúñ_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec(text.trim());
      if (!m) return null;
      const word = m[1]!.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      const id = ALIAS[word] ?? word;
      const fn = Object.hasOwn(run, id) ? run[id] : undefined;
      if (!fn) return `No conozco /${word}.\n\n${HELP}`;
      if (j().permissions.isLockdown() && id !== 'status' && id !== 'help') return '⛔ JARVIS está en modo emergencia. Desactívalo en la app.';
      try { return await fn((m[2] ?? '').trim()); } catch (err) { return `⚠️ ${(err as Error).message}`; }
    },
    card(a) {
      const def = j().tools.get(a.tool);
      const who = a.principal.kind === 'agent' ? agentDef(a.principal.id)?.name ?? (a.principal.id === 'jarvis' ? 'JARVIS' : a.principal.id)
        : a.principal.kind === 'automation' ? `La automatización «${j().automations.get(a.principal.id)?.name ?? '?'}»` : 'JARVIS';
      const args = JSON.stringify(a.args);
      const detail = def?.space === 'home' ? 'Son datos de casa: el detalle está en la app.' : looksLikeSecret(args) ? 'Lleva datos delicados: míralos en la app.' : args === '{}' ? '' : args.slice(0, 700) + (args.length > 700 ? '…' : '');
      const level = levelOf(a.risk);
      return {
        id: a.id, level, adult: !!a.requiresAdult,
        text: [`🔐 ${who} necesita tu permiso (nivel ${level})`, `${a.tool}: ${def?.description.split('. ')[0] ?? ''}`, detail, ...(def?.risks.length ? [`⚠️ ${def.risks.join('; ')}`] : []), ...(a.requiresAdult ? ['La aprueba un adulto con su PIN, en la app. Desde aquí solo puedes rechazarla.'] : [])].filter(Boolean).join('\n'),
      };
    },
    approval: (id) => j().tools.getApproval(id),
    async resolve(id, approve) {
      const a = j().tools.getApproval(id);
      if (approve && a?.requiresAdult) throw new Error('Necesita el PIN de un adulto: apruébala en la app');
      return j().tools.resolveApproval(OWNER, id, approve ? 'approved' : 'denied');
    },
    wants: (t) => j().notify.wants(t, 'telegram'),
    transcribe: (audio) => j().transcriber.transcribe(audio),
    holds: (s) => j().digest.holds(s),
    see: async (image, mediaType, question) => (await j().vision.analyze(OWNER, { data: Buffer.from(image).toString('base64'), mediaType: mediaType as 'image/jpeg', question })).text,
  };
}
