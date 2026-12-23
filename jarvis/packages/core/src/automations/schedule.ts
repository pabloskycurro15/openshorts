import { AutomationInput, type AutomationTrigger, type ParsedSchedule } from '@jarvis/shared';
import { daysInMonth, zoned, zonedDate, zonedTime } from '../kernel/time';
import { computeNextRun, describeTrigger } from './manager';

/** La frase no se entiende: el mensaje dice qué falta. */
export class ScheduleError extends Error {}

const DAY: Record<string, number> = { lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6, sabados: 6, domingo: 7, domingos: 7 };
const DAYS = Object.keys(DAY).sort((a, b) => b.length - a.length).join('|');
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const NUM: Record<string, number> = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30 };
const N = `\\d{1,3}|${Object.keys(NUM).sort((a, b) => b.length - a.length).join('|')}`;
const num = (s: string) => NUM[s] ?? Number(s);
const pad = (n: number) => String(n).padStart(2, '0');
const ALL = [1, 2, 3, 4, 5, 6, 7];
const range = (a: number, b: number) => { const out = [a]; while (out.at(-1) !== b) out.push((out.at(-1)! % 7) + 1); return out.sort(); };

/**
 * Entiende horarios en español corriente, sin IA ni coste: «cada lunes y jueves a las 9», «el día 25 de cada mes
 * a las 10», «mañana a las 5 de la tarde», «cada 2 horas», «dentro de 20 minutos»… Ante la duda, pregunta: nunca adivina la hora.
 */
export function parseSchedule(input: string, now: Date, tz: string): ParsedSchedule {
  const text = input.normalize('NFC').trim();
  // Mismo largo que el original, para poder quitar del texto lo que ya se ha entendido.
  const plain = [...text].map((c) => { const p = c.normalize('NFD')[0]!.toLowerCase(); return p.length === c.length ? p : ' '.repeat(c.length); }).join('');
  const gone = new Uint8Array(text.length);
  const left = () => [...plain].map((c, i) => (gone[i] ? '\u0001' : c)).join('');
  const take = (re: string): RegExpExecArray | null => {
    const m = new RegExp(`(?<![a-z0-9ñ])(?:${re})(?![a-z0-9ñ])`).exec(left());
    if (m) gone.fill(1, m.index, m.index + m[0].length);
    return m;
  };
  const z = zoned(now, tz);
  let m: RegExpExecArray | null;
  let trigger: AutomationTrigger;

  const finish = (t: AutomationTrigger): ParsedSchedule => {
    let rest = '';
    for (let i = 0; i < text.length; i++) rest += gone[i] ? (i && gone[i - 1] ? '' : ' ') : text[i]!;
    rest = rest.replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/^[\s,.;:]+|[\s,;:]+$/g, '').replace(/^(y|que|quiero que|para)\s+/i, '').trim();
    rest = rest && rest[0]!.toUpperCase() + rest.slice(1);
    const next = computeNextRun(t, now, null, tz);
    if (t.type === 'once' && !next) throw new ScheduleError(`Esa hora ya ha pasado (${describeTrigger(t)}). Dime otra.`);
    return { trigger: t, description: describeTrigger(t), rest, nextRunAt: next?.toISOString() ?? null, draft: draftFor(rest, t) };
  };
  const once = (d: Date) => finish({ type: 'once', at: `${zonedDate(d, tz)}T${zonedTime(d, tz)}` });

  // ── Sin hora: relativos e intervalos ──
  if (take('(?:dentro de|en) media hora')) return once(new Date(now.getTime() + 30 * 60_000 + 59_999));
  if ((m = take(`(?:dentro de|en) (${N}) (minutos?|min|horas?|h)`))) {
    return once(new Date(now.getTime() + num(m[1]!) * (m[2]!.startsWith('h') ? 3600_000 : 60_000) + 59_999));
  }
  if (take('cada media hora')) return finish({ type: 'interval', minutes: 30 });
  if ((m = take(`cada (?:(${N}) )?(minutos?|min|horas?|h)`))) {
    const minutes = (m[1] ? num(m[1]) : 1) * (m[2]!.startsWith('h') ? 60 : 1);
    if (minutes < 5) throw new ScheduleError('Lo más seguido que puedo repetir algo es cada 5 minutos.');
    if (minutes > 10080) throw new ScheduleError('Para intervalos de más de una semana usa días de la semana o un día del mes.');
    return finish({ type: 'interval', minutes });
  }

  // ── Hora ──
  let time: string | null = null;
  let part: string | null = null;
  const HOUR = `\\d{1,2}|${Object.keys(NUM).slice(0, 14).filter((k) => k !== 'un').join('|')}`;
  if (take('al? mediodia')) time = '12:00';
  else if (take('a (?:la )?medianoche')) time = '00:00';
  else if ((m = take(`(?:a|sobre|hacia) las? (${HOUR})(?:(?:[:.]|h)(\\d{2}))?(?: (y|menos) (media|cuarto|diez|veinte|veinticinco|cinco|\\d{1,2}))?(?: ?(?:horas|h))?(?: (?:de|por) la (manana|tarde|noche|madrugada))?`))
    || (m = take('(\\d{1,2})[:.](\\d{2})(?: ?(?:horas|h))?()()(?: (?:de|por) la (manana|tarde|noche|madrugada))?'))) {
    let h = num(m[1]!);
    let min = m[2] ? Number(m[2]) : 0;
    if (m[3]) {
      const d = m[4] === 'media' ? 30 : m[4] === 'cuarto' ? 15 : m[4] === 'veinticinco' ? 25 : num(m[4]!);
      if (m[3] === 'y') min = d; else { min = 60 - d; h = (h + 23) % 24; }
    }
    part = m[5] ?? null;
    if (h > 23 || min > 59) throw new ScheduleError('Esa hora no existe. Escríbela como «a las 17:30».');
    time = `${pad(h)}:${pad(min)}`;
  }

  // ── Días ──
  let kind: { days: number[] } | { monthly: number } | { date: [number, number, number] } | null = null;
  const daily = (p?: string) => { part ??= p ?? null; kind = { days: ALL }; };
  if (take('(?:el )?ultimo dia (?:de cada|del) mes')) kind = { monthly: 31 };
  else if ((m = take('(?:(?:el|los|cada) )?dias? (\\d{1,2}) (?:de cada mes|de todos los meses|cada mes|del mes)')) || (m = take('(?:el|cada) (\\d{1,2}) de (?:cada mes|todos los meses)'))
    || (m = take('(?:cada mes|todos los meses|mensualmente)(?:,? (?:el )?dia (\\d{1,2}))')) || (m = take('(?:cada dia|los dias) (\\d{1,2})'))) {
    const d = Number(m[1]);
    if (d < 1 || d > 31) throw new ScheduleError('El día del mes va del 1 al 31.');
    kind = { monthly: d };
  } else if (take('cada mes|todos los meses|mensualmente')) throw new ScheduleError('¿Qué día del mes? Por ejemplo: «el día 25 de cada mes a las 10».');
  else if ((m = take(`(?:(?:todos los dias|cada semana) )?(?:de|desde el|del?) (${DAYS}) (?:a|al|hasta el) (${DAYS})`))) kind = { days: range(DAY[m[1]!]!, DAY[m[2]!]!) };
  else if (take('entre semana|(?:los |cada |todos los )?dias? laborables?')) kind = { days: [1, 2, 3, 4, 5] };
  else if (take('(?:los |cada |todos los )?fin(?:es)? de semana')) kind = { days: [6, 7] };
  else if ((m = take(`(?:cada|todos los|los)(?: (?:${DAYS})(?:,| y| e|(?! (?:${DAYS}))))+`))) kind = { days: [...new Set(m[0].match(new RegExp(DAYS, 'g'))!.map((d) => DAY[d]!))].sort() };
  else if (take('cada dia|todos los dias|a diario|diariamente')) daily();
  else if ((m = take('(?:cada|todas las) (manana|tarde|noche)s?'))) daily(m[1]);
  else {
    const plus = (n: number): [number, number, number] => { const d = new Date(Date.UTC(z.year, z.month - 1, z.day + n)); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; };
    const at = (d: [number, number, number]) => { kind = { date: d }; };
    if (take('pasado manana')) at(plus(2));
    else if ((m = take('manana(?: por la (manana|tarde|noche))?'))) { part ??= m[1] ?? null; at(plus(1)); }
    else if ((m = take('hoy|esta (tarde|noche|manana)'))) { part ??= m[1] ?? null; at(plus(0)); }
    else if ((m = take(`(?:el )?(\\d{1,2}) de (${MONTHS.join('|')})(?: (?:de|del) (\\d{4}))?`)) || (m = take('(?:el )?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}))?'))) {
      const month = MONTHS.includes(m[2]!) ? MONTHS.indexOf(m[2]!) + 1 : Number(m[2]);
      const d = Number(m[1]);
      let y = m[3] ? Number(m[3]) : z.year;
      if (!m[3] && (month < z.month || (month === z.month && d < z.day))) y++;
      if (month < 1 || month > 12 || d < 1 || d > daysInMonth(y, month)) throw new ScheduleError('Esa fecha no existe.');
      at([y, month, d]);
    } else if ((m = take('el dia (\\d{1,2})'))) {
      const d = Number(m[1]);
      let mo = z.month + (d < z.day ? 1 : 0);
      let y = z.year;
      if (mo > 12) { mo = 1; y++; }
      if (d < 1 || d > daysInMonth(y, mo)) throw new ScheduleError('Ese día no existe en el próximo mes. Escribe la fecha completa.');
      at([y, mo, d]);
    } else if ((m = take(`(?:el )?(?:proximo )?(${DAYS})(?: que viene| proximo)?`))) {
      let n = (DAY[m[1]!]! - z.weekday + 7) % 7;
      // «el lunes» dicho un lunes: hoy si la hora aún no ha pasado; si no, el siguiente.
      if (n === 0 && (/proximo|que viene/.test(m[0]) || (time && computeNextRun({ type: 'once', at: `${zonedDate(now, tz)}T${applyPart(time, part)}` }, now, null, tz) === null))) n = 7;
      at(plus(n));
    }
  }
  if (time) time = applyPart(time, part);
  if (!kind && !time) throw new ScheduleError('No veo cuándo. Prueba con «cada lunes a las 9», «el día 25 de cada mes a las 10», «mañana a las 17:30» o «cada 2 horas».');
  if (!kind) throw new ScheduleError(`¿Qué día a las ${time!}? Di «cada día», «los lunes», «mañana»…`);
  if (!time) throw new ScheduleError('¿A qué hora? Por ejemplo: «a las 9» o «a las 5 de la tarde».');
  if (/(?<![a-z])a las? \d/.test(left())) throw new ScheduleError('Hay más de una hora. Crea una automatización para cada una.');
  const k = kind as { days: number[] } | { monthly: number } | { date: [number, number, number] };
  if ('days' in k) trigger = { type: 'daily', time, days: k.days };
  else if ('monthly' in k) trigger = { type: 'monthly', day: k.monthly, time };
  else trigger = { type: 'once', at: `${k.date[0]}-${pad(k.date[1])}-${pad(k.date[2])}T${time}` };
  return finish(trigger);
}

/** «las 5 de la tarde» → 17:00; «las 12 de la noche» → 00:00. Sin momento del día se respeta lo escrito. */
function applyPart(time: string, part: string | null): string {
  const [h, m] = time.split(':').map(Number) as [number, number];
  if ((part === 'tarde' || part === 'noche') && h >= 1 && h < 12) return `${pad(h + 12)}:${pad(m)}`;
  if ((part === 'noche' || part === 'madrugada') && h === 12) return `00:${pad(m)}`;
  return time;
}

/** Recordar o avisar no necesita IA: es un aviso fijo. Lo demás, instrucciones para JARVIS (sin herramientas hasta que las elijas). */
function draftFor(rest: string, trigger: AutomationTrigger): ParsedSchedule['draft'] {
  if (rest.length < 5) return null;
  const remind = /^(?:recu[eé]rda(?:me|nos)?|av[ií]sa(?:me|nos)?|acu[eé]rdame)(?:\s+(?:de que|que|de|a))?\s+(.+)$/i.exec(rest);
  const name = (remind?.[1] ?? rest).slice(0, 80);
  const text = remind ? remind[1]![0]!.toUpperCase() + remind[1]!.slice(1) : rest;
  return AutomationInput.parse({
    name: name[0]!.toUpperCase() + name.slice(1), trigger,
    action: remind ? { mode: 'steps', steps: [{ tool: 'notify.send', args: { title: 'Recordatorio', body: text } }] } : { mode: 'ai', instructions: text, tools: [] },
  });
}
