/**
 * Ejecuta órdenes de JARVIS sobre los servicios internos reales de la app.
 * Toda escritura pasa por ReminderService (validación + notificaciones) y está
 * bloqueada salvo que el usuario active "Permitir que JARVIS modifique".
 */
import type { Reminder, ReminderInput, ReminderPatch } from '../../domain/types';
import type { ReminderService } from '../../services/ReminderService';
import { AppError } from '../../utils/errors';
import {
  JARVIS_OPERATIONS,
  WRITE_OPERATIONS,
  type JarvisCommand,
  type JarvisErrorCode,
  type JarvisResult,
  type ReminderDTO,
} from './protocol';

export function toDTO(r: Reminder, timeZone: string): ReminderDTO {
  return {
    id: r.id,
    title: r.title,
    notes: r.notes,
    category: r.category,
    priority: r.priority,
    startDate: r.startDate,
    date: r.date,
    time: r.time,
    timeZone,
    recurrence: r.recurrence,
    status: r.status,
    completedAt: r.completedAt,
    updatedAt: r.updatedAt,
  };
}

const PATCH_KEYS = ['title', 'notes', 'category', 'priority', 'date', 'time', 'recurrence'] as const;

function pickPatch(data: unknown): ReminderPatch {
  if (!data || typeof data !== 'object') throw new AppError('validation', 'Faltan los datos');
  const out: Record<string, unknown> = {};
  for (const k of PATCH_KEYS) if (k in (data as object)) out[k] = (data as Record<string, unknown>)[k];
  return out as ReminderPatch;
}

function errorCode(e: unknown): JarvisErrorCode {
  if (e instanceof AppError) {
    if (e.code === 'validation') return 'validation';
    if (e.code === 'not_found') return 'not_found';
    if (e.code === 'forbidden') return 'forbidden';
  }
  return 'internal';
}

export class JarvisCommandHandler {
  constructor(
    private readonly service: ReminderService,
    private readonly policy: () => { allowWrite: boolean },
    private readonly timeZone: () => string,
  ) {}

  async handle(cmd: JarvisCommand): Promise<JarvisResult> {
    const id = typeof cmd?.id === 'string' ? cmd.id : '';
    if (!id || !(JARVIS_OPERATIONS as readonly string[]).includes(cmd.op)) {
      return { id, ok: false, error: { code: 'unsupported', message: `Operación no soportada: ${String(cmd?.op)}` } };
    }
    if (WRITE_OPERATIONS.includes(cmd.op) && !this.policy().allowWrite) {
      return { id, ok: false, error: { code: 'forbidden', message: 'El usuario no ha autorizado a JARVIS a modificar recordatorios' } };
    }
    try {
      return { id, ok: true, data: await this.execute(cmd) };
    } catch (e) {
      return { id, ok: false, error: { code: errorCode(e), message: e instanceof Error ? e.message : String(e) } };
    }
  }

  private requireId(params: Record<string, unknown> | undefined): string {
    const v = params?.id;
    if (typeof v !== 'string' || !v) throw new AppError('validation', 'Falta "id"');
    return v;
  }

  private async execute(cmd: JarvisCommand): Promise<unknown> {
    const tz = this.timeZone();
    const dto = (r: Reminder) => toDTO(r, tz);
    const p = cmd.params ?? {};
    switch (cmd.op) {
      case 'getReminders': {
        const status = p.status;
        const all = await this.service.getReminders();
        return all.filter((r) => (status === 'pending' || status === 'completed' ? r.status === status : true)).map(dto);
      }
      case 'getTodayTasks':
        return (await this.service.getTodayTasks()).map(dto);
      case 'getNextReminder': {
        const r = await this.service.getNextReminder();
        return r ? dto(r) : null;
      }
      case 'createReminder':
        return dto(await this.service.createReminder(pickPatch(p.data) as ReminderInput));
      case 'updateReminder':
        return dto(await this.service.updateReminder(this.requireId(p), pickPatch(p.data)));
      case 'completeReminder':
        return dto(await this.service.completeReminder(this.requireId(p)));
      case 'deleteReminder':
        await this.service.deleteReminder(this.requireId(p));
        return { deleted: true };
    }
  }
}
