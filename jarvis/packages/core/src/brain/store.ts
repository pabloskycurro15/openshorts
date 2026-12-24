import {
  BRAIN_MODULES, BrainFile, BrainInput, BrainPatch, type BrainAccessEntry, type BrainDetail, type BrainHistoryEntry, type BrainImportResult, type BrainItem, type BrainLifecycle, type BrainListQuery, type BrainMap,
  type BrainModule, type BrainOverview, type BrainPrivacy, type MemoryCategory, type MemorySpace, type Principal,
} from '@jarvis/shared';
import type { Database } from '../storage/db';
import type { EventBus } from '../kernel/events';
import { fold, type MemoryStore } from '../memory/store';

type Row = {
  id: string; category: MemoryCategory; title: string; content: string; tags: string; source: string; confidence: number; status: string; created_at: string; updated_at: string;
  module: BrainModule | null; subcategory: string; entity: string | null; project: string | null; slot: string | null; importance: number; lifecycle: BrainLifecycle; privacy: BrainPrivacy; question: string | null;
};
/** Módulo de un recuerdo guardado antes de que existiera Mi cerebro, según su categoría. */
const FROM_CATEGORY: Partial<Record<MemoryCategory, BrainModule>> = { personal: 'personal', project: 'project', relational: 'relationship', context: 'conversation', long_term: 'conversation', document: 'business' };
/** Lo que por defecto es privado: no sale hacia una IA sin que el usuario lo autorice. */
const PRIVATE: BrainModule[] = ['personal', 'relationship', 'finance', 'goal', 'client'];
/** Lo de la empresa y lo personal van en espacios distintos: los agentes PF solo ven el suyo. */
const spaceOf = (m: BrainModule): MemorySpace => (['business', 'project', 'client', 'finance'].includes(m) ? 'pf' : 'general');
const categoryOf = (m: BrainModule, p: BrainPrivacy): MemoryCategory => (p === 'private' ? 'personal' : m === 'project' ? 'project' : m === 'relationship' ? 'relational' : m === 'conversation' ? 'context' : 'long_term');

const toItem = (r: Row): BrainItem => {
  const module = r.module ?? FROM_CATEGORY[r.category] ?? 'conversation';
  const suggested = r.status === 'suggested' && r.lifecycle === 'active';
  return {
    id: r.id, module, title: r.title, content: r.content, subcategory: r.subcategory, entity: r.entity ?? r.project, slot: r.slot, importance: r.importance, confidence: r.confidence,
    lifecycle: suggested ? 'pending' : r.lifecycle, privacy: r.module ? r.privacy : r.category === 'personal' ? 'private' : 'normal', question: r.question ?? (suggested ? 'Lo dedujo JARVIS: ¿es correcto?' : null),
    tags: JSON.parse(r.tags) as string[], source: r.source, createdAt: r.created_at, updatedAt: r.updated_at,
  };
};
const by = (p: Principal) => (p.kind === 'user' ? (p.id === 'owner' ? 'tú' : `tú (${p.id})`) : `${p.kind}:${p.id}`);
/** Lo del hogar y lo efímero quedan fuera: tienen su propio sitio. */
const SCOPE = "space <> 'home' AND category <> 'short_term' AND category <> 'visual'";

export type SaveResult = { item: BrainItem; result: 'created' | 'duplicate' | 'replaced'; previous?: BrainItem };

/**
 * Mi cerebro (JARVIS Knowledge Core): diez módulos sobre la memoria que ya existía. Añade a cada
 * recuerdo su estado, importancia, privacidad, historial de cambios y «slot» (la identidad del dato):
 * cuando llega un valor nuevo, el anterior pasa al histórico, nunca se pierde.
 */
export class BrainStore {
  constructor(private db: Database, private memory: MemoryStore, private bus: EventBus) {}

  // ── Escritura ──
  save(who: Principal, input: BrainInput, o: { source: string; createdAt?: string } = { source: 'manual' }): SaveResult {
    const i = BrainInput.parse(input);
    const same = this.duplicate(i.module, i.title, i.content);
    if (same) return { item: same, result: 'duplicate' };
    const previous = i.slot ? this.bySlot(i.slot) : undefined;
    // Una IA no pisa lo que el usuario ha dicho: su versión queda pendiente de que él la confirme.
    const lifecycle: BrainLifecycle = who.kind === 'user' ? i.lifecycle : 'pending';
    const replaces = previous && lifecycle === 'active' ? previous : undefined;
    const privacy = i.privacy ?? (PRIVATE.includes(i.module) ? 'private' : 'normal');
    const id = this.db.transaction(() => {
      const m = this.memory.create(who, { category: categoryOf(i.module, privacy), title: i.title, content: i.content, project: i.entity ?? undefined, tags: i.tags, confidence: i.confidence, space: spaceOf(i.module) }, { source: o.source, status: who.kind === 'user' ? 'confirmed' : 'suggested' });
      this.db.prepare('UPDATE memories SET module = ?, subcategory = ?, entity = ?, slot = ?, importance = ?, lifecycle = ?, privacy = ?, question = ?, created_at = ? WHERE id = ?')
        .run(i.module, i.subcategory, i.entity ?? null, i.slot ?? null, i.importance, lifecycle, privacy, i.question ?? (who.kind === 'user' ? null : 'Lo dedujo JARVIS: ¿es correcto?'), o.createdAt && !Number.isNaN(Date.parse(o.createdAt)) ? new Date(o.createdAt).toISOString() : m.createdAt, m.id);
      this.note(m.id, who, 'creado', o.source, null);
      if (replaces) {
        this.note(replaces.id, who, 'sustituido', `Ahora: ${i.content.slice(0, 200)}`, replaces);
        this.db.prepare("UPDATE memories SET lifecycle = 'historic', updated_at = ? WHERE id = ?").run(new Date().toISOString(), replaces.id);
        this.memory.link(who, m.id, replaces.id, 'sustituye a');
      }
      this.relate(who, m.id, i);
      return m.id;
    })();
    this.changed('creado', id);
    return { item: this.item(id)!, result: replaces ? 'replaced' : 'created', ...(replaces ? { previous: replaces } : {}) };
  }

  /** Enlaza con los proyectos y clientes que menciona. */
  private relate(who: Principal, id: string, i: { title: string; content: string; entity?: string | null }) {
    const text = ` ${fold(`${i.title} ${i.content} ${i.entity ?? ''}`)} `;
    for (const e of this.list({ limit: 500 }).filter((x) => x.id !== id && (x.module === 'project' || x.module === 'client') && x.entity)) {
      const name = fold(e.entity!);
      if (name.length >= 3 && new RegExp(`[^a-z0-9ñ]${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^a-z0-9ñ]`).test(text)) this.memory.link(who, id, e.id, 'trata de');
    }
  }

  update(who: Principal, id: string, patch: BrainPatch, note = ''): BrainItem {
    if (who.kind !== 'user') throw new Error('Solo el usuario modifica lo que ya está guardado');
    const p = BrainPatch.parse(patch);
    const cur = this.item(id);
    if (!cur) throw new Error('Recuerdo inexistente');
    const n = { ...cur, ...p };
    this.db.transaction(() => {
      this.note(id, who, 'modificado', note || Object.keys(p).join(', '), cur);
      this.memory.update(who, id, { title: n.title, content: n.content, tags: n.tags, confidence: n.confidence, category: categoryOf(n.module, n.privacy), space: spaceOf(n.module), project: n.entity ?? undefined });
      this.db.prepare("UPDATE memories SET module = ?, subcategory = ?, entity = ?, importance = ?, lifecycle = ?, privacy = ?, question = ?, status = CASE WHEN ? = 'pending' THEN status ELSE 'confirmed' END WHERE id = ?")
        .run(n.module, n.subcategory, n.entity, n.importance, n.lifecycle, n.privacy, n.lifecycle === 'pending' ? n.question : null, n.lifecycle, id);
      // Confirmar un dato que ocupa el sitio de otro pasa el anterior al histórico.
      if (n.slot && n.lifecycle === 'active') {
        for (const o of this.rows('slot = ? AND id <> ? AND lifecycle = ?', n.slot, id, 'active')) {
          this.note(o.id, who, 'sustituido', `Ahora: ${n.content.slice(0, 200)}`, o);
          this.db.prepare("UPDATE memories SET lifecycle = 'historic' WHERE id = ?").run(o.id);
        }
      }
    })();
    this.changed('modificado', id);
    return this.item(id)!;
  }

  remove(who: Principal, id: string): boolean {
    if (who.kind !== 'user') throw new Error('Solo el usuario borra recuerdos');
    if (!this.item(id)) return false;
    const ok = this.memory.delete(who, id);
    if (ok) { this.access(who, 'borrar', 1); this.changed('borrado', null); }
    return ok;
  }
  /** Borra todo Mi cerebro (la interfaz pide escribir «BORRAR»). */
  removeAll(who: Principal): number {
    if (who.kind !== 'user') throw new Error('Solo el usuario borra recuerdos');
    const all = this.rows('1 = 1');
    for (const i of all) this.memory.delete(who, i.id);
    this.access(who, 'borrar todo', all.length);
    this.changed('borrado', null);
    return all.length;
  }

  // ── Lectura ──
  private rows(where: string, ...params: (string | number)[]): BrainItem[] {
    return (this.db.prepare(`SELECT * FROM memories WHERE ${SCOPE} AND ${where} ORDER BY importance DESC, updated_at DESC`).all(...params) as Row[]).map(toItem);
  }
  item(id: string): BrainItem | undefined { return this.rows('id = ?', id)[0]; }
  bySlot(slot: string): BrainItem | undefined { return this.rows("slot = ? AND lifecycle = 'active'", slot)[0]; }
  /** Todas las versiones de un dato, de la más reciente a la más antigua. */
  versions(slot: string): BrainItem[] { return this.rows('slot = ?', slot).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }

  list(o: BrainListQuery = {}): BrainItem[] {
    const q = fold(o.q ?? '').split(/\s+/).filter(Boolean);
    // Sin filtro: todo lo vigente, también lo que está por aclarar.
    const life = o.lifecycle ?? 'current';
    return this.rows('1 = 1').filter((i) => {
      if (o.module && i.module !== o.module) return false;
      if (life === 'current' ? i.lifecycle === 'historic' : life !== 'all' && i.lifecycle !== life) return false;
      if (o.entity && fold(i.entity ?? '') !== fold(o.entity)) return false;
      const day = i.updatedAt.slice(0, 10);
      if ((o.from && day < o.from) || (o.to && day > o.to)) return false;
      if (!q.length) return true;
      const text = fold(`${i.title} ${i.content} ${i.entity ?? ''} ${i.subcategory} ${i.tags.join(' ')}`);
      return q.every((w) => text.includes(w));
    }).slice(0, o.limit ?? 500);
  }

  /** Coincidencias exactas primero; si faltan, lo parecido (texto, fragmentos y significado). */
  async search(q: string, o: { includePrivate: boolean; limit?: number }): Promise<BrainItem[]> {
    const limit = o.limit ?? 10;
    const exact = this.list({ q, lifecycle: 'all' }).filter((i) => i.lifecycle !== 'historic');
    const near = exact.length >= limit ? [] : await this.memory.search({ query: q, includePersonal: o.includePrivate, spaces: ['general', 'pf'], limit });
    const out = new Map(exact.map((i) => [i.id, i]));
    for (const m of near) { const i = out.has(m.id) ? undefined : this.item(m.id); if (i) out.set(i.id, i); }
    return [...out.values()].filter((i) => o.includePrivate || i.privacy === 'normal').slice(0, limit);
  }

  detail(id: string): BrainDetail | undefined {
    const item = this.item(id);
    if (!item) return undefined;
    const related = this.memory.links(id).flatMap((l) => { const other = this.item(l.fromId === id ? l.toId : l.fromId); return other ? [{ item: other, relation: l.relation }] : []; });
    return { item, history: this.history(id), related };
  }
  history(id: string): BrainHistoryEntry[] {
    return (this.db.prepare('SELECT * FROM memory_history WHERE memory_id = ? ORDER BY id DESC').all(id) as { id: number; ts: string; by: string; action: string; note: string; before: string | null }[])
      .map((r) => ({ id: r.id, ts: r.ts, by: r.by, action: r.action, note: r.note, before: r.before ? JSON.parse(r.before) as Partial<BrainItem> : null }));
  }

  duplicate(module: BrainModule, title: string, content: string): BrainItem | undefined {
    const k = fold(content).replace(/[^a-z0-9ñ]+/g, ' ').trim();
    return this.rows('1 = 1').find((i) => i.module === module && i.lifecycle !== 'historic' && fold(i.title) === fold(title) && fold(i.content).replace(/[^a-z0-9ñ]+/g, ' ').trim() === k);
  }
  /** Varios datos vigentes para lo mismo que no dicen lo mismo. */
  conflicts(): { slot: string; items: BrainItem[] }[] {
    const by = new Map<string, BrainItem[]>();
    for (const i of this.rows("slot IS NOT NULL AND lifecycle <> 'historic'")) by.set(i.slot!, [...(by.get(i.slot!) ?? []), i]);
    return [...by].filter(([, l]) => l.length > 1).map(([slot, items]) => ({ slot, items }));
  }
  private duplicates(all: BrainItem[]): number {
    const seen = new Map<string, number>();
    for (const i of all) { const k = `${i.module}|${fold(i.content).replace(/[^a-z0-9ñ]+/g, ' ').trim()}`; seen.set(k, (seen.get(k) ?? 0) + 1); }
    return [...seen.values()].reduce((n, c) => n + c - 1, 0);
  }

  overview(): BrainOverview {
    const all = this.rows('1 = 1');
    const live = all.filter((i) => i.lifecycle !== 'historic');
    const of = (m: BrainModule) => live.filter((i) => i.module === m);
    const suggestions: string[] = [];
    const pending = live.filter((i) => i.lifecycle === 'pending');
    if (pending.length) suggestions.push(`Hay ${pending.length} dato(s) por aclarar en «Información pendiente».`);
    if (!of('client').length) suggestions.push('No tienes ningún cliente guardado. Puedes decirme «He conseguido un nuevo cliente: nombre».');
    for (const c of of('client').filter((i) => i.lifecycle === 'active' && !/\d/.test(i.content)).slice(0, 2)) suggestions.push(`¿Cuándo hay que volver a hablar con ${c.entity ?? c.title}?`);
    if (!of('finance').some((i) => i.slot === 'finanzas:capital')) suggestions.push('No sé cuál es tu capital. Puedes decirme «Mi capital ahora es de … €».');
    for (const p of of('project').filter((i) => i.subcategory === 'en desarrollo' && i.content.length < 40).slice(0, 3)) suggestions.push(`¿Cuál es el próximo paso de ${p.entity ?? p.title}?`);
    return {
      total: live.length, byModule: Object.fromEntries(BRAIN_MODULES.map((m) => [m, of(m).length])) as Record<BrainModule, number>, pending: pending.length, historic: all.length - live.length,
      private: live.filter((i) => i.privacy === 'private').length, duplicates: this.duplicates(live), conflicts: this.conflicts(), lastChange: all.reduce<string | null>((a, i) => (!a || i.updatedAt > a ? i.updatedAt : a), null), suggestions: suggestions.slice(0, 6),
    };
  }

  map(): BrainMap {
    const items = this.list({ lifecycle: 'all' }).filter((i) => i.lifecycle !== 'historic').slice(0, 160);
    const nodes: BrainMap['nodes'] = [{ id: 'me', label: 'Tú', kind: 'me', module: null, weight: 5 }];
    const edges: BrainMap['edges'] = [];
    for (const m of BRAIN_MODULES) {
      const n = items.filter((i) => i.module === m).length;
      if (n) { nodes.push({ id: `m:${m}`, label: m, kind: 'module', module: m, weight: n }); edges.push({ from: 'me', to: `m:${m}`, relation: '' }); }
    }
    const ids = new Set(items.map((i) => i.id));
    for (const i of items) {
      nodes.push({ id: i.id, label: i.title, kind: i.module === 'project' || i.module === 'client' ? 'entity' : 'item', module: i.module, weight: i.importance });
      edges.push({ from: `m:${i.module}`, to: i.id, relation: '' });
    }
    for (const l of this.db.prepare('SELECT from_id, to_id, relation FROM memory_links').all() as { from_id: string; to_id: string; relation: string }[]) if (ids.has(l.from_id) && ids.has(l.to_id)) edges.push({ from: l.from_id, to: l.to_id, relation: l.relation });
    return { nodes, edges };
  }

  // ── Copia ──
  export(who: Principal): BrainFile {
    if (who.kind !== 'user') throw new Error('Solo el usuario exporta su cerebro');
    const items = this.rows('1 = 1');
    this.access(who, 'exportar', items.length);
    return { format: 'jarvis-cerebro', version: 1, exportedAt: new Date().toISOString(), items: items.map(({ id: _i, updatedAt: _u, ...r }) => r) };
  }
  import(who: Principal, file: unknown): BrainImportResult {
    if (who.kind !== 'user') throw new Error('Solo el usuario importa a su cerebro');
    const f = BrainFile.parse(file);
    const r: BrainImportResult = { added: 0, updated: 0, skipped: 0, pending: 0 };
    this.db.transaction(() => {
      for (const { source, createdAt, ...i } of f.items) {
        // Lo histórico entra como histórico, sin tocar lo vigente.
        if (i.lifecycle === 'historic' && this.rows("lifecycle = 'historic' AND title = ? AND content = ?", i.title, i.content).length) { r.skipped++; continue; }
        const s = this.save(who, i, { source: source ?? 'importado', createdAt });
        if (s.result === 'duplicate') r.skipped++; else if (s.result === 'replaced') r.updated++; else r.added++;
        if (s.result !== 'duplicate' && s.item.lifecycle === 'pending') r.pending++;
      }
    })();
    this.access(who, 'importar', f.items.length);
    this.changed('importado', null);
    return r;
  }

  // ── Registro ──
  access(who: Principal, action: string, n: number, detail = '') {
    this.db.prepare('INSERT INTO brain_access (ts, by, action, n, detail) VALUES (?, ?, ?, ?, ?)').run(new Date().toISOString(), by(who), action, n, detail.slice(0, 200));
    this.db.prepare('DELETE FROM brain_access WHERE id <= (SELECT MAX(id) FROM brain_access) - 2000').run();
  }
  accessLog(limit = 100): BrainAccessEntry[] {
    return (this.db.prepare('SELECT * FROM brain_access ORDER BY id DESC LIMIT ?').all(limit) as { id: number; ts: string; by: string; action: string; n: number; detail: string }[]).map((r) => ({ id: r.id, ts: r.ts, by: r.by, action: r.action, count: r.n, detail: r.detail }));
  }
  private note(id: string, who: Principal, action: string, note: string, before: BrainItem | null) {
    this.db.prepare('INSERT INTO memory_history (memory_id, ts, by, action, note, before) VALUES (?, ?, ?, ?, ?, ?)').run(id, new Date().toISOString(), by(who), action, note.slice(0, 300), before ? JSON.stringify(before) : null);
  }
  private changed(action: string, id: string | null) { this.bus.emit('brain.changed', { action, id }); }
}
