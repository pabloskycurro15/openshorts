/**
 * Motor del asistente (texto o voz).
 *
 * Flujo: texto → (Gemini o intérprete local) → orden validada → consulta o
 * propuesta de acción → confirmación del usuario → ReminderService.
 *
 * Garantías:
 *  - Las respuestas sobre tareas se generan con datos reales de la base de
 *    datos, nunca con texto inventado por el modelo.
 *  - Ninguna modificación (crear, completar, cambiar, eliminar) se ejecuta sin
 *    confirmación explícita, y solo se informa de "hecho" tras completarse.
 */
import { localDateOf } from '../domain/dates';
import { BUILTIN_CATEGORY_META } from '../domain/catalog';
import { describeRecurrence } from '../domain/recurrence';
import type { BuiltinCategoryId, LocalDate, LocalTime, Reminder } from '../domain/types';
import type { ReminderService } from '../services/ReminderService';
import { AppError, toAppError, toUserMessage } from '../utils/errors';
import { formatRelativeDate } from '../utils/format';
import { interpretAppCommandLocally, interpretLocally, interpretReply, type AppScreen, type AssistantCommand, type MissingField, type ReminderDraft, type SettingChange } from './commands';
import { ambiguousTimeOptions } from './dateResolver';
import { parseLocalCreate, parseWhenLocally } from './localParser';
import { parseModelJson, type AiTransport, type ChatTurn } from './GeminiClient';
import { organize, type OrganizerResult, type SuggestedChange } from './organizer';
import type { MemoryItem } from '../domain/memory';
import { COMMAND_SYSTEM_PROMPT, nowContext } from './prompts';

/** Un cambio dentro de una propuesta con varios (se confirman todos juntos). */
export type BatchStep =
  | { op: 'create'; draft: ReminderDraft & { date: LocalDate; time: LocalTime } }
  | { op: 'complete'; reminder: Reminder }
  | { op: 'delete'; reminder: Reminder }
  | { op: 'reschedule'; reminder: Reminder; date: LocalDate | null; time: LocalTime | null };

export type PendingAction =
  | { kind: 'confirm_batch'; steps: BatchStep[] }
  | { kind: 'agenda_consent'; text: string }
  | { kind: 'confirm_create'; draft: ReminderDraft & { date: LocalDate; time: LocalTime } }
  | { kind: 'choose_time'; draft: ReminderDraft; options: LocalTime[] }
  | { kind: 'confirm_complete'; reminder: Reminder }
  | { kind: 'confirm_delete'; reminder: Reminder }
  | { kind: 'confirm_reschedule'; reminder: Reminder; date: LocalDate | null; time: LocalTime | null }
  | { kind: 'choose_reminder'; op: 'complete' | 'delete' | 'reschedule'; candidates: Reminder[]; date?: LocalDate | null; time?: LocalTime | null }
  | { kind: 'confirm_change'; change: SuggestedChange }
  | { kind: 'organizer_consent' };

export interface AssistantResponse {
  text: string;
  action?: PendingAction;
  reminders?: Reminder[];
  organizer?: OrganizerResult;
  /** Sugerencia para abrir el editor manual con un borrador. */
  openEditor?: ReminderDraft;
  /** Efectos sobre la interfaz que la pantalla aplica (navegar, cambiar un ajuste). */
  effects?: { navigate?: { screen: AppScreen; date: LocalDate | null }; settings?: SettingChange };
  error?: boolean;
  /** Recuerdos que se acaban de guardar (la pantalla permite deshacerlo). */
  remembered?: MemoryItem[];
}

export interface AssistantDeps {
  service: ReminderService;
  getTransport: () => AiTransport | null;
  now: () => Date;
  timeZone: () => string;
  defaultTime: () => LocalTime;
  organizerConsent: () => boolean;
  /** Guarda que el usuario aceptó enviar datos mínimos al organizador. */
  grantOrganizerConsent?: () => void;
  /** Sincroniza con la base de datos en la nube; devuelve un resumen legible. */
  syncNow?: () => Promise<string>;
  /** Preferencias guardadas por el usuario (memoria), si la tiene activada. */
  memoryContext?: () => Promise<string>;
  /** Guarda los datos duraderos que propone la IA; devuelve los que eran nuevos. */
  remember?: (raw: unknown) => Promise<MemoryItem[]>;
  /** Permiso para enviar los próximos recordatorios (sin notas) al conversar. */
  agendaConsent?: () => boolean;
  grantAgendaConsent?: () => void;
  /** Conversación guardada en este dispositivo. */
  loadHistory?: () => Promise<ChatTurn[]>;
  saveHistory?: (turns: ChatTurn[]) => Promise<void>;
}

/** Turnos que se conservan y tamaño total: de sobra para una conversación larga. */
export const HISTORY_TURNS = 60;
export const HISTORY_CHARS = 80_000;

/** Recorta por el principio (lo más antiguo) y empieza siempre por el usuario. */
export function trimHistory(turns: ChatTurn[]): ChatTurn[] {
  const out: ChatTurn[] = [];
  let size = 0;
  for (let i = turns.length - 1; i >= 0 && out.length < HISTORY_TURNS; i--) {
    size += turns[i].text.length;
    if (size > HISTORY_CHARS) break;
    out.unshift(turns[i]);
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

const AGENDA_DAYS = 14;
const AGENDA_MAX = 60;

const SCREEN_NAMES: Record<AppScreen, string> = {
  home: 'el inicio',
  calendar: 'la agenda',
  assistant: 'el núcleo',
  settings: 'los ajustes',
  notifications: 'los ajustes de notificaciones',
  ai: 'los ajustes de Gemini',
  voice: 'los ajustes de voz',
  categories: 'las categorías',
  jarvis: 'la integración JARVIS',
  sync: 'la sincronización',
  about: 'la información de la app',
  new: 'un recordatorio nuevo',
  memory: 'tu memoria',
  plan: 'el planificador',
  tools: 'el centro de control',
  trips: 'el modo viaje',
  scan: 'el escáner',
  automations: 'las automatizaciones',
  profiles: 'los perfiles',
  backups: 'las copias de seguridad',
};

function describeSetting(c: SettingChange): string {
  switch (c.key) {
    case 'theme':
      return c.value === 'dark' ? 'He activado el modo oscuro.' : c.value === 'light' ? 'He activado el modo claro.' : 'El tema seguirá al del sistema.';
    case 'sound':
      return c.value ? 'Sonido de avisos activado.' : 'Sonido de avisos desactivado.';
    case 'vibration':
      return c.value ? 'Vibración activada.' : 'Vibración desactivada.';
    case 'speak':
      return c.value ? 'Leeré las respuestas en voz alta.' : 'Dejo de leer las respuestas en voz alta.';
    case 'accent':
      return 'Color de acento cambiado.';
  }
}

// Se comparan sin acentos: en JS `\b` no reconoce límites tras letras acentuadas ("sí").
const YES = /^(si|vale|ok|okay|confirmo|confirma|hazlo|adelante|de acuerdo|claro|perfecto|guardalo|correcto)(?=$|[\s,.!])/;
const NO = /^(no|cancela|cancelar|olvidalo|dejalo)(?=$|[\s,.!])/;
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^[¡¿\s]+/, '');

function listText(rs: Reminder[], today: LocalDate, withDate = false): string {
  return rs
    .slice(0, 8)
    .map((r) => (withDate ? `${r.title} (${formatRelativeDate(r.date, today)} a las ${r.time})` : `${r.title} a las ${r.time}`))
    .join('; ');
}

export class AssistantEngine {
  private pending: PendingAction | null = null;
  /** Orden original pendiente de aclaración (para combinar con la respuesta). */
  private clarifying: { text: string; draft: ReminderDraft } | null = null;

  private history: ChatTurn[] = [];
  private historyReady: Promise<void> | null = null;

  constructor(private readonly deps: AssistantDeps) {}

  /** Recupera la conversación guardada (una sola vez). */
  restore(): Promise<ChatTurn[]> {
    this.historyReady ??= (this.deps.loadHistory?.() ?? Promise.resolve([]))
      .catch(() => [] as ChatTurn[])
      .then((turns) => {
        this.history = trimHistory(turns);
      });
    return this.historyReady.then(() => [...this.history]);
  }

  private async record(role: ChatTurn['role'], text: string) {
    if (!text.trim()) return;
    this.history = trimHistory([...this.history, { role, text }]);
    await this.deps.saveHistory?.(this.history).catch(() => undefined);
  }

  /** Empieza de cero: olvida la conversación (no las memorias guardadas). */
  async newConversation(): Promise<void> {
    await this.restore();
    this.reset();
    this.history = [];
    await this.deps.saveHistory?.([]).catch(() => undefined);
  }

  get pendingAction(): PendingAction | null {
    return this.pending;
  }

  get aiAvailable(): boolean {
    return this.deps.getTransport() !== null;
  }

  reset() {
    this.pending = null;
    this.clarifying = null;
  }

  private today() {
    return localDateOf(this.deps.now());
  }

  /** Punto de entrada: procesa lo que el usuario dice o escribe. */
  async handle(input: string): Promise<AssistantResponse> {
    const text = input.trim();
    if (!text) return { text: 'No te he oído bien. ¿Puedes repetirlo?' };
    await this.restore();
    const res = await this.process(text);
    await this.record('user', text);
    if (!res.error) await this.record('model', res.text);
    return res;
  }

  private async process(text: string): Promise<AssistantResponse> {
    // "Sí" / "no" a secas (también por voz). Si la frase sigue ("sí, y además…",
    // "no, mejor a las siete"), se atiende también lo demás.
    const words = text.split(/\s+/).length;
    const long = words > 4;
    if (this.pending && YES.test(plain(text)) && long && this.aiAvailable && this.pending.kind !== 'choose_time' && this.pending.kind !== 'choose_reminder') {
      const done = await this.confirm(false);
      if (done.error) return done;
      const next = await this.runCommand(text, `(La propuesta anterior ya está confirmada y guardada: «${done.text}». Atiende solo lo demás.)`);
      return { ...next, text: `${done.text}\n\n${next.text}` };
    }
    if (this.pending && YES.test(plain(text))) {
      if (this.pending.kind === 'choose_time' || this.pending.kind === 'choose_reminder') {
        return { text: 'Elige una de las opciones, por favor.', action: this.pending };
      }
      return this.confirm(false);
    }
    if ((this.pending || this.clarifying) && NO.test(plain(text)) && !(long && this.aiAvailable)) {
      this.reset();
      return { text: 'De acuerdo, lo he cancelado. No he cambiado nada.' };
    }

    // Respuesta a una pregunta de aclaración.
    if (this.clarifying) {
      const clar = this.clarifying;
      if (!this.aiAvailable) {
        // Sin IA: se extrae la fecha/hora de la respuesta y se completa el borrador.
        const when = parseWhenLocally(text, this.deps.now());
        if (when.date || when.time) {
          this.clarifying = null;
          const draft = { ...clar.draft, date: clar.draft.date ?? when.date, time: clar.draft.time ?? when.time?.time ?? null };
          const missing: MissingField[] = [];
          if (!draft.date) missing.push('date');
          if (!draft.time) missing.push('time');
          const opts = !clar.draft.time && when.time?.ambiguous ? ambiguousTimeOptions(when.time.time) : [];
          return this.execute({ type: 'create', draft, missing, timeOptions: opts.length > 1 ? opts : [], question: null }, `${clar.text}. ${text}`);
        }
      } else {
        this.clarifying = null;
        return this.runCommand(`${clar.text}. ${text}`);
      }
    }
    this.pending = null;
    return this.runCommand(text);
  }

  /** Próximos recordatorios en texto breve (sin notas ni identificadores). */
  private async agendaContext(): Promise<string> {
    const today = this.today();
    const until = localDateOf(new Date(this.deps.now().getTime() + AGENDA_DAYS * 86_400_000));
    const [occ, overdue] = await Promise.all([this.deps.service.getOccurrences(today, until), this.deps.service.getOverdue()]);
    const pending = occ.filter((o) => !o.completed);
    const line = (r: Reminder, date: string, time: string) => `- ${date} ${time} ${r.title} [prioridad ${r.priority}${r.durationMin ? `, ${r.durationMin} min` : ''}]`;
    const parts = [`AGENDA de los próximos ${AGENDA_DAYS} días:`, ...(pending.length ? pending.slice(0, AGENDA_MAX).map((o) => line(o.reminder, o.date, o.time)) : ['(vacía)'])];
    if (pending.length > AGENDA_MAX) parts.push(`(y ${pending.length - AGENDA_MAX} más)`);
    if (overdue.length) parts.push('Vencidos sin completar:', ...overdue.slice(0, 15).map((r) => line(r, r.date, r.time)));
    return parts.join('\n');
  }

  private async runCommand(text: string, note = ''): Promise<AssistantResponse> {
    const now = this.deps.now();
    const transport = this.deps.getTransport();

    if (transport) {
      try {
        const agenda = this.deps.agendaConsent?.() === true;
        const context = [
          nowContext(now, this.deps.timeZone()),
          (await this.deps.memoryContext?.().catch(() => '')) ?? '',
          agenda ? await this.agendaContext().catch(() => '') : '(AGENDA no compartida)',
          note,
        ];
        const prompt = [...context.filter(Boolean), `Usuario: ${text}`].join('\n');
        const ask = async () => interpretReply(parseModelJson(await transport.generateJson(COMMAND_SYSTEM_PROMPT, prompt, { history: this.history, smart: true })), now);
        // Una respuesta mal formada es pasajera: se pide otra vez antes de rendirse.
        const answer = await ask().catch((e) => {
          if (toAppError(e).code === 'ai_bad_response') return ask();
          throw e;
        });
        const res = await this.attend(answer.reply, answer.commands, text);
        const remembered = answer.remember ? ((await this.deps.remember?.(answer.remember).catch(() => [])) ?? []) : [];
        return remembered.length ? { ...res, remembered } : res;
      } catch (e) {
        // Si la IA falla, el intérprete local solo sirve para frases cortas: con un
        // mensaje largo entendería una parte y perdería el resto.
        const local = text.length <= 160 ? (interpretAppCommandLocally(text) ?? parseLocalCreate(text, now) ?? interpretLocally(text, now)) : null;
        if (!local) return { text: toUserMessage(e), error: true };
        return this.execute(local, text);
      }
    }

    const command = interpretAppCommandLocally(text) ?? parseLocalCreate(text, now) ?? interpretLocally(text, now);
    if (!command) {
      const wantsCreate = /recu[eé]rdame|a[ñn]ade|crea|apunta|tengo (un|una)/i.test(text);
      return {
        text: wantsCreate
          ? 'No he entendido bien la orden sin IA. Te abro el formulario para que lo crees a mano (o prueba con «Recuérdame mañana a las 18:00 llamar a mamá»).'
          : 'Sin IA puedo decirte qué tienes hoy, tu próximo recordatorio, tus pendientes o marcar una tarea como completada. Configura Gemini en Ajustes para más.',
        openEditor: wantsCreate ? { title: '', notes: '', category: 'other', priority: 'medium', date: null, time: null, recurrence: { freq: 'none', interval: 1, weekdays: [], until: null } } : undefined,
      };
    }
    return this.execute(command, text);
  }

  /** Atiende la respuesta de la IA: solo texto, una orden o varias. */
  private async attend(reply: string, commands: AssistantCommand[], text: string): Promise<AssistantResponse> {
    if (commands.some((c) => c.type === 'need_agenda')) {
      if (this.deps.agendaConsent?.()) return { text: reply || 'No he podido analizar tu agenda. ¿Me lo preguntas de otra forma?' };
      this.pending = { kind: 'agenda_consent', text };
      return {
        text: `Para responderte necesito leer tu agenda: enviaría a Gemini el título, la fecha, la hora, la prioridad y la duración de tus próximos ${AGENDA_DAYS} días y de lo vencido (sin notas). ¿Me das permiso? Podrás quitarlo en Ajustes → Inteligencia artificial.`,
        action: this.pending,
      };
    }
    if (commands.length === 0) return { text: reply || 'No lo he entendido del todo. ¿Me lo dices de otra forma?' };
    if (commands.length === 1) {
      const res = await this.execute(commands[0], text);
      // La explicación de la IA acompaña a la propuesta; los datos los pone siempre la app.
      return reply && commands[0].type !== 'reply' && commands[0].type !== 'unknown' ? { ...res, text: `${reply}\n\n${res.text}` } : reply && commands[0].type === 'unknown' ? { text: reply } : res;
    }

    const steps: BatchStep[] = [];
    const notes: string[] = [];
    let extra: AssistantResponse = { text: '' };
    const { service } = this.deps;
    for (const c of commands) {
      if (c.type === 'create') {
        if (c.missing.length === 0 && c.draft.date && c.draft.time) steps.push({ op: 'create', draft: c.draft as ReminderDraft & { date: LocalDate; time: LocalTime } });
        else if (c.draft.title) notes.push(`Me falta ${c.missing.includes('date') ? (c.missing.includes('time') ? 'el día y la hora' : 'el día') : 'la hora'} de «${c.draft.title}»: dímelo y lo añado.`);
      } else if (c.type === 'complete' || c.type === 'delete' || c.type === 'reschedule') {
        const found = await service.findReminders(c.target);
        if (found.length === 1) steps.push(c.type === 'reschedule' ? { op: 'reschedule', reminder: found[0], date: c.date, time: c.time } : { op: c.type, reminder: found[0] });
        else notes.push(found.length ? `Hay ${found.length} recordatorios que coinciden con «${c.target}»: dime cuál.` : `No encuentro «${c.target}».`);
      } else if (c.type !== 'unknown' && c.type !== 'organize') {
        const res = await this.execute(c, text);
        notes.push(res.text);
        extra = { ...extra, ...(res.effects ? { effects: { ...extra.effects, ...res.effects } } : {}), ...(res.reminders ? { reminders: [...(extra.reminders ?? []), ...res.reminders] } : {}) };
      }
    }
    const parts = [reply, ...notes].filter(Boolean);
    if (steps.length) {
      this.pending = { kind: 'confirm_batch', steps };
      parts.push(steps.length === 1 ? 'He preparado este cambio. ¿Lo guardo?' : `He preparado ${steps.length} cambios. ¿Los guardo todos?`);
      return { ...extra, text: parts.join('\n\n'), action: this.pending };
    }
    return { ...extra, text: parts.join('\n\n') || 'No lo he entendido del todo. ¿Me lo dices de otra forma?' };
  }

  private async execute(cmd: AssistantCommand, originalText: string): Promise<AssistantResponse> {
    const { service } = this.deps;
    const today = this.today();
    switch (cmd.type) {
      case 'list_today': {
        const rs = await service.getTodayTasks();
        const overdue = (await service.getPending()).filter((r) => r.date < today);
        if (rs.length === 0 && overdue.length === 0) return { text: 'Hoy no tienes recordatorios pendientes.' };
        let t = rs.length ? `Hoy tienes ${rs.length} ${rs.length === 1 ? 'recordatorio' : 'recordatorios'}: ${listText(rs, today)}.` : 'Hoy no tienes recordatorios nuevos.';
        if (overdue.length) t += ` Además tienes ${overdue.length} ${overdue.length === 1 ? 'pendiente vencido' : 'pendientes vencidos'}.`;
        return { text: t, reminders: [...overdue, ...rs] };
      }
      case 'next': {
        const r = await service.getNextReminder();
        return r
          ? { text: `Tu próximo recordatorio es «${r.title}», ${formatRelativeDate(r.date, today)} a las ${r.time}.`, reminders: [r] }
          : { text: 'No tienes recordatorios próximos.' };
      }
      case 'list_pending': {
        const rs = await service.getPending();
        if (rs.length === 0) return { text: 'No tienes tareas pendientes. ¡Todo al día!' };
        return { text: `Tienes ${rs.length} ${rs.length === 1 ? 'tarea pendiente' : 'tareas pendientes'}: ${listText(rs, today, true)}${rs.length > 8 ? '…' : '.'}`, reminders: rs };
      }
      case 'list_date': {
        const occ = (await service.getOccurrences(cmd.date, cmd.date)).filter((o) => !o.completed);
        const when = formatRelativeDate(cmd.date, today);
        if (occ.length === 0) return { text: `No tienes nada ${when}.` };
        return { text: `${when.charAt(0).toUpperCase() + when.slice(1)} tienes: ${occ.map((o) => `${o.reminder.title} a las ${o.time}`).join('; ')}.`, reminders: occ.map((o) => o.reminder) };
      }
      case 'create': {
        if (cmd.missing.includes('title')) {
          return { text: cmd.question ?? '¿Qué quieres que te recuerde?' };
        }
        if (cmd.missing.length > 0) {
          this.clarifying = { text: originalText, draft: cmd.draft };
          const ask = cmd.missing.includes('date') && cmd.missing.includes('time')
            ? `¿Para qué día y a qué hora quieres el recordatorio «${cmd.draft.title}»?`
            : cmd.missing.includes('date')
              ? `¿Qué día quieres el recordatorio «${cmd.draft.title}»?`
              : `¿A qué hora te aviso de «${cmd.draft.title}»?`;
          if (cmd.missing.length === 1 && cmd.missing[0] === 'time') {
            const options = [this.deps.defaultTime()];
            this.pending = { kind: 'choose_time', draft: cmd.draft, options };
            return { text: `${ask} Si no hay hora concreta, puedo avisarte a las ${options[0]}.`, action: this.pending };
          }
          return { text: cmd.question ?? ask };
        }
        return this.proposeCreate(cmd.draft, cmd.timeOptions.length > 1, cmd.timeOptions);
      }
      case 'complete':
      case 'delete':
      case 'reschedule': {
        const candidates = await service.findReminders(cmd.target);
        if (candidates.length === 0) {
          return { text: `No encuentro ningún recordatorio pendiente que coincida con «${cmd.target}».` };
        }
        const extra = cmd.type === 'reschedule' ? { date: cmd.date, time: cmd.time } : {};
        if (candidates.length > 1) {
          this.pending = { kind: 'choose_reminder', op: cmd.type, candidates: candidates.slice(0, 5), ...extra };
          return { text: `He encontrado ${candidates.length} recordatorios parecidos. ¿Cuál?`, action: this.pending };
        }
        return this.proposeOp(cmd.type, candidates[0], extra.date ?? null, extra.time ?? null);
      }
      case 'organize': {
        if (!this.deps.getTransport()) {
          return { text: 'La organización inteligente necesita Gemini. Configúralo en Ajustes → Inteligencia artificial.' };
        }
        if (!this.deps.organizerConsent()) {
          this.pending = { kind: 'organizer_consent' };
          return {
            text: 'Para organizar tu día enviaré a Gemini el título, fecha, hora, categoría y prioridad de tus pendientes de los próximos 7 días (sin notas). ¿Te parece bien?',
            action: this.pending,
          };
        }
        return this.runOrganizer();
      }
      case 'navigate': {
        const where = SCREEN_NAMES[cmd.screen];
        const when = cmd.screen === 'calendar' && cmd.date ? ` en ${formatRelativeDate(cmd.date, today)}` : '';
        return { text: `Abriendo ${where}${when}.`, effects: { navigate: { screen: cmd.screen, date: cmd.date } } };
      }
      case 'set_setting':
        // Cambios de ajustes: reversibles al instante, se aplican sin confirmación.
        return { text: describeSetting(cmd.change), effects: { settings: cmd.change } };
      case 'list_category': {
        const label = cmd.category.startsWith('custom:') ? 'esa categoría' : BUILTIN_CATEGORY_META[cmd.category as BuiltinCategoryId].label.toLowerCase();
        const rs = (await service.getPending()).filter((r) => r.category === cmd.category);
        if (rs.length === 0) return { text: `No tienes nada pendiente en ${label}.` };
        return { text: `En ${label} tienes ${rs.length}: ${listText(rs, today, true)}.`, reminders: rs };
      }
      case 'list_overdue': {
        const rs = (await service.getOverdue()).slice(0, 20);
        if (rs.length === 0) return { text: 'No tienes nada vencido. Vas al día.' };
        return { text: `Tienes ${rs.length} ${rs.length === 1 ? 'vencido' : 'vencidos'}: ${listText(rs, today, true)}.`, reminders: rs };
      }
      case 'search': {
        const rs = await service.findReminders(cmd.target, { includeCompleted: true });
        if (rs.length === 0) return { text: `No encuentro nada que coincida con «${cmd.target}».` };
        return { text: `He encontrado ${rs.length}: ${listText(rs, today, true)}.`, reminders: rs };
      }
      case 'sync_now': {
        if (!this.deps.syncNow) return { text: 'La sincronización en la nube no está configurada. Actívala en Ajustes → Sincronización.' };
        return { text: await this.deps.syncNow() };
      }
      case 'need_agenda':
        return this.attend('', [cmd], originalText);
      case 'reply':
        return { text: cmd.text };
      case 'unknown':
      default:
        return { text: cmd.type === 'unknown' && cmd.question ? cmd.question : 'No lo he entendido. Puedes pedirme, por ejemplo: «Recuérdame estudiar mañana a las seis» o «¿Qué tengo hoy?».' };
    }
  }

  private proposeCreate(draft: ReminderDraft, ambiguous: boolean, options: LocalTime[] = []): AssistantResponse {
    if (!draft.date || !draft.time) {
      this.clarifying = { text: '', draft };
      return { text: '¿A qué hora?' };
    }
    if (ambiguous) {
      const opts = options.length > 1 ? options : [draft.time];
      if (opts.length > 1) {
        this.pending = { kind: 'choose_time', draft, options: opts };
        return { text: `¿A las ${opts[0]} o a las ${opts[1]}?`, action: this.pending };
      }
    }
    const full = draft as ReminderDraft & { date: LocalDate; time: LocalTime };
    this.pending = { kind: 'confirm_create', draft: full };
    const rec = draft.recurrence.freq !== 'none' ? ` (${describeRecurrence({ startDate: full.date, recurrence: draft.recurrence }).toLowerCase()})` : '';
    return {
      text: `Voy a crear «${draft.title}» ${formatRelativeDate(full.date, this.today())} a las ${full.time}${rec}. ¿Lo guardo?`,
      action: this.pending,
    };
  }

  private proposeOp(op: 'complete' | 'delete' | 'reschedule', r: Reminder, date: LocalDate | null, time: LocalTime | null): AssistantResponse {
    const today = this.today();
    if (op === 'complete') {
      this.pending = { kind: 'confirm_complete', reminder: r };
      return { text: `¿Marco como completada «${r.title}» (${formatRelativeDate(r.date, today)} a las ${r.time})?`, action: this.pending };
    }
    if (op === 'delete') {
      this.pending = { kind: 'confirm_delete', reminder: r };
      const rep = r.recurrence.freq !== 'none' ? ' Se eliminará toda la serie.' : '';
      return { text: `¿Elimino «${r.title}»?${rep} Esta acción no se puede deshacer.`, action: this.pending };
    }
    this.pending = { kind: 'confirm_reschedule', reminder: r, date, time };
    const newDate = date ? formatRelativeDate(date, today) : formatRelativeDate(r.date, today);
    return { text: `¿Cambio «${r.title}» a ${newDate} a las ${time ?? r.time}?`, action: this.pending };
  }

  /** El usuario elige una hora entre las opciones propuestas. */
  chooseTime(time: LocalTime): AssistantResponse {
    const p = this.pending;
    if (!p || p.kind !== 'choose_time') return { text: 'No hay nada pendiente de elegir.' };
    this.clarifying = null;
    return this.proposeCreate({ ...p.draft, time }, false);
  }

  /** El usuario elige uno de varios recordatorios candidatos. */
  chooseReminder(id: string): AssistantResponse {
    const p = this.pending;
    if (!p || p.kind !== 'choose_reminder') return { text: 'No hay nada pendiente de elegir.' };
    const r = p.candidates.find((c) => c.id === id);
    if (!r) return { text: 'Esa opción no es válida.' };
    return this.proposeOp(p.op, r, p.date ?? null, p.time ?? null);
  }

  proposeChange(change: SuggestedChange): AssistantResponse {
    this.pending = { kind: 'confirm_change', change };
    const what = change.action === 'set_priority' ? `cambiar la prioridad de «${change.title}» a ${change.priority}` : `mover «${change.title}» a ${change.date ? formatRelativeDate(change.date, this.today()) : 'la misma fecha'}${change.time ? ` a las ${change.time}` : ''}`;
    return { text: `¿Quieres ${what}?`, action: this.pending };
  }

  /** Ejecuta la acción pendiente tras la confirmación del usuario (`record`: la guarda en la conversación). */
  async confirm(record = true): Promise<AssistantResponse> {
    const res = await this.runPending();
    if (record && !res.error) {
      await this.record('user', 'Sí, confírmalo.');
      await this.record('model', res.text);
    }
    return res;
  }

  private async runPending(): Promise<AssistantResponse> {
    const p = this.pending;
    if (!p) return { text: 'No hay ninguna acción pendiente.' };
    const { service } = this.deps;
    const today = this.today();
    try {
      switch (p.kind) {
        case 'confirm_create': {
          const r = await service.createReminder({ ...p.draft });
          this.reset();
          return { text: `Hecho. He creado «${r.title}» para ${formatRelativeDate(r.date, today)} a las ${r.time}. Te avisaré a esa hora.`, reminders: [r] };
        }
        case 'confirm_complete': {
          const r = await service.completeReminder(p.reminder.id);
          this.reset();
          return {
            text: r.status === 'completed' ? `Hecho. «${r.title}» está completada.` : `Hecho. He completado «${r.title}». La próxima vez será ${formatRelativeDate(r.date, today)} a las ${r.time}.`,
          };
        }
        case 'confirm_delete': {
          await service.deleteReminder(p.reminder.id);
          this.reset();
          return { text: `He eliminado «${p.reminder.title}».` };
        }
        case 'confirm_reschedule': {
          const r = await service.updateReminder(p.reminder.id, { ...(p.date ? { date: p.date } : {}), ...(p.time ? { time: p.time } : {}) });
          this.reset();
          return { text: `Hecho. «${r.title}» queda para ${formatRelativeDate(r.date, today)} a las ${r.time}.` };
        }
        case 'confirm_change': {
          const c = p.change;
          const r = await service.updateReminder(c.reminderId, c.action === 'set_priority' ? { priority: c.priority! } : { ...(c.date ? { date: c.date } : {}), ...(c.time ? { time: c.time } : {}) });
          this.reset();
          return { text: `Aplicado: «${r.title}» actualizado.` };
        }
        case 'confirm_batch': {
          this.reset();
          const failed: string[] = [];
          const done: Reminder[] = [];
          for (const s of p.steps) {
            const title = s.op === 'create' ? s.draft.title : s.reminder.title;
            try {
              if (s.op === 'create') done.push(await service.createReminder({ ...s.draft }));
              else if (s.op === 'complete') done.push(await service.completeReminder(s.reminder.id));
              else if (s.op === 'delete') {
                await service.deleteReminder(s.reminder.id);
                done.push(s.reminder);
              } else if (s.op === 'reschedule') done.push(await service.updateReminder(s.reminder.id, { ...(s.date ? { date: s.date } : {}), ...(s.time ? { time: s.time } : {}) }));
            } catch (e) {
              const err = toAppError(e);
              failed.push(`«${title}» (${err.code === 'validation' ? err.message : toUserMessage(err)})`);
            }
          }
          const deleted = new Set(p.steps.filter((s) => s.op === 'delete').map((s) => (s.op === 'delete' ? s.reminder.id : '')));
          const text = `${done.length ? `Hecho. ${done.length === 1 ? 'He guardado 1 cambio' : `He guardado ${done.length} cambios`}: ${done.map((r) => `«${r.title}»`).join(', ')}.` : ''}${failed.length ? ` No he podido con ${failed.join('; ')}.` : ''}`.trim();
          return { text, reminders: done.filter((r) => !deleted.has(r.id)), error: done.length === 0 };
        }
        case 'agenda_consent':
          this.reset();
          this.deps.grantAgendaConsent?.();
          return this.runCommand(p.text);
        case 'organizer_consent':
          this.reset();
          this.deps.grantOrganizerConsent?.();
          return this.runOrganizer();
        default:
          return { text: 'Elige una de las opciones.', action: p };
      }
    } catch (e) {
      const err = toAppError(e);
      this.reset();
      return { text: `No se ha podido completar la acción: ${err.code === 'validation' ? err.message : toUserMessage(err)}`, error: true };
    }
  }

  cancel(): AssistantResponse {
    this.reset();
    // Que la IA sepa después que la propuesta anterior no se guardó.
    void this.record('user', 'No, cancélalo.').then(() => this.record('model', 'Cancelado. No he cambiado nada.'));
    return { text: 'Cancelado. No he cambiado nada.' };
  }

  private async runOrganizer(): Promise<AssistantResponse> {
    const transport = this.deps.getTransport();
    if (!transport) throw new AppError('ai_not_configured', 'IA no configurada');
    const now = this.deps.now();
    const { service } = this.deps;
    try {
      const today = this.today();
      const [all, occ] = await Promise.all([service.getReminders(), service.getOccurrences(today, localDateOf(new Date(now.getTime() + 7 * 86400000)))]);
      const result = await organize(transport, all, occ, now, this.deps.timeZone(), (await this.deps.memoryContext?.().catch(() => '')) ?? '');
      let text = result.summary;
      if (result.conflicts.length) text += ` Ojo: hay ${result.conflicts.length} posible${result.conflicts.length > 1 ? 's' : ''} conflicto${result.conflicts.length > 1 ? 's' : ''} de horario.`;
      if (result.changes.length) text += ' Te propongo algunos cambios; ninguno se aplicará sin tu confirmación.';
      return { text, organizer: result };
    } catch (e) {
      return { text: toUserMessage(e), error: true };
    }
  }
}
