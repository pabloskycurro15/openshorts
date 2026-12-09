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
import { interpretAppCommandLocally, interpretCommand, interpretLocally, type AppScreen, type AssistantCommand, type MissingField, type ReminderDraft, type SettingChange } from './commands';
import { ambiguousTimeOptions } from './dateResolver';
import { parseLocalCreate, parseWhenLocally } from './localParser';
import { parseModelJson, type AiTransport } from './GeminiClient';
import { organize, type OrganizerResult, type SuggestedChange } from './organizer';
import { COMMAND_SYSTEM_PROMPT, nowContext } from './prompts';

export type PendingAction =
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
}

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

  constructor(private readonly deps: AssistantDeps) {}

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

    // Respuestas de confirmación por voz ("sí", "no").
    if (this.pending && YES.test(plain(text))) {
      if (this.pending.kind === 'choose_time' || this.pending.kind === 'choose_reminder') {
        return { text: 'Elige una de las opciones, por favor.', action: this.pending };
      }
      return this.confirm();
    }
    if ((this.pending || this.clarifying) && NO.test(plain(text))) {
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

  private async runCommand(text: string): Promise<AssistantResponse> {
    const now = this.deps.now();
    const transport = this.deps.getTransport();
    let command: AssistantCommand | null = null;

    if (transport) {
      try {
        const raw = await transport.generateJson(COMMAND_SYSTEM_PROMPT, `${nowContext(now, this.deps.timeZone())}\nUsuario: ${text}`);
        command = interpretCommand(parseModelJson(raw), now);
      } catch (e) {
        // Si la IA falla, intentamos el intérprete local para consultas.
        command = interpretAppCommandLocally(text) ?? parseLocalCreate(text, now) ?? interpretLocally(text, now);
        if (!command) return { text: toUserMessage(e), error: true };
      }
    } else {
      command = interpretAppCommandLocally(text) ?? parseLocalCreate(text, now) ?? interpretLocally(text, now);
      if (!command) {
        const wantsCreate = /recu[eé]rdame|a[ñn]ade|crea|apunta|tengo (un|una)/i.test(text);
        return {
          text: wantsCreate
            ? 'No he entendido bien la orden sin IA. Te abro el formulario para que lo crees a mano (o prueba con «Recuérdame mañana a las 18:00 llamar a mamá»).'
            : 'Sin IA puedo decirte qué tienes hoy, tu próximo recordatorio, tus pendientes o marcar una tarea como completada. Configura Gemini en Ajustes para más.',
          openEditor: wantsCreate ? { title: '', notes: '', category: 'other', priority: 'medium', date: null, time: null, recurrence: { freq: 'none', interval: 1, weekdays: [], until: null } } : undefined,
        };
      }
    }
    return this.execute(command, text);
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

  /** Ejecuta la acción pendiente tras la confirmación del usuario. */
  async confirm(): Promise<AssistantResponse> {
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
