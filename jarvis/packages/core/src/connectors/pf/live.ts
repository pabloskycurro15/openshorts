import type { OfficeAgent, OfficeEvent, OfficeJob, OfficeState } from '@jarvis/shared';
import type { PfId } from './catalog';

const KEEP = 60;
/** Cuánto se queda la luz roja encendida después de un encargo fallido. */
const ERROR_MS = 5 * 60_000;
/** Quién tiene sala: los agentes PF y CityPulse, que funciona en Internet y no como un proceso de este equipo. */
export type RoomId = PfId | 'citypulse';
/** Quién puede encargar algo: otro agente, JARVIS o la persona. */
export type Who = PfId | 'jarvis' | 'persona';

const TASKS: Partial<Record<PfId, string>> = {
  'contact-researcher': 'Buscando datos de contacto', commerce: 'Preparando un encargo comercial', 'email-writer': 'Redactando correos', 'email-sender': 'Preparando un envío',
  research: 'Investigando', analysis: 'Analizando datos', design: 'Diseñando', dev: 'Trabajando en una web', reports: 'Preparando un informe',
};
const OPS: [RegExp, string][] = [
  [/\/sends\/[^/]+\/send$/, 'Enviando un correo'], [/\/sends(\/|$)/, 'Preparando un envío'], [/\/support\/emails$/, 'Dando forma a una respuesta'],
  [/\/(approve|reject|authorize|decision|review-result)$/, 'Registrando tu decisión'], [/\/quality(\/|$)|\/review$/, 'Pidiendo una revisión'], [/\/reviews/, 'Revisando un trabajo'],
  [/\/proposals?(\/|$)/, 'Preparando una propuesta'], [/\/opportunities/, 'Actualizando una oportunidad'], [/\/calendar\/[^/]+\/draft$/, 'Escribiendo una publicación'], [/\/campaigns$/, 'Preparando una campaña'], [/\/campaigns\//, 'Actualizando una campaña'],
  [/\/tickets\/[^/]+\/draft$/, 'Preparando una respuesta'], [/\/tickets/, 'Atendiendo una consulta'], [/\/movements/, 'Apuntando un movimiento'], [/\/reports/, 'Preparando un informe'], [/\/sync$/, 'Leyendo los resultados de los demás'],
  [/\/results/, 'Guardando un resultado'], [/\/import/, 'Recibiendo datos'], [/\/clients/, 'Anotando un cliente'], [/\/drafts/, 'Retocando un borrador'],
];
const describe = (id: PfId, path: string) => {
  const p = path.split('?')[0]!;
  if (/\/projects$/.test(p)) return id === 'project-manager' ? 'Planificando un proyecto' : 'Anotando un proyecto';
  if (/^\/v1\/tasks(\/|$)/.test(p)) return id === 'project-manager' ? 'Actualizando una tarea' : TASKS[id] ?? 'Trabajando en un encargo';
  return OPS.find(([re]) => re.test(p))?.[1] ?? 'Trabajando en un encargo';
};

/** De qué va el encargo, solo a partir de campos que son un título (nunca claves ni el contenido entero). */
export function subject(body: unknown): string | null {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const input = (b.input ?? {}) as Record<string, unknown>;
  const named = (v: unknown) => (v && typeof v === 'object' ? (v as { name?: unknown }).name : undefined);
  const first = Array.isArray(b.businesses) ? named(b.businesses[0]) : undefined;
  const v = [b.title, b.subject, b.name, input.question, named(input.business), first, b.request, b.concept].find((x) => typeof x === 'string' && x.trim()) as string | undefined;
  return v ? v.trim().replace(/\s+/g, ' ').slice(0, 120) : null;
}

/** El motivo de un fallo, sin jerga: los agentes nombran variables que la persona nunca ve. */
export const plain = (e: string) => (/CITYPULSE_API_/.test(e) ? 'Falta conectar CityPulse: pon su dirección y su clave en Conectores' : e.replace(/^Error: /, '').replace(/ respondió HTTP \d+:/, ':'));

type Source = Pick<OfficeAgent, 'name' | 'role' | 'missing' | 'model' | 'order'> & { id: RoomId; installed: boolean; running: boolean; starting: boolean; busy: boolean; lastError: string | null; unplugged?: boolean };

/**
 * Qué hace cada agente PF en este instante. Solo se apunta lo que pasa de verdad: una petición abierta en su puerta, un
 * trabajo suyo en segundo plano o un texto que espera de la IA. Nada de esto se guarda en disco.
 */
export class PfLive {
  private jobs = new Map<number, OfficeJob & { agent: RoomId }>();
  private last = new Map<RoomId, NonNullable<OfficeAgent['last']>>();
  private log: OfficeEvent[] = [];
  private seq = 0;
  /** Lo rellena el conector mientras está activado: nombre, papel, qué le falta y si su proceso está en marcha. */
  source: (() => Source[]) | null = null;
  /** CityPulse, que no depende del conector de los agentes PF. */
  outside: (() => Source) | null = null;

  private event(e: Omit<OfficeEvent, 'seq' | 'at'>) {
    this.log.push({ ...e, seq: ++this.seq, at: new Date().toISOString() });
    if (this.log.length > KEEP) this.log.shift();
  }

  /**
   * Empieza un encargo. Devuelve cómo cambiar su texto y cómo cerrarlo. Con `as` se dice qué hace sin deducirlo de la ruta;
   * si es una consulta (`visit`), se anota como visita y solo se cuenta el final si falla.
   */
  begin(agent: RoomId, from: Who, path: string, body?: unknown, as?: { doing: string; about: string | null; visit?: boolean }) {
    const key = ++this.seq;
    const doing = as?.doing ?? (agent === 'citypulse' ? 'Consultando sus datos' : describe(agent, path));
    const started = Date.now();
    const job = { agent, from, doing, about: as ? as.about : subject(body), detail: null as string | null, thinking: false, since: new Date(started).toISOString() };
    this.jobs.set(key, job);
    const text = job.about ? `${doing}: ${job.about}` : doing;
    if (as?.visit && from !== 'jarvis' && from !== 'persona') this.visit(from, agent, text);
    else this.event({ kind: 'order', from, to: agent, text, ok: true });
    let open = true;
    return {
      started,
      detail: (t: string | null) => { job.detail = t; },
      end: (ok: boolean, error?: string) => {
        if (!open) return;
        open = false;
        if (error) error = plain(error);
        this.jobs.delete(key);
        this.last.set(agent, { at: new Date().toISOString(), doing, about: job.about, ok, ms: Date.now() - started, error: error?.slice(0, 240) ?? null });
        if (!as?.visit || !ok) this.event({ kind: 'result', from: agent, to: from, text: ok ? job.about ?? doing : error?.slice(0, 160) ?? 'No ha podido terminar', ok });
      },
    };
  }

  /** Mientras espera a la IA. */
  thinking(agent: PfId): () => void {
    const key = ++this.seq;
    this.jobs.set(key, { agent, from: 'jarvis', doing: 'Pensando con la IA', about: null, detail: null, thinking: true, since: new Date().toISOString() });
    return () => { this.jobs.delete(key); };
  }

  /** Un agente consulta datos de otro: no es un encargo, pero es una visita real. */
  visit(from: PfId, to: RoomId, text = 'Consulta sus datos') {
    const recent = this.log.findLast((e) => e.kind === 'visit' && e.from === from && e.to === to);
    if (!recent || Date.now() - Date.parse(recent.at) > 3000) this.event({ kind: 'visit', from, to, text, ok: true });
  }

  notice(from: PfId, title: string) { this.event({ kind: 'notice', from, to: 'jarvis', text: title.slice(0, 160), ok: true }); }

  jobsOf(id: RoomId): OfficeJob[] { return [...this.jobs.values()].filter((j) => j.agent === id).map(({ agent: _a, ...j }) => j); }

  state(): Pick<OfficeState, 'on' | 'agents' | 'events'> {
    const all = this.source ? [...this.source(), ...(this.outside ? [this.outside()] : [])] : [];
    const agents = all.map(({ installed, running, starting, busy, lastError, unplugged, ...a }): OfficeAgent => {
      let jobs = this.jobsOf(a.id);
      // Trabajo que dejó a medias y ha retomado al volver a abrir JARVIS.
      if (!jobs.length && busy && running) jobs = [{ from: 'jarvis', doing: 'Terminando un trabajo pendiente', about: null, detail: null, thinking: false, since: new Date().toISOString() }];
      const last = this.last.get(a.id) ?? null;
      const failed = lastError ?? (last && !last.ok && Date.now() - Date.parse(last.at) < ERROR_MS ? last.error ?? 'No ha podido terminar' : null);
      const state = !installed ? 'missing' : unplugged ? 'unplugged' : starting ? 'starting' : jobs.some((j) => j.thinking) ? 'thinking' : jobs.length ? 'working' : failed ? 'error' : running ? 'ready' : 'off';
      return { ...a, state, jobs, last, error: failed };
    });
    return { on: !!this.source, agents, events: [...this.log] };
  }
}
