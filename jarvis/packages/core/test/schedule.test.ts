import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Principal } from '@jarvis/shared';
import { createJarvis, type Jarvis } from '../src/app';
import { computeNextRun } from '../src/automations/manager';
import { parseSchedule } from '../src/automations/schedule';
import { loadConfig } from '../src/kernel/config';
import { Lease } from '../src/kernel/lease';
import { fromZoned, zonedDate, zonedTime } from '../src/kernel/time';
import { buildServer } from '../src/server/http';
import { openDatabase } from '../src/storage/db';
import { ScriptedProvider } from './fakes';
import { tmpDir } from './helpers';

const TZ = 'Europe/Madrid';
const USER: Principal = { kind: 'user', id: 'owner' };
// Miércoles 23-12-2026, 15:17 en Madrid.
const NOW = fromZoned(2026, 12, 23, 15, 17, TZ);
const p = (t: string, now = NOW) => parseSchedule(t, now, TZ);
const local = (d: Date | string | null) => (d ? `${zonedDate(new Date(d), TZ)} ${zonedTime(new Date(d), TZ)}` : null);

describe('Reloj con zona horaria', () => {
  it('la hora es la de Madrid aunque el servidor esté en otra; los cambios de hora no la mueven', () => {
    expect(fromZoned(2026, 7, 1, 9, 0, TZ).toISOString()).toBe('2026-07-01T07:00:00.000Z');
    expect(fromZoned(2026, 12, 1, 9, 0, TZ).toISOString()).toBe('2026-12-01T08:00:00.000Z');
    // 29-3-2026: de 2:00 se pasa a 3:00. Las 2:30 no existen → 3:30. 25-10-2026: las 2:30 ocurren dos veces → la primera.
    expect(local(fromZoned(2026, 3, 29, 2, 30, TZ))).toBe('2026-03-29 03:30');
    expect(fromZoned(2026, 10, 25, 2, 30, TZ).toISOString()).toBe('2026-10-25T00:30:00.000Z');
    const daily = { type: 'daily' as const, time: '09:00', days: [1, 2, 3, 4, 5, 6, 7] };
    expect(local(computeNextRun(daily, fromZoned(2026, 3, 28, 10, 0, TZ), null, TZ))).toBe('2026-03-29 09:00');
    // Funciona igual al otro lado del mundo y con el día cambiado respecto a UTC.
    expect(fromZoned(2026, 1, 1, 0, 30, 'Pacific/Auckland').toISOString()).toBe('2025-12-31T11:30:00.000Z');
  });

  it('mensual: el día pedido, o el último si el mes es más corto', () => {
    const t = (day: number) => ({ type: 'monthly' as const, day, time: '10:00' });
    expect(local(computeNextRun(t(25), NOW, null, TZ))).toBe('2026-12-25 10:00');
    expect(local(computeNextRun(t(5), NOW, null, TZ))).toBe('2027-01-05 10:00');
    expect(local(computeNextRun(t(31), fromZoned(2027, 1, 31, 12, 0, TZ), null, TZ))).toBe('2027-02-28 10:00');
    expect(local(computeNextRun(t(30), fromZoned(2028, 2, 1, 0, 0, TZ), null, TZ))).toBe('2028-02-29 10:00');
  });
});

describe('Horarios escritos con frases normales (sin IA)', () => {
  it.each([
    ['cada día a las 8', { type: 'daily', time: '08:00', days: [1, 2, 3, 4, 5, 6, 7] }],
    ['Todos los días a las 9 y media de la noche', { type: 'daily', time: '21:30', days: [1, 2, 3, 4, 5, 6, 7] }],
    ['todas las mañanas a las 7:15', { type: 'daily', time: '07:15', days: [1, 2, 3, 4, 5, 6, 7] }],
    ['cada lunes a las 9', { type: 'daily', time: '09:00', days: [1] }],
    ['los lunes, miércoles y viernes a las 18:30', { type: 'daily', time: '18:30', days: [1, 3, 5] }],
    ['de lunes a viernes a las ocho menos cuarto', { type: 'daily', time: '07:45', days: [1, 2, 3, 4, 5] }],
    ['entre semana a mediodía', { type: 'daily', time: '12:00', days: [1, 2, 3, 4, 5] }],
    ['los fines de semana a las 11h', { type: 'daily', time: '11:00', days: [6, 7] }],
    ['cada domingo a las 12 de la noche', { type: 'daily', time: '00:00', days: [7] }],
    ['cada 2 horas', { type: 'interval', minutes: 120 }],
    ['cada media hora', { type: 'interval', minutes: 30 }],
    ['cada cuarenta minutos', null],
    ['el día 25 de cada mes a las 10', { type: 'monthly', day: 25, time: '10:00' }],
    ['cada mes, el día 1 a las 9', { type: 'monthly', day: 1, time: '09:00' }],
    ['el último día de cada mes a las 20:00', { type: 'monthly', day: 31, time: '20:00' }],
    ['mañana a las 5 de la tarde', { type: 'once', at: '2026-12-24T17:00' }],
    ['pasado mañana por la mañana a las 10', null],
    ['hoy a las 20:45', { type: 'once', at: '2026-12-23T20:45' }],
    ['esta noche a las 10', { type: 'once', at: '2026-12-23T22:00' }],
    ['el viernes a las 9', { type: 'once', at: '2026-12-25T09:00' }],
    ['el miércoles a las 9', { type: 'once', at: '2026-12-30T09:00' }],
    ['el miércoles a las 18:00', { type: 'once', at: '2026-12-23T18:00' }],
    ['el 6 de enero a las 8', { type: 'once', at: '2027-01-06T08:00' }],
    ['el 14/2 a las 21:00', { type: 'once', at: '2027-02-14T21:00' }],
    ['dentro de 20 minutos', { type: 'once', at: '2026-12-23T15:37' }],
    ['en una hora', { type: 'once', at: '2026-12-23T16:17' }],
  ] as [string, object | null][])('«%s»', (t, want) => {
    if (want) expect(p(t).trigger).toEqual(want);
    else expect(() => { const r = p(t); if (r.rest) throw new Error('resto sin entender'); }).toThrow();
  });

  it('separa el cuándo del qué: los recordatorios son un aviso fijo; lo demás, instrucciones sin herramientas', () => {
    const r = p('Cada lunes a las 9 recuérdame revisar las facturas');
    expect(r).toMatchObject({ description: 'L a las 09:00', rest: 'Recuérdame revisar las facturas',
      draft: { name: 'Revisar las facturas', action: { mode: 'steps', steps: [{ tool: 'notify.send', args: { body: 'Revisar las facturas' } }] } } });
    expect(local(r.nextRunAt)).toBe('2026-12-28 09:00');
    expect(p('Hazme un resumen del correo de lunes a viernes a las 8:30').draft).toMatchObject({ trigger: { days: [1, 2, 3, 4, 5] }, action: { mode: 'ai', instructions: 'Hazme un resumen del correo', tools: [] } });
    expect(p('recuérdame mañana a las 10 llamar al banco').draft!.name).toBe('Llamar al banco');
    expect(p('cada día a las 8').draft).toBeNull();
    // Una hora dentro del encargo no se pierde ni se confunde.
    expect(() => p('cada lunes a las 9 y los jueves a las 10 avísame')).toThrow(/más de una hora/);
  });

  it('si falta algo o no tiene sentido lo dice, sin adivinar', () => {
    expect(() => p('recuérdame llamar al banco')).toThrow(/No veo cuándo/);
    expect(() => p('cada lunes revisa el correo')).toThrow(/A qué hora/);
    expect(() => p('a las 9 revisa el correo')).toThrow(/Qué día/);
    expect(() => p('cada mes a las 9')).toThrow(/Qué día del mes/);
    expect(() => p('hoy a las 9')).toThrow(/ya ha pasado/);
    expect(() => p('cada minuto')).toThrow(/5 minutos/);
    expect(() => p('mañana a las 27')).toThrow(/no existe/);
    expect(() => p('el 31 de febrero a las 9')).toThrow(/no existe/);
  });
});

describe('Nada programado se ejecuta dos veces', () => {
  const running: Jarvis[] = [];
  afterEach(async () => { for (const j of running.splice(0)) await j.stop().catch(() => undefined); });
  const make = async (dir: string) => {
    const j = createJarvis(loadConfig({}, { dataDir: dir, logLevel: 'silent' }), { dbFile: path.join(dir, 'jarvis.db'), embedder: null, connectors: [], providerFactory: () => new ScriptedProvider([]) });
    await j.start();
    running.push(j);
    return j;
  };
  const input = (at: object) => ({ name: 'Aviso', trigger: at, action: { mode: 'steps', steps: [{ tool: 'notify.send', args: { title: 'Hola' } }] } });
  const runs = (j: Jarvis, id: string) => j.automations.runs(id).filter((r) => r.status === 'ok').length;

  it('el turno: uno a la vez, caduca, se releva si su proceso ha muerto y se suelta al cerrar', () => {
    const db = openDatabase(':memory:');
    const a = new Lease(db, 'x', 1000, () => true);
    const b = new Lease(db, 'x', 1000, () => true);
    expect([a.acquire(0), b.acquire(500), a.acquire(900), b.acquire(1500), b.acquire(2000)]).toEqual([true, false, true, false, true]);
    expect(a.acquire(2100)).toBe(false);
    b.release();
    expect(a.acquire(2200)).toBe(true);
    expect(new Lease(db, 'x', 1000, () => false).acquire(2300)).toBe(true);
    db.close();
  });

  it('dos comprobaciones a la vez del mismo aviso lo hacen una sola vez', async () => {
    const j = await make(tmpDir());
    const a = j.automations.setEnabled(USER, j.automations.create(USER, input({ type: 'daily', time: '08:00', days: [1, 2, 3, 4, 5, 6, 7] })).id, true);
    const due = new Date(new Date(a.nextRunAt!).getTime() + 1000);
    await Promise.all([j.automations.tick(due), j.automations.tick(due), j.automations.tick(due)]);
    await new Promise((r) => setTimeout(r, 50));
    expect(runs(j, a.id)).toBe(1);
  });

  it('con otro JARVIS vivo sobre los mismos datos, solo trabaja el primero y no da por rotas sus tareas', async () => {
    const dir = tmpDir();
    const j = await make(dir);
    const a = j.automations.setEnabled(USER, j.automations.create(USER, input({ type: 'interval', minutes: 60 })).id, true);
    // Otro proceso (vivo: el padre de este) tiene el turno.
    j.db.prepare('UPDATE leases SET holder = ?, pid = ?').run('otro', process.ppid);
    const due = new Date(new Date(a.nextRunAt!).getTime() + 1000);
    j.db.prepare("INSERT INTO automation_runs (id, automation_id, attempt, trigger_label, status, started_at) VALUES ('viva', ?, 1, 't', 'running', ?)").run(a.id, new Date().toISOString());
    await j.automations.tick(due);
    expect(runs(j, a.id)).toBe(0);
    const second = await make(dir);
    expect(second.automations.runs(a.id).find((r) => r.id === 'viva')!.status).toBe('running');
    // Cuando caduca, el que queda sigue.
    j.db.prepare('UPDATE leases SET expires_at = 0').run();
    j.db.prepare("UPDATE automation_runs SET status = 'ok' WHERE id = 'viva'").run();
    await j.automations.tick(due);
    await new Promise((r) => setTimeout(r, 50));
    expect(runs(j, a.id)).toBe(2);
  });

  it('pausa general: nada se dispara; al reanudar no se recupera en bloque y un aviso perdido se dice', async () => {
    const j = await make(tmpDir());
    const notes: string[] = [];
    j.bus.on('notification', (n) => notes.push(n.title));
    const daily = j.automations.setEnabled(USER, j.automations.create(USER, input({ type: 'daily', time: '08:00', days: [1, 2, 3, 4, 5, 6, 7] })).id, true);
    const once = j.automations.setEnabled(USER, j.automations.create(USER, { ...input({ type: 'once', at: '2099-01-01T10:00' }), name: 'Dentista' }).id, true);
    j.proactive.set(USER, true);
    expect(() => j.proactive.set({ kind: 'agent', id: 'jarvis' }, false)).toThrow(/Solo el usuario/);
    await j.automations.tick(new Date(new Date(daily.nextRunAt!).getTime() + 1000));
    expect(j.automations.runs(daily.id)).toEqual([]);
    // Lo pedido a mano sí funciona.
    expect((await j.automations.runNow(USER, daily.id)).status).toBe('ok');
    j.db.prepare("UPDATE automations SET next_run_at = '2020-01-01T00:00:00.000Z'").run();
    j.proactive.set(USER, false);
    expect(notes).toContain('No se hizo «Dentista»' );
    expect(j.automations.get(once.id)!).toMatchObject({ enabled: false, nextRunAt: '2099-01-01T09:00:00.000Z' });
    expect(new Date(j.automations.get(daily.id)!.nextRunAt!).getTime()).toBeGreaterThan(Date.now());
  });

  it('por la API: entiende la frase sin crear nada; activar una fecha pasada se rechaza', async () => {
    const j = await make(tmpDir());
    const app = await buildServer(j, 'z'.repeat(43));
    const h = { authorization: `Bearer ${'z'.repeat(43)}` };
    const ok = await app.inject({ method: 'POST', url: '/api/automations/parse', headers: h, payload: { text: 'el día 25 de cada mes a las 10 recuérdame pagar el alquiler' } });
    expect(ok.json()).toMatchObject({ description: 'El día 25 de cada mes a las 10:00', draft: { name: 'Pagar el alquiler' } });
    const bad = await app.inject({ method: 'POST', url: '/api/automations/parse', headers: h, payload: { text: 'cuando puedas' } });
    expect([bad.statusCode, bad.json().error]).toEqual([400, expect.stringMatching(/No veo cuándo/)]);
    expect(j.automations.list()).toEqual([]);
    const past = j.automations.create(USER, input({ type: 'once', at: '2020-01-01T10:00' }));
    expect(() => j.automations.setEnabled(USER, past.id, true)).toThrow(/ya han pasado/);
    expect(j.automations.get(past.id)!.enabled).toBe(false);
    await app.close();
  });
});

describe('Archivo de datos', () => {
  it.skipIf(process.platform === 'win32')('la base de datos y su diario solo los lee su dueño, también si ya existían', () => {
    const file = path.join(tmpDir(), 'datos', 'jarvis.db');
    openDatabase(file).close();
    fs.chmodSync(file, 0o644);
    const db = openDatabase(file);
    db.prepare("INSERT INTO leases (name, holder, host, pid, expires_at) VALUES ('p', 'p', 'p', 1, 1)").run();
    for (const f of [file, `${file}-wal`]) expect(fs.statSync(f).mode & 0o777).toBe(0o600);
    expect(fs.statSync(path.dirname(file)).mode & 0o777).toBe(0o700);
    db.close();
  });
});
