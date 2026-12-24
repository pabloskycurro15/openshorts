import type { BrainInput, BrainItem, Principal } from '@jarvis/shared';
import { classifyDivision } from '../agents/division';
import type { TaskBoard } from '../agents/board';
import type { Ledger } from '../finance/ledger';
import { fold } from '../memory/store';
import { looksLikeSecret } from '../security/secrets';
import { classify, parseBrain, type BrainIntent, type DateRange } from './language';
import type { BrainStore } from './store';

export interface BrainReply { text: string; /** Lleva datos privados: no se reenvía a ninguna IA. */ private: boolean; /** No hay nada guardado sobre eso: quizá la IA sepa responder. */ empty?: boolean }
interface Deps { brain: BrainStore; board: TaskBoard; ledger: Ledger; lockdown: () => boolean; /** Lo que el usuario escribió en conversaciones anteriores. */ said?: (topic: string, from: string | null, to: string | null) => { text: string; at: string }[]; now?: () => Date }

const CONFIRM_MS = 10 * 60_000;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const day = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
const slug = (s: string) => fold(s).replace(/[^a-z0-9ñ]+/g, '-').replace(/^-|-$/g, '');
const short = (s: string, n = 80) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const isPrivate = (l: BrainItem[]) => l.some((i) => i.privacy === 'private');
const line = (i: BrainItem) => `• ${i.subcategory === 'precio' ? i.content : `${i.title}${fold(i.content) === fold(i.title) ? '' : `: ${i.content}`}`}${i.lifecycle === 'pending' ? ' (por aclarar)' : ''}`;

/**
 * Conversación con Mi cerebro, la misma en la app, Telegram, WhatsApp o por voz. Entiende
 * frases normales con reglas locales; antes de pisar un dato que ya estaba, pregunta.
 */
export class BrainChat {
  private waiting = new Map<string, { until: number; run: () => string; private: boolean }>();
  constructor(private d: Deps) {}
  private now() { return this.d.now?.() ?? new Date(); }

  /** `key` identifica la conversación (para el «sí» o «no»); `channel`, de dónde viene. */
  async reply(message: string, channel: string, who: Principal, key = channel): Promise<BrainReply | null> {
    const wait = this.waiting.get(key);
    if (wait) this.waiting.delete(key);
    const intent = parseBrain(message, this.now());
    if (!intent) return null;
    if (intent.type === 'yes' || intent.type === 'no') {
      if (!wait || wait.until < this.now().getTime()) return null;
      return intent.type === 'yes' ? { text: wait.run(), private: wait.private } : { text: 'De acuerdo, lo dejo como estaba.', private: false };
    }
    const asks = intent.type.startsWith('ask_');
    // Lo de casa tiene su sitio (compra, despensa, familia): no se guarda aquí por error.
    if (['remember', 'idea', 'task'].includes(intent.type) && classifyDivision(message) === 'home') return null;
    if (!asks && this.d.lockdown()) return { text: 'Estoy en modo emergencia: puedo contestarte, pero no guardar ni cambiar nada.', private: false };
    if (!asks && looksLikeSecret(message)) return { text: 'Eso parece una contraseña o una clave: no la guardo en la memoria. Usa un gestor de contraseñas.', private: true };
    const r = asks ? await this.answer(intent) : this.write(intent, channel, who, key);
    if (r && asks) this.d.brain.access(who, 'consultar', 1, channel);
    return r;
  }

  // ───────────── guardar y cambiar ─────────────
  /** Una conversación nueva recibe su id después de la primera respuesta. */
  move(from: string, to: string) { const w = this.waiting.get(from); if (w) { this.waiting.delete(from); this.waiting.set(to, w); } }
  private ask(key: string, question: string, run: () => string, priv = false): BrainReply {
    this.waiting.set(key, { until: this.now().getTime() + CONFIRM_MS, run, private: priv });
    return { text: `${question}\n\nResponde «sí» o «no».`, private: priv };
  }
  private save(who: Principal, channel: string, key: string, i: BrainInput, ok: string): BrainReply {
    const source = channel === 'app' ? 'conversación' : channel;
    const run = (): BrainReply => {
      const r = this.d.brain.save(who, i, { source });
      return { text: r.result === 'duplicate' ? 'Eso ya lo tenía guardado.' : ok, private: r.item.privacy === 'private' };
    };
    const old = i.slot ? this.d.brain.bySlot(i.slot) : undefined;
    if (!old || fold(old.content) === fold(i.content)) return run();
    return this.ask(key, `Ahora tengo guardado «${old.content}» (${day(old.updatedAt)}). ¿Lo cambio por «${i.content}»? Lo anterior quedará en el histórico.`, () => run().text, old.privacy === 'private');
  }

  private write(n: BrainIntent, channel: string, who: Principal, key: string): BrainReply | null {
    const { brain, board, ledger } = this.d;
    switch (n.type) {
      case 'price':
        return this.save(who, channel, key, { module: 'business', subcategory: 'precio', title: `Precio: ${n.service}`, content: `${cap(n.service)}: ${n.amount}`, slot: `precio:${slug(n.service)}`, importance: 4 }, `Guardado: ${n.service}, ${n.amount}.`);
      case 'capital':
        return this.save(who, channel, key, { module: 'finance', subcategory: 'capital', title: 'Capital actual', content: `Capital actual: ${n.amount}`, slot: 'finanzas:capital', importance: 5 }, `Guardado: tu capital es de ${n.amount}.`);
      case 'money': {
        const e = ledger.add(who, { kind: n.kind, amount: n.amount, concept: n.concept }, channel);
        const s = ledger.summary();
        return { text: `${n.kind === 'income' ? 'Ingreso apuntado' : 'Gasto apuntado'}: ${e.amount.toLocaleString('es-ES')} € (${e.concept}).\nEste mes: ${s.income.toLocaleString('es-ES')} € de ingresos y ${s.expense.toLocaleString('es-ES')} € de gastos.`, private: true };
      }
      case 'project': return this.project(n, channel, who, key);
      case 'client': {
        if (!n.name) {
          brain.save(who, { module: 'client', subcategory: 'nuevo', title: `Cliente nuevo (${this.now().toLocaleDateString('es-ES')})`, content: 'Has conseguido un cliente nuevo, sin nombre todavía', lifecycle: 'pending', question: '¿Cómo se llama este cliente y qué le vas a hacer?', importance: 4 }, { source: channel });
          return { text: '¡Enhorabuena! Lo he apuntado, pero me falta saber quién es. Dímelo así: «He conseguido un nuevo cliente: nombre».', private: false };
        }
        const r = this.save(who, channel, key, { module: 'client', subcategory: 'activo', title: n.name, entity: n.name, content: `Cliente desde el ${day(this.now().toISOString())}`, slot: `cliente:${slug(n.name)}`, importance: 4 }, `¡Enhorabuena! ${n.name} ya está entre tus clientes. Cuando quieras, dime qué necesita o cuándo hay que volver a hablarle.`);
        // Si había un «cliente nuevo» sin nombre, ya está aclarado.
        const blank = brain.list({ module: 'client', lifecycle: 'pending' }).find((i) => i.subcategory === 'nuevo' && !i.entity);
        if (blank) brain.remove(who, blank.id);
        return r;
      }
      case 'preference': return this.save(who, channel, key, { module: 'preference', title: short(cap(n.text)), content: cap(n.text), importance: 3 }, `Apuntado: ${n.text}.`);
      case 'decision': return this.save(who, channel, key, { module: 'timeline', subcategory: 'decisión', title: short(cap(n.text)), content: cap(n.text), importance: 4 }, 'Decisión guardada con fecha de hoy.');
      case 'goal': return this.save(who, channel, key, { module: 'goal', title: short(cap(n.text)), content: cap(n.text), importance: 4 }, 'Objetivo guardado.');
      case 'idea':
        if (!n.text) return { text: '¿Cuál es la idea? Dímela así: «Guarda esta idea para mi empresa: …».', private: false };
        return this.save(who, channel, key, { module: n.business ? 'business' : 'personal', subcategory: 'idea', title: short(cap(n.text)), content: cap(n.text), importance: 3 }, n.business ? 'Idea guardada en «Mi empresa».' : 'Idea guardada.');
      case 'task': {
        const t = board.create(who.id === 'owner' ? 'usuario' : who.id, { name: cap(n.text).slice(0, 120), agentId: 'usuario', division: 'pf' });
        return { text: `Tarea apuntada: ${t.name}.`, private: false };
      }
      case 'remember': {
        const module = classify(n.text);
        const known = this.entity(n.text);
        return this.save(who, channel, key, { module: known && module === 'personal' ? 'conversation' : module, title: short(cap(n.text)), content: cap(n.text), entity: known?.entity ?? null, importance: 3 }, `Guardado${known ? ` y relacionado con ${known.entity}` : ''}: ${short(n.text, 140)}.`);
      }
      case 'forget': {
        const hits = brain.list({ q: n.text, lifecycle: 'all' });
        if (!hits.length) return { text: `No tengo nada guardado sobre «${n.text}».`, private: false };
        if (hits.length > 5) return { text: `Hay ${hits.length} recuerdos que hablan de «${n.text}». Sé más concreto o bórralos en Mi cerebro.`, private: false };
        return this.ask(key, `Voy a borrar para siempre:\n${hits.map(line).join('\n')}\n¿Lo borro?`, () => { for (const h of hits) brain.remove(who, h.id); return `Borrado (${hits.length}).`; }, isPrivate(hits));
      }
      default: return null;
    }
  }

  /** Proyecto o cliente ya conocido que aparece en el texto. */
  private entity(text: string): BrainItem | undefined {
    const t = fold(text);
    return this.d.brain.list({ lifecycle: 'all' }).filter((i) => i.lifecycle !== 'historic' && (i.module === 'project' || i.module === 'client') && i.entity && fold(i.entity).length >= 3)
      .sort((a, b) => b.entity!.length - a.entity!.length).find((i) => t.includes(fold(i.entity!)));
  }
  private findProject(name: string): BrainItem[] {
    const w = fold(name).split(/[^a-z0-9ñ]+/).filter((x) => x.length > 2 && !['the', 'del', 'los', 'las', 'web', 'app', 'proyecto'].includes(x));
    const all = this.d.brain.list({ module: 'project', lifecycle: 'all' }).filter((i) => i.lifecycle !== 'historic');
    const exact = all.filter((i) => fold(i.entity ?? i.title) === fold(name));
    return exact.length ? exact : w.length ? all.filter((i) => w.every((x) => fold(i.entity ?? i.title).includes(x))) : [];
  }
  private project(n: Extract<BrainIntent, { type: 'project' }>, channel: string, who: Principal, key: string): BrainReply | null {
    const { brain } = this.d;
    const found = this.findProject(n.name);
    if (found.length > 1) return { text: `Hay varios proyectos que encajan: ${found.map((p) => p.entity ?? p.title).join(', ')}. ¿Cuál es?`, private: false };
    const p = found[0];
    const log = (name: string) => brain.save(who, { module: 'timeline', subcategory: 'proyecto', title: `${name}: ${n.state}`, content: `${name} pasa a estar ${n.state}`, entity: name, importance: 3 }, { source: channel });
    const create = () => {
      const name = cap(n.name).slice(0, 120);
      brain.save(who, { module: 'project', title: name, entity: name, subcategory: n.state, content: cap(n.state), slot: `proyecto:${slug(name)}`, importance: 4 }, { source: channel });
      log(name);
      return `Guardado: ${name}, ${n.state}.`;
    };
    if (!p) {
      if (!n.explicit) return null; // «He terminado de comer» no es un proyecto.
      return n.state === 'en desarrollo' ? { text: create(), private: false } : this.ask(key, `No tengo ningún proyecto llamado «${n.name}». ¿Lo guardo como proyecto ${n.state}?`, create);
    }
    const name = p.entity ?? p.title;
    if (p.subcategory === n.state) return { text: `${name} ya constaba como ${n.state}.`, private: false };
    return this.ask(key, `${name} consta como «${p.subcategory || 'sin estado'}». ¿Lo cambio a «${n.state}»?`, () => {
      brain.update(who, p.id, { subcategory: n.state, content: p.content.replace(/^(?:terminado|en desarrollo|en pausa)/i, cap(n.state)) }, `Estado: ${p.subcategory || 'sin estado'} → ${n.state}`);
      log(name);
      return n.state === 'terminado' ? `¡Hecho! ${name} queda como terminado.` : `Hecho: ${name}, ${n.state}.`;
    });
  }

  // ───────────── contestar (solo con lo guardado) ─────────────
  private async answer(n: BrainIntent): Promise<BrainReply | null> {
    const { brain } = this.d;
    const out = (head: string, l: BrainItem[], none: string): BrainReply => (l.length ? { text: `${head}\n${l.slice(0, 25).map(line).join('\n')}${l.length > 25 ? `\n…y ${l.length - 25} más en Mi cerebro.` : ''}`, private: isPrivate(l) } : { text: none, private: false, empty: true });
    const live = (module: BrainItem['module']) => brain.list({ module, lifecycle: 'all' }).filter((i) => i.lifecycle !== 'historic');
    switch (n.type) {
      case 'ask_me': {
        const parts = ([['Tú', 'personal'], ['Tus preferencias', 'preference'], ['Tu empresa', 'business'], ['Tus objetivos', 'goal']] as const).map(([h, m]) => [h, live(m)] as const).filter(([, l]) => l.length);
        if (!parts.length) return { text: 'Todavía no sé nada de ti. Cuéntame lo que quieras o importa tus datos en Mi cerebro.', private: false, empty: true };
        const projects = live('project').filter((p) => p.subcategory !== 'terminado');
        return { text: `${parts.map(([h, l]) => `${h}\n${l.slice(0, 12).map(line).join('\n')}`).join('\n\n')}${projects.length ? `\n\nProyectos abiertos: ${projects.map((p) => p.entity ?? p.title).join(', ')}.` : ''}`, private: true };
      }
      case 'ask_goals': return out('Tus objetivos:', live('goal'), 'No tengo ningún objetivo guardado.');
      case 'ask_clients': return out('Tus clientes:', live('client'), 'No tengo ningún cliente guardado.');
      case 'ask_pending': { const l = brain.list({ lifecycle: 'pending' }); return l.length ? { text: `Por aclarar:\n${l.map((i) => `• ${i.title}${i.question ? ` — ${i.question}` : ''}`).join('\n')}`, private: isPrivate(l) } : { text: 'No hay nada pendiente de aclarar.', private: false }; }
      case 'ask_projects': {
        const l = live('project').filter((p) => (n.filter === 'all' ? true : n.filter === 'done' ? p.subcategory === 'terminado' : p.subcategory !== 'terminado'));
        const name = { all: 'Tus proyectos:', open: 'Proyectos sin terminar:', done: 'Proyectos terminados:' }[n.filter];
        return l.length ? { text: `${name}\n${l.map((p) => `• ${p.entity ?? p.title} — ${p.subcategory || 'sin estado'}${p.lifecycle === 'pending' ? ' (por aclarar)' : ''}`).join('\n')}`, private: false } : { text: n.filter === 'open' ? 'No tienes proyectos sin terminar.' : 'No tengo ningún proyecto guardado así.', private: false, empty: !live('project').length };
      }
      case 'ask_decisions': {
        const l = live('timeline').filter((i) => i.subcategory === 'decisión' && within(i, n.range)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return l.length ? { text: `Decisiones${n.range ? ` (${n.range.label})` : ''}:\n${l.map((i) => `• ${day(i.createdAt)}: ${i.content}`).join('\n')}`, private: isPrivate(l) } : { text: `No tengo ninguna decisión guardada${n.range ? ` de ${n.range.label}` : ''}. Cuando tomes una, dime «He decidido…».`, private: false };
      }
      case 'ask_capital': return this.versions('finanzas:capital', 'No sé cuál es tu capital. Puedes decirme «Mi capital ahora es de … €».');
      case 'ask_prices': {
        const all = live('business').filter((i) => i.subcategory === 'precio');
        if (!n.service) return out('Tus precios (orientativos):', all, 'No tengo ningún precio guardado.');
        const w = fold(n.service);
        const hit = all.find((i) => fold(i.title).includes(w) || w.includes(fold(i.title).replace('precio: ', '')));
        return hit?.slot ? this.versions(hit.slot, '') : { text: `No tengo ningún precio guardado para «${n.service}».`, private: false };
      }
      case 'ask_about': return this.about(n.topic, n.range, n.soft);
      default: return null;
    }
  }

  /** El dato vigente y, si cambió, lo que constaba antes. */
  private versions(slot: string, none: string): BrainReply {
    const [cur, ...old] = this.d.brain.versions(slot);
    if (!cur) return { text: none, private: false };
    return { text: `${cur.content} (desde el ${day(cur.createdAt)}).${old.length ? `\nAntes: ${old.slice(0, 3).map((o) => `${o.content} (${day(o.createdAt)})`).join('; ')}.` : ''}`, private: cur.privacy === 'private' };
  }

  private async about(topic: string, range: DateRange | null, soft: boolean): Promise<BrainReply | null> {
    const { brain } = this.d;
    const direct = brain.list({ q: topic, lifecycle: 'all' });
    const project = this.findProject(topic)[0];
    const related = project ? brain.detail(project.id)?.related.map((r) => r.item) ?? [] : [];
    const near = direct.length || project ? [] : await brain.search(topic, { includePrivate: true, limit: 5 });
    const said = soft ? [] : this.d.said?.(topic, range?.from.toISOString() ?? null, range?.to.toISOString() ?? null) ?? [];
    const talk = said.length ? [`En nuestras conversaciones dijiste:`, ...said.slice(0, 5).map((s) => `• «${short(s.text, 200)}» (${day(s.at)})`)] : [];
    const all = [...new Map([...(project ? [project] : []), ...direct, ...related, ...(soft ? [] : near)].map((i) => [i.id, i])).values()];
    if (talk.length && !all.some((i) => within(i, range))) return { text: talk.join('\n'), private: true };
    if (!all.length) return soft ? null : { text: `No tengo nada guardado sobre «${topic}».`, private: false };
    const hits = range ? all.filter((i) => within(i, range)) : all;
    if (range && !hits.length) return { text: `No me consta nada sobre «${topic}» de ${range.label}. Lo más cercano que tengo:\n${all.slice(0, 5).map((i) => `${line(i)} (${day(i.createdAt)})`).join('\n')}`, private: isPrivate(all) };
    const cur = hits.filter((i) => i.lifecycle !== 'historic').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const old = hits.filter((i) => i.lifecycle === 'historic');
    const changes = brain.conflicts().filter((c) => c.items.some((i) => cur.some((h) => h.id === i.id)));
    return {
      text: [`Sobre ${project?.entity ?? topic}${range ? ` (${range.label})` : ''}:`, ...cur.slice(0, 12).map((i) => `${line(i)} (${day(i.createdAt)})`), ...(old.length ? ['Antes constaba:', ...old.slice(0, 5).map((i) => `${line(i)} (${day(i.createdAt)})`)] : []),
        ...changes.map((c) => `Ojo: hay datos que no coinciden. El más reciente es «${[...c.items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]!.content}».`), ...talk].join('\n'),
      private: talk.length > 0 || isPrivate(hits),
    };
  }
}
const within = (i: BrainItem, r: DateRange | null) => !r || [i.createdAt, i.updatedAt].some((d) => d >= r.from.toISOString() && d <= r.to.toISOString());
