import type { BrainModule } from '@jarvis/shared';
import { fold } from '../memory/store';

/** Lo que el usuario quiere hacer con su cerebro, entendido con reglas locales: sin IA, sin coste y sin que salga nada. */
export type BrainIntent =
  | { type: 'yes' } | { type: 'no' }
  | { type: 'price'; service: string; amount: string }
  | { type: 'capital'; amount: string }
  | { type: 'money'; kind: 'income' | 'expense'; amount: number; concept: string }
  | { type: 'project'; name: string; state: 'terminado' | 'en desarrollo' | 'en pausa'; explicit: boolean }
  | { type: 'client'; name: string | null }
  | { type: 'preference' | 'decision' | 'goal'; text: string }
  | { type: 'idea'; text: string | null; business: boolean }
  | { type: 'task'; text: string }
  | { type: 'remember'; text: string }
  | { type: 'forget'; text: string }
  | { type: 'ask_me' } | { type: 'ask_goals' } | { type: 'ask_clients' } | { type: 'ask_prices'; service: string | null } | { type: 'ask_capital' } | { type: 'ask_pending' }
  | { type: 'ask_projects'; filter: 'all' | 'open' | 'done' }
  | { type: 'ask_decisions'; range: DateRange | null }
  | { type: 'ask_about'; topic: string; range: DateRange | null; soft: boolean };
export interface DateRange { from: Date; to: Date; label: string }

const NUM: Record<string, number> = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
const DAY = 86_400_000;

/** «hace dos semanas», «ayer», «este mes»… como intervalo (con margen: nadie recuerda el día exacto). */
export function parseRange(text: string, now = new Date()): DateRange | null {
  const t = fold(text);
  const back = (days: number, margin: number, label: string): DateRange => ({ from: new Date(now.getTime() - (days + margin) * DAY), to: new Date(now.getTime() - Math.max(0, days - margin) * DAY), label });
  const m = /hace (\d+|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez) (dia|semana|mes|ano)(?:s|es)?/.exec(t);
  if (m) {
    const n = NUM[m[1]!] ?? Number(m[1]);
    const [unit, margin] = { dia: [1, 1], semana: [7, 4], mes: [30, 15], ano: [365, 90] }[m[2]!] as [number, number];
    return back(n * unit, margin, m[0].replace('ano', 'año').replace('dia', 'día'));
  }
  const startOf = (y: number, mo: number, d: number) => new Date(y, mo, d);
  if (/\bhoy\b/.test(t)) return { from: startOf(now.getFullYear(), now.getMonth(), now.getDate()), to: now, label: 'hoy' };
  if (/\bayer\b/.test(t)) return { from: startOf(now.getFullYear(), now.getMonth(), now.getDate() - 1), to: startOf(now.getFullYear(), now.getMonth(), now.getDate()), label: 'ayer' };
  if (/\besta semana\b/.test(t)) return { from: startOf(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)), to: now, label: 'esta semana' };
  if (/\bsemana pasada\b/.test(t)) return back(10, 4, 'la semana pasada');
  if (/\beste mes\b/.test(t)) return { from: startOf(now.getFullYear(), now.getMonth(), 1), to: now, label: 'este mes' };
  if (/\bmes pasado\b/.test(t)) return { from: startOf(now.getFullYear(), now.getMonth() - 1, 1), to: startOf(now.getFullYear(), now.getMonth(), 1), label: 'el mes pasado' };
  if (/\beste ano\b/.test(t)) return { from: startOf(now.getFullYear(), 0, 1), to: now, label: 'este año' };
  return null;
}
const RANGE_WORDS = /\s*(?:hace\s+\S+\s+(?:d[ií]as?|semanas?|mes(?:es)?|años?)|hoy|ayer|esta semana|(?:la )?semana pasada|este mes|(?:el )?mes pasado|este año)\s*$/i;

const MONEY = '((?:entre\\s+)?\\d[\\d.,]*(?:\\s*(?:€|euros?))?(?:\\s*(?:-|–|a|y)\\s*\\d[\\d.,]*)?)\\s*(?:€|euros?)';
/** «1.500,50» o «1500.5» → 1500.5 */
export function amountOf(s: string): number {
  const v = s.replace(/[^\d.,]/g, '');
  const n = /,\d{1,2}$/.test(v) ? v.replace(/\./g, '').replace(',', '.') : /\.\d{3}(\.|,|$)/.test(v) ? v.replace(/[.,]/g, '') : v.replace(/,/g, '');
  return Number(n);
}
const euros = (s: string) => `${s.replace(/\s*(?:€|euros?)\s*/gi, ' ').replace(/^entre\s+/i, '').replace(/\s*(?:-|–|\ba\b|\by\b)\s*/i, '-').trim()} €`;
const clean = (s: string) => s.trim().replace(/^[«"'“]|[»"'”]$/g, '').replace(/[.!?¿¡\s]+$/, '').trim();
/** «una web», «cada página web» → «página web» */
const serviceName = (s: string) => clean(s).replace(/^(?:una?|cada|las?|los?|el|hacer)\s+/i, '').replace(/^web$/i, 'página web').replace(/^app$/i, 'aplicación').toLowerCase();

const re = (s: string) => new RegExp(s, 'i');
const R = {
  price: re(`^(?:(?:que|desde hoy|a partir de ahora|ahora|ya)\\s+)*(?:cobro|cobrar[eé]|cobramos|voy a cobrar)\\s+(?:ahora\\s+)?${MONEY}\\s+(?:por|de|para)\\s+(.+)$`),
  price2: re(`^(?:que\\s+)?(?:el precio|mi precio)\\s+(?:de|por)\\s+(.+?)\\s+(?:es|ser[aá]|pasa a ser|ahora es|sube a|baja a)\\s+(?:de\\s+)?${MONEY}`),
  capital: re(`^(?:que\\s+)?(?:ahora\\s+)?mi capital\\s+(?:ahora\\s+|actual\\s+)?(?:es|est[aá] en|son|ha subido a|ha bajado a)\\s+(?:ahora\\s+)?(?:de\\s+)?${MONEY}`),
  income: re(`^(?:que\\s+)?(?:he cobrado|hemos cobrado|he ingresado|me han pagado)\\s+${MONEY}\\s*(?:de|del|por|para)?\\s*(.*)$`),
  expense: re(`^(?:que\\s+)?(?:he gastado|hemos gastado|he pagado)\\s+${MONEY}\\s*(?:en|por|de|para)?\\s*(.*)$`),
  done: /^(?:que\s+)?(?:ya\s+)?(?:he|hemos)\s+(?:terminado|acabado|finalizado|completado|entregado)\s+(?:ya\s+)?((?:el|mi|la|un)\s+(?:proyecto|web|app|aplicaci[oó]n|trabajo)\s+(?:de\s+la\s+|de\s+el\s+|del\s+|de\s+)?)?(.+)$/i,
  paused: /^(?:que\s+)?(?:he|hemos)\s+(?:parado|pausado|aparcado)\s+(?:el|mi)\s+proyecto\s+(?:de\s+la\s+|del\s+|de\s+)?(.+)$/i,
  started: /^(?:que\s+)?(?:(?:he|hemos)\s+(?:empezado|comenzado)\s+(?:un|el|mi)\s+(?:nuevo\s+)?proyecto|(?:tengo\s+un\s+)?nuevo proyecto)\s*[:,]?\s*(?:de\s+la\s+|del\s+|de\s+|llamado\s+)?(.+)$/i,
  client: /^(?:que\s+)?(?:(?:he|hemos)\s+(?:conseguido|captado|cerrado)|tengo|tenemos)\s+(?:un[ao]?\s+)?(?:nuev[oa]\s+client[ea]|client[ea]\s+nuev[oa])\s*[:,.]?\s*(?:(?:que\s+)?(?:se\s+llama|llamad[oa]|es)\s+)?(.*)$/i,
  preference: /^(?:que\s+)?(prefiero\s+.+)$/i,
  decision: /^(?:que\s+)?(?:he|hemos)\s+decidido\s+(?:que\s+)?(.+)$/i,
  goal: /^(?:que\s+)?(?:mi|nuestro)\s+(?:nuevo\s+)?(?:objetivo|meta)\s+(?:es|ser[aá])\s+(.+)$/i,
  idea: /^(?:guarda|apunta|anota|recuerda)\s+(?:esta|una|la|mi)?\s*idea(\s+para\s+(?:mi|la)\s+(?:empresa|agencia|negocio))?\s*[:.,]?\s*(.*)$/i,
  task: /^(?:apunta|anota|añade|crea|guarda)\s+(?:una\s+|como\s+|la\s+)?tarea\s*[:,]?\s*(?:de\s+)?(.+)$/i,
  // Con «que», «esto» o dos puntos: «guarda el archivo» o «recuerda comprar pan» no son recuerdos.
  remember: /^(?:recuerda|memoriza|guarda|apunta|anota|ten en cuenta|que sepas)(?:\s+en\s+(?:tu\s+|mi\s+)?(?:memoria|cerebro))?(?:\s+(?:que|esto)\b\s*[:,]?|\s*:)\s*(.+)$/i,
  forget: /^(?:olvida|borra de (?:tu|mi) (?:memoria|cerebro))(?:\s+(?:que|lo de))?\s*[:,]?\s+(.+)$/i,
};

/** null = no va con el cerebro (sigue su camino normal hacia la IA). */
export function parseBrain(input: string, now = new Date()): BrainIntent | null {
  const t = input.trim().replace(/\s+/g, ' ').replace(/^(?:oye|hola|hey|ey)?[,\s]*jarvis\s*[,:]?\s+/i, '').replace(/^por favor[,\s]+/i, '');
  if (!t || t.length > 1500) return null;
  const f = fold(t).replace(/[.!¡¿?]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(si|si claro|claro|vale|ok|okay|de acuerdo|confirmo|correcto|hazlo|adelante|exacto)$/.test(f)) return { type: 'yes' };
  if (/^(no|no gracias|mejor no|dejalo|cancela|cancelar)$/.test(f)) return { type: 'no' };
  return question(t, f, now) ?? statement(t, true);
}

function question(t: string, f: string, now: Date): BrainIntent | null {
  const range = parseRange(t, now);
  if (/^(?:dime )?(?:que|todo lo que) sabes (?:de|sobre|acerca de) mi$/.test(f) || /^(?:quien soy|hazme un resumen de mi)$/.test(f)) return { type: 'ask_me' };
  if (/^(?:dime |ensename |cuales son |que )?(?:todos )?(?:mis )?proyectos?\b/.test(f) && /pendiente|desarrollo|abiert|en marcha|por terminar|activos/.test(f)) return { type: 'ask_projects', filter: 'open' };
  if (/^(?:dime |ensename |cuales son |que )(?:todos )?(?:mis )?proyectos\b/.test(f) || /^mis proyectos$/.test(f)) return { type: 'ask_projects', filter: /terminad|acabad/.test(f) ? 'done' : 'all' };
  if (/^(?:dime |cuales son )?(?:que |las |mis )?(?:ultimas )?decisiones\b/.test(f)) return { type: 'ask_decisions', range };
  if (/^(?:dime |cuales son |que )?(?:todos )?(?:mis )?(?:objetivos|metas)(?: tengo| actuales)?$/.test(f)) return { type: 'ask_goals' };
  if (/^(?:dime |cuales son |quienes son |que )?(?:todos )?(?:mis )?clientes(?: tengo)?$/.test(f)) return { type: 'ask_clients' };
  if (/^(?:dime |cual es |cuanto es )?mi capital(?: actual| ahora)?$/.test(f) || /^cuanto capital tengo$/.test(f)) return { type: 'ask_capital' };
  if (/^(?:dime |cuales son )?(?:mis |que )?precios(?: tengo)?$/.test(f)) return { type: 'ask_prices', service: null };
  const price = /^cu[aá]nto\s+(?:cobro|estoy cobrando|cobramos)\s*(?:ahora\s*)?(?:por|de)?\s*(.*)$/i.exec(t.replace(/^¿/, ''));
  if (price) return { type: 'ask_prices', service: price[1] ? serviceName(price[1]) : null };
  if (/^(?:que )?(?:informacion|datos?|cosas)?\s*(?:pendientes?|por aclarar|(?:que )?(?:te )?falta(?:n)? (?:por )?aclarar)$/.test(f) && /aclarar|informacion|dato/.test(f)) return { type: 'ask_pending' };
  const q = t.replace(/^¿/, '').replace(/\?+$/, '').trim();
  const told = /^qu[eé]\s+te\s+(?:dije|cont[eé]|he\s+(?:dicho|contado)|coment[eé])\s+(?:sobre|de|del|acerca de)\s+(?:la\s+|el\s+)?(.+)$/i.exec(q);
  if (told) return { type: 'ask_about', topic: clean(told[1]!.replace(RANGE_WORDS, '')), range, soft: false };
  const about = /^qu[eé]\s+(?:sabes|tienes guardado|recuerdas)\s+(?:sobre|de|del|acerca de)\s+(?:la\s+|el\s+)?(.+)$/i.exec(q);
  if (about) return { type: 'ask_about', topic: clean(about[1]!.replace(RANGE_WORDS, '')), range, soft: true };
  return null;
}

function statement(t: string, outer: boolean): BrainIntent | null {
  let m: RegExpExecArray | null;
  if ((m = R.price.exec(t))) return { type: 'price', amount: euros(m[1]!), service: serviceName(m[2]!) };
  if ((m = R.price2.exec(t))) return { type: 'price', amount: euros(m[2]!), service: serviceName(m[1]!) };
  if ((m = R.capital.exec(t))) return { type: 'capital', amount: euros(m[1]!) };
  if ((m = R.income.exec(t))) return { type: 'money', kind: 'income', amount: amountOf(m[1]!), concept: clean(m[2]!) || 'Ingreso' };
  if ((m = R.expense.exec(t))) return { type: 'money', kind: 'expense', amount: amountOf(m[1]!), concept: clean(m[2]!) || 'Gasto' };
  if ((m = R.done.exec(t))) return { type: 'project', name: clean(m[2]!), state: 'terminado', explicit: /proyecto/i.test(m[1] ?? '') };
  if ((m = R.paused.exec(t))) return { type: 'project', name: clean(m[1]!), state: 'en pausa', explicit: true };
  if ((m = R.started.exec(t))) return { type: 'project', name: clean(m[1]!), state: 'en desarrollo', explicit: true };
  if ((m = R.client.exec(t))) return { type: 'client', name: clean(m[1] ?? '') || null };
  if ((m = R.decision.exec(t))) return { type: 'decision', text: clean(m[1]!) };
  if ((m = R.goal.exec(t))) return { type: 'goal', text: clean(m[1]!) };
  if ((m = R.preference.exec(t))) return { type: 'preference', text: clean(m[1]!) };
  if (!outer || /\?\s*$/.test(t)) return null;
  if ((m = R.idea.exec(t))) return { type: 'idea', business: !!m[1], text: clean(m[2] ?? '') || null };
  if ((m = R.task.exec(t))) return { type: 'task', text: clean(m[1]!) };
  if ((m = R.forget.exec(t))) return { type: 'forget', text: clean(m[1]!) };
  if ((m = R.remember.exec(t)) && clean(m[1]!)) return statement(m[1]!, false) ?? { type: 'remember', text: clean(m[1]!) };
  return null;
}

/** Módulo de un recuerdo libre. */
export function classify(text: string): BrainModule {
  const f = fold(text);
  if (/\bclient[ea]s?\b/.test(f)) return 'client';
  if (/\bproyectos?\b/.test(f)) return 'project';
  if (/€|\beuros?\b|\bcapital\b|factur|\bingres|\bgast/.test(f)) return 'finance';
  if (/\bmi (?:novi[oa]|mujer|marido|pareja|hij[oa]|herman[oa]|madre|padre|soci[oa]|amig[oa]|prim[oa]|ti[oa]|jefe|jefa|profesor[a]?)\b/.test(f)) return 'relationship';
  if (/\b(?:empresa|agencia|negocio|servicios?|marca|oficina|pf digital)\b/.test(f)) return 'business';
  if (/\b(?:prefiero|me gusta|me gustan|favorit[oa]s?|no me gusta|odio)\b/.test(f)) return 'preference';
  if (/\b(?:objetivo|meta|quiero conseguir|quiero llegar)\b/.test(f)) return 'goal';
  return 'personal';
}
