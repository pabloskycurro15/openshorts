/** Fecha y hora en una zona horaria concreta, sin depender de la del equipo (un servidor suele estar en UTC). */
export interface Zoned { year: number; month: number; day: number; hour: number; minute: number; /** 1 = lunes … 7 = domingo */ weekday: number }

const formats = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    formats.set(tz, f);
  }
  return f;
}
const systemTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const wall = (d: Date, tz: string) => {
  const p = Object.fromEntries(fmt(tz).formatToParts(d).map((x) => [x.type, Number(x.value)])) as Record<string, number>;
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
};

export function zoned(d: Date, tz = systemTz()): Zoned {
  const w = new Date(wall(d, tz));
  return { year: w.getUTCFullYear(), month: w.getUTCMonth() + 1, day: w.getUTCDate(), hour: w.getUTCHours(), minute: w.getUTCMinutes(), weekday: w.getUTCDay() || 7 };
}

/**
 * Instante de una hora local. Los días de cambio de hora: una hora que no existe pasa a la siguiente
 * (2:30 → 3:30) y una repetida es la primera de las dos. `day` puede salirse del mes (32 = día 1 del siguiente).
 */
export function fromZoned(year: number, month: number, day: number, hour: number, minute: number, tz = systemTz()): Date {
  const want = Date.UTC(year, month - 1, day, hour, minute);
  const offset = (at: number) => { const s = Math.floor(at / 1000) * 1000; return wall(new Date(s), tz) - s; };
  const a = offset(want - 86_400_000);
  const b = offset(want + 86_400_000);
  for (const c of [want - Math.max(a, b), want - Math.min(a, b)]) if (wall(new Date(c), tz) === want) return new Date(c);
  return new Date(want - Math.min(a, b));
}

const pad = (n: number) => String(n).padStart(2, '0');
export const zonedDate = (d: Date, tz?: string) => { const z = zoned(d, tz); return `${z.year}-${pad(z.month)}-${pad(z.day)}`; };
export const zonedTime = (d: Date, tz?: string) => { const z = zoned(d, tz); return `${pad(z.hour)}:${pad(z.minute)}`; };
export const startOfDay = (d: Date, tz?: string) => { const z = zoned(d, tz); return fromZoned(z.year, z.month, z.day, 0, 0, tz); };
export const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
