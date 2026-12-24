import type { SystemEvent, SystemState, SystemStateEntry, SystemStateView } from '@jarvis/shared';
import type { Database } from '../storage/db';
import type { EventBus } from '../kernel/events';

const BUSY: Partial<Record<SystemEvent, SystemState>> = { listen: 'LISTENING', think: 'THINKING', work: 'WORKING', wait: 'WAITING', done: 'READY', error: 'ERROR', lock: 'LOCKED', sleep: 'SLEEPING', maintenance_on: 'MAINTENANCE' };

/**
 * Transiciones permitidas. Lo que no está aquí no puede ocurrir: en particular, un sonido
 * solo lleva a la pantalla de desbloqueo, y a READY solo se llega con «auth_ok» (o si el
 * usuario no ha puesto bloqueo, con «unprotected»).
 */
export const TRANSITIONS: Record<SystemState, Partial<Record<SystemEvent, SystemState>>> = {
  SLEEPING: { sound: 'LOCKED', open: 'LOCKED', auth_start: 'AUTHENTICATING', unprotected: 'READY' },
  LOCKED: { open: 'LOCKED', auth_start: 'AUTHENTICATING', timeout: 'SLEEPING', sleep: 'SLEEPING', unprotected: 'READY' },
  AUTHENTICATING: { auth_ok: 'READY', auth_fail: 'LOCKED', timeout: 'SLEEPING', lock: 'LOCKED', unprotected: 'READY' },
  READY: BUSY, LISTENING: BUSY, THINKING: BUSY, WORKING: BUSY, WAITING: BUSY,
  ERROR: { ...BUSY, recover: 'READY' },
  MAINTENANCE: { maintenance_off: 'READY', lock: 'LOCKED', sleep: 'SLEEPING' },
};
/** Estados en los que JARVIS está abierto (nadie bloqueado). */
export const OPEN_STATES: SystemState[] = ['READY', 'LISTENING', 'THINKING', 'WORKING', 'WAITING', 'ERROR', 'MAINTENANCE'];

const KEEP = 2000;

/** Máquina de estados central: una sola fuente para la interfaz, los indicadores y el registro. */
export class SystemStateMachine {
  private current: SystemState = 'READY';
  private at = new Date().toISOString();

  constructor(private db: Database, private bus: EventBus) {}

  get state(): SystemState { return this.current; }
  isOpen(): boolean { return OPEN_STATES.includes(this.current); }

  /** Estado de arranque: en reposo si hay bloqueo; si no, preparado. */
  boot(locked: boolean): void {
    this.current = locked ? 'SLEEPING' : 'READY';
    this.at = new Date().toISOString();
  }

  can(event: SystemEvent): boolean { return TRANSITIONS[this.current][event] !== undefined; }

  /** Aplica un evento. Devuelve false (y no cambia nada) si no está permitido en el estado actual. */
  dispatch(event: SystemEvent, detail = ''): boolean {
    const to = TRANSITIONS[this.current][event];
    if (!to) return false;
    const from = this.current;
    if (to === from) return true;
    this.current = to;
    this.at = new Date().toISOString();
    const r = this.db.prepare('INSERT INTO system_state_log (ts, from_state, to_state, event, detail) VALUES (?, ?, ?, ?, ?)').run(this.at, from, to, event, detail.slice(0, 200));
    if (Number(r.lastInsertRowid) % 200 === 0) this.db.prepare('DELETE FROM system_state_log WHERE id <= ?').run(Number(r.lastInsertRowid) - KEEP);
    this.bus.emit('system.state', { state: to, from, event });
    return true;
  }

  log(limit = 50): SystemStateEntry[] {
    return (this.db.prepare('SELECT * FROM system_state_log ORDER BY id DESC LIMIT ?').all(limit) as { id: number; ts: string; from_state: SystemState; to_state: SystemState; event: SystemEvent; detail: string }[])
      .map((r) => ({ id: r.id, ts: r.ts, from: r.from_state, to: r.to_state, event: r.event, detail: r.detail }));
  }
  view(): SystemStateView { return { state: this.current, since: this.at, log: this.log() }; }
}

/** Traduce lo que pasa de verdad (conversación, tareas, confirmaciones) a los estados de trabajo. */
export function followActivity(m: SystemStateMachine, bus: EventBus, busy: () => { waiting: boolean; working: boolean }): () => void {
  let talking: 'idle' | 'listening' | 'thinking' | 'executing' | 'error' = 'idle';
  const settle = () => {
    if (!m.isOpen() || m.state === 'MAINTENANCE') return;
    if (talking === 'error') { m.dispatch('error'); return; }
    if (talking === 'listening') { m.dispatch('listen'); return; }
    const b = busy();
    if (b.waiting) m.dispatch('wait');
    else if (talking === 'thinking') m.dispatch('think');
    else if (talking === 'executing' || b.working) m.dispatch('work');
    else m.dispatch(m.state === 'ERROR' ? 'recover' : 'done');
  };
  const off = [
    bus.on('assistant.state', ({ state }) => {
      talking = state === 'error' ? 'error' : state === 'listening' ? 'listening' : state === 'processing' || state === 'thinking' ? 'thinking' : state === 'executing' || state === 'speaking' ? 'executing' : 'idle';
      settle();
    }),
    bus.on('approval.requested', settle), bus.on('approval.resolved', settle), bus.on('task.updated', settle),
    bus.on('system.state', ({ from, state }) => { if (!OPEN_STATES.includes(from) && state === 'READY') settle(); }),
  ];
  return () => { for (const f of off) f(); };
}
