/**
 * Alarmas de los recordatorios urgentes: aviso a la interfaz para abrir la
 * pantalla de alarma y registro de las que el usuario ya ha parado.
 */
import type { KeyValueStore } from '../../data/KeyValueStore';
import { alarmKey } from './planner';

export const TEST_ALARM_ID = 'test';
const STORE_KEY = 'alarms.stopped';
const MAX_STOPPED = 200;

export function alarmUrl(reminderId: string, date: string, time: string): string {
  return `/alarm/${encodeURIComponent(reminderId)}${date && time ? `?date=${date}&time=${encodeURIComponent(time)}` : ''}`;
}

type Listener = (url: string) => void;
const listeners = new Set<Listener>();
export function onAlarm(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function emitAlarm(url: string): void {
  listeners.forEach((l) => l(url));
}

/** Alarmas paradas. El conjunto es el mismo objeto que consulta el planificador. */
export class StoppedAlarms {
  readonly keys = new Set<string>();
  constructor(private readonly kv: KeyValueStore) {}

  async load(): Promise<void> {
    const saved = await this.kv.get<string[]>(STORE_KEY);
    if (Array.isArray(saved)) saved.forEach((k) => typeof k === 'string' && this.keys.add(k));
  }

  async stop(reminderId: string, date: string, time: string): Promise<void> {
    this.keys.add(alarmKey(reminderId, date, time));
    const recent = [...this.keys].slice(-MAX_STOPPED);
    this.keys.clear();
    recent.forEach((k) => this.keys.add(k));
    await this.kv.set(STORE_KEY, recent);
  }
}
