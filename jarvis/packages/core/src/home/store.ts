import { randomUUID } from 'node:crypto';
import type { HomeActivity, HomeEvent, HomeExpense, HomeFinanceSummary, HomeIncident, HomeIngredient, HomeMaintenance, HomeMeal, HomeMember, HomeMenuEntry, HomePrice, HomeProduct, HomeRecipe, HomeShoppingItem } from '@jarvis/shared';
import type { Database } from '../storage/db';
import { conflictsWith, fromBase, productKey, toBase } from './text';

type Row = Record<string, unknown>;
const J = <T>(v: unknown): T => JSON.parse(v as string) as T;
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const monthAdd = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const PRICE_MAX_AGE = 120;

const member = (r: Row): HomeMember => ({ id: r.id as string, name: r.name as string, role: r.role as HomeMember['role'], birthday: r.birthday as string | null, allergies: J(r.allergies), dislikes: J(r.dislikes), preferences: J(r.preferences), shareDiet: !!r.share_diet, shareBirthday: !!r.share_birthday, shareAgenda: !!r.share_agenda });
const incident = (r: Row): HomeIncident => ({ id: r.id as string, title: r.title as string, description: r.description as string, room: r.room as string | null, asset: r.asset as string | null, severity: r.severity as HomeIncident['severity'], status: r.status as HomeIncident['status'], notes: r.notes as string, costCents: r.cost_cents as number | null, createdAt: r.created_at as string, updatedAt: r.updated_at as string, resolvedAt: r.resolved_at as string | null });
const maint = (r: Row): HomeMaintenance => ({ id: r.id as string, title: r.title as string, kind: r.kind as HomeMaintenance['kind'], asset: r.asset as string | null, room: r.room as string | null, everyDays: r.every_days as number | null, nextDue: r.next_due as string | null, lastDone: r.last_done as string | null, notes: r.notes as string });
const product = (r: Row): HomeProduct => ({ id: r.id as string, name: r.name as string, category: r.category as string, quantity: r.quantity as number, unit: r.unit as string, minQuantity: r.min_quantity as number | null, expiresOn: r.expires_on as string | null, updatedAt: r.updated_at as string });
const shop = (r: Row): HomeShoppingItem => ({ id: r.id as string, name: r.name as string, category: r.category as string, quantity: r.quantity as number, unit: r.unit as string, store: r.store as string | null, status: r.status as HomeShoppingItem['status'], priceCents: r.price_cents as number | null, addedBy: r.added_by as string, createdAt: r.created_at as string, boughtAt: r.bought_at as string | null });
const price = (r: Row): HomePrice => ({ id: r.id as string, product: r.product as string, store: r.store as string, priceCents: r.price_cents as number, quantity: r.quantity as number, unit: r.unit as string, offer: !!r.offer, seenOn: r.seen_on as string });
const recipe = (r: Row): HomeRecipe => ({ id: r.id as string, title: r.title as string, servings: r.servings as number, minutes: r.minutes as number | null, ingredients: J(r.ingredients), steps: J(r.steps), tags: J(r.tags), allergens: r.allergens === null ? null : J(r.allergens), source: r.source as string });
const menuRow = (r: Row): HomeMenuEntry => ({ date: r.date as string, meal: r.meal as HomeMeal, recipeId: r.recipe_id as string | null, title: r.title as string, servings: r.servings as number });
const event = (r: Row): HomeEvent => ({ id: r.id as string, title: r.title as string, date: r.date as string, time: r.time as string | null, kind: r.kind as HomeEvent['kind'], place: r.place as string | null, memberIds: J(r.member_ids), private: !!r.private, remindMinutes: r.remind_minutes as number | null });
const expense = (r: Row): HomeExpense => ({ id: r.id as string, date: r.date as string, amountCents: r.amount_cents as number, category: r.category as string, merchant: r.merchant as string | null, note: r.note as string, kind: r.kind as HomeExpense['kind'], dueOn: r.due_on as string | null, paid: !!r.paid });

export interface Estimate {
  totalCents: number;
  items: { name: string; quantity: number; unit: string; cents: number; store: string; seenOn: string; offer: boolean; assumption: string | null }[];
  withoutPrice: string[];
}
export type MenuDraft = Omit<HomeMenuEntry, 'servings'> & { servings?: number };

/** Datos del hogar en la misma base de datos de JARVIS. Sin IA: aquí solo hay datos y cuentas exactas (céntimos enteros). */
export class HomeStore {
  constructor(private db: Database, private timezone: () => string, private changed: (domain: string) => void = () => undefined, private clock: () => Date = () => new Date()) {}

  now(): Date { return this.clock(); }
  /** Hoy en la zona horaria del usuario (AAAA-MM-DD). */
  today(): string { return this.clock().toLocaleDateString('en-CA', { timeZone: this.timezone() }); }
  private iso() { return this.clock().toISOString(); }
  private all(sql: string, ...p: (string | number | null)[]): Row[] { return this.db.prepare(sql).all(...p) as Row[]; }
  private one(sql: string, ...p: (string | number | null)[]): Row | undefined { return this.db.prepare(sql).get(...p) as Row | undefined; }
  private run(sql: string, ...p: (string | number | null)[]) { return this.db.prepare(sql).run(...p).changes; }

  log(by: string, action: string, detail = '') {
    this.run('INSERT INTO home_activity (ts, by, action, detail) VALUES (?, ?, ?, ?)', this.iso(), by, action, detail.slice(0, 200));
    this.run('DELETE FROM home_activity WHERE id <= (SELECT MAX(id) FROM home_activity) - 2000');
    this.changed(action.split('.')[0]!);
  }
  activity(limit = 50): HomeActivity[] {
    return this.all('SELECT ts, by, action, detail FROM home_activity ORDER BY id DESC LIMIT ?', limit) as unknown as HomeActivity[];
  }
  private must<T>(v: T | undefined, what: string): T { if (!v) throw new Error(`${what}: no existe`); return v; }

  // ── Familia ──
  members(): HomeMember[] { return this.all('SELECT * FROM home_members ORDER BY role, name').map(member); }
  saveMember(m: Partial<HomeMember> & { id?: string }): HomeMember {
    const cur = m.id ? this.must(this.members().find((x) => x.id === m.id), 'Miembro') : undefined;
    const n: HomeMember = { id: cur?.id ?? randomUUID(), name: '', role: 'adult', birthday: null, allergies: [], dislikes: [], preferences: [], shareDiet: false, shareBirthday: false, shareAgenda: false, ...cur, ...Object.fromEntries(Object.entries(m).filter(([k, v]) => k !== 'id' && v !== undefined)) };
    if (!n.name) throw new Error('Falta el nombre');
    if (n.birthday && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(n.birthday)) throw new Error('El cumpleaños se guarda como MM-DD');
    this.run(`INSERT INTO home_members (id, name, role, birthday, allergies, dislikes, preferences, share_diet, share_birthday, share_agenda) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, role = excluded.role, birthday = excluded.birthday, allergies = excluded.allergies, dislikes = excluded.dislikes, preferences = excluded.preferences,
      share_diet = excluded.share_diet, share_birthday = excluded.share_birthday, share_agenda = excluded.share_agenda`,
    n.id, n.name, n.role, n.birthday, JSON.stringify(n.allergies), JSON.stringify(n.dislikes), JSON.stringify(n.preferences), +n.shareDiet, +n.shareBirthday, +n.shareAgenda);
    return n;
  }
  deleteMember(id: string): boolean {
    return this.db.transaction(() => {
      for (const e of this.all('SELECT id, member_ids FROM home_events')) {
        const ids = J<string[]>(e.member_ids);
        if (ids.includes(id)) this.run('UPDATE home_events SET member_ids = ? WHERE id = ?', JSON.stringify(ids.filter((x) => x !== id)), e.id as string);
      }
      this.run('UPDATE tasks SET member_id = NULL WHERE member_id = ?', id);
      return this.run('DELETE FROM home_members WHERE id = ?', id) > 0;
    })();
  }
  /** Todas las alergias de la casa. Uso interno (filtrar platos): no se devuelve de quién son. */
  allergies(): string[] { return [...new Set(this.members().flatMap((m) => m.allergies))]; }

  // ── Incidencias ──
  incidents(o: { open?: boolean } = {}): HomeIncident[] {
    return this.all(`SELECT * FROM home_incidents ${o.open ? "WHERE status <> 'resolved'" : ''} ORDER BY status = 'resolved', CASE severity WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, created_at DESC LIMIT 200`).map(incident);
  }
  saveIncident(i: Partial<HomeIncident>): HomeIncident {
    const cur = i.id ? this.must(this.incidents().find((x) => x.id === i.id), 'Incidencia') : undefined;
    const now = this.iso();
    const n: HomeIncident = { id: cur?.id ?? randomUUID(), title: '', description: '', room: null, asset: null, severity: 'normal', status: 'open', notes: '', costCents: null, createdAt: now, resolvedAt: null, ...cur, ...clean(i), updatedAt: now };
    if (!n.title) throw new Error('Falta el título de la incidencia');
    n.resolvedAt = n.status === 'resolved' ? (cur?.resolvedAt ?? now) : null;
    this.run(`INSERT INTO home_incidents (id, title, description, room, asset, severity, status, notes, cost_cents, created_at, updated_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, description = excluded.description, room = excluded.room, asset = excluded.asset, severity = excluded.severity, status = excluded.status, notes = excluded.notes,
      cost_cents = excluded.cost_cents, updated_at = excluded.updated_at, resolved_at = excluded.resolved_at`,
    n.id, n.title, n.description, n.room, n.asset, n.severity, n.status, n.notes, n.costCents, n.createdAt, n.updatedAt, n.resolvedAt);
    return n;
  }

  // ── Mantenimiento ──
  maintenance(): HomeMaintenance[] { return this.all('SELECT * FROM home_maintenance ORDER BY next_due IS NULL, next_due, title').map(maint); }
  saveMaintenance(m: Partial<HomeMaintenance>): HomeMaintenance {
    const cur = m.id ? this.must(this.maintenance().find((x) => x.id === m.id), 'Mantenimiento') : undefined;
    const n: HomeMaintenance = { id: cur?.id ?? randomUUID(), title: '', kind: 'review', asset: null, room: null, everyDays: null, nextDue: null, lastDone: null, notes: '', ...cur, ...clean(m) };
    if (!n.title) throw new Error('Falta el título');
    if (!n.nextDue && n.everyDays) n.nextDue = addDays(n.lastDone ?? this.today(), n.lastDone ? n.everyDays : 0);
    this.run(`INSERT INTO home_maintenance (id, title, kind, asset, room, every_days, next_due, last_done, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, kind = excluded.kind, asset = excluded.asset, room = excluded.room, every_days = excluded.every_days, next_due = excluded.next_due, last_done = excluded.last_done, notes = excluded.notes`,
    n.id, n.title, n.kind, n.asset, n.room, n.everyDays, n.nextDue, n.lastDone, n.notes);
    return n;
  }
  /** Marca como hecho y calcula la próxima fecha (si se repite). */
  doneMaintenance(id: string, on = this.today()): HomeMaintenance {
    const m = this.must(this.maintenance().find((x) => x.id === id), 'Mantenimiento');
    this.run('UPDATE home_maintenance SET last_done = ?, next_due = ? WHERE id = ?', on, m.everyDays ? addDays(on, m.everyDays) : null, id);
    return this.maintenance().find((x) => x.id === id)!;
  }

  deleteMaintenance(id: string): boolean { return this.run('DELETE FROM home_maintenance WHERE id = ?', id) > 0; }

  // ── Despensa ──
  pantry(): HomeProduct[] { return this.all('SELECT * FROM home_products ORDER BY category, name').map(product); }
  setProduct(p: { name: string; quantity?: number; delta?: number; unit?: string; category?: string; minQuantity?: number | null; expiresOn?: string | null }): HomeProduct {
    const key = productKey(p.name);
    if (!key) throw new Error('Nombre de producto no válido');
    const r = this.one('SELECT * FROM home_products WHERE key = ?', key);
    const cur = r ? product(r) : undefined;
    // Sumar o restar respeta la unidad guardada; fijar la cantidad puede cambiarla (y convierte el mínimo).
    const asked = p.unit ?? cur?.unit ?? 'ud';
    const ratio = (from: string, to: string) => { const a = toBase(1, from); const b = toBase(1, to); return from === to ? 1 : a && b && a.unit === b.unit ? a.value / b.value : null; };
    const unit = p.quantity === undefined && cur ? cur.unit : asked;
    let q = p.quantity ?? cur?.quantity ?? 0;
    if (p.delta !== undefined) {
      const r = ratio(asked, unit);
      if (r === null) throw new Error(`«${cur?.name ?? p.name}» está guardado en ${unit}: no se puede combinar con ${asked}`);
      q += p.delta * r;
    }
    const oldMin = cur?.minQuantity ?? null;
    const minRatio = cur ? ratio(cur.unit, unit) : null;
    const min = p.minQuantity !== undefined ? p.minQuantity : oldMin !== null && minRatio !== null ? oldMin * minRatio : null;
    if (!Number.isFinite(q)) throw new Error('Cantidad no válida');
    q = Math.max(0, Math.round(q * 1000) / 1000);
    this.run(`INSERT INTO home_products (id, name, key, category, quantity, unit, min_quantity, expires_on, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET category = excluded.category, quantity = excluded.quantity, unit = excluded.unit, min_quantity = excluded.min_quantity, expires_on = excluded.expires_on, updated_at = excluded.updated_at`,
    cur?.id ?? randomUUID(), p.name.trim(), key, p.category ?? cur?.category ?? 'Otros', q, unit, min, p.expiresOn === undefined ? cur?.expiresOn ?? null : p.expiresOn, this.iso());
    return product(this.one('SELECT * FROM home_products WHERE key = ?', key)!);
  }
  deleteProduct(id: string): boolean { return this.run('DELETE FROM home_products WHERE id = ?', id) > 0; }
  low(): HomeProduct[] { return this.pantry().filter((p) => p.minQuantity !== null && p.quantity < p.minQuantity); }
  expiring(days = 5): HomeProduct[] { const lim = addDays(this.today(), days); return this.pantry().filter((p) => p.expiresOn && p.quantity > 0 && p.expiresOn <= lim); }

  // ── Compra ──
  shopping(status?: HomeShoppingItem['status']): HomeShoppingItem[] {
    return this.all(`SELECT * FROM home_shopping ${status ? 'WHERE status = ?' : "WHERE status <> 'removed'"} ORDER BY status = 'bought', category, COALESCE(bought_at, created_at) DESC LIMIT 300`, ...(status ? [status] : [])).map(shop);
  }
  /** Añade a la lista; si ya está pendiente y la unidad es comparable, usa la cantidad mayor (exact) o suma. */
  addShopping(by: string, i: { name: string; quantity?: number; unit?: string; category?: string; store?: string | null }, mode: 'sum' | 'max' = 'sum'): HomeShoppingItem {
    const key = productKey(i.name);
    if (!key) throw new Error('Nombre de producto no válido');
    const quantity = i.quantity ?? 1; const unit = i.unit ?? 'ud';
    const cur = this.all("SELECT * FROM home_shopping WHERE key = ? AND status = 'pending'", key).map(shop).find((x) => x.unit === unit || toBase(1, x.unit)?.unit === (toBase(1, unit)?.unit ?? '-'));
    if (cur) {
      const a = toBase(cur.quantity, cur.unit); const b = toBase(quantity, unit);
      const next = a && b ? fromBase(mode === 'sum' ? a.value + b.value : Math.max(a.value, b.value), a.unit) : { quantity: mode === 'sum' ? cur.quantity + quantity : Math.max(cur.quantity, quantity), unit };
      this.run('UPDATE home_shopping SET quantity = ?, unit = ? WHERE id = ?', next.quantity, next.unit, cur.id);
      return shop(this.one('SELECT * FROM home_shopping WHERE id = ?', cur.id)!);
    }
    const id = randomUUID();
    const cat = i.category ?? (this.one('SELECT category FROM home_products WHERE key = ?', key)?.category as string | undefined) ?? 'Otros';
    this.run("INSERT INTO home_shopping (id, name, key, category, quantity, unit, store, status, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)", id, i.name.trim(), key, cat, quantity, unit, i.store ?? null, by, this.iso());
    return shop(this.one('SELECT * FROM home_shopping WHERE id = ?', id)!);
  }
  /** Una persona marca lo comprado: entra en la despensa y, si se indica precio, queda en el histórico. */
  updateShopping(id: string, p: { status?: HomeShoppingItem['status']; quantity?: number; unit?: string; store?: string | null; category?: string; priceCents?: number | null }): HomeShoppingItem {
    return this.db.transaction(() => {
      const cur = shop(this.must(this.one('SELECT * FROM home_shopping WHERE id = ?', id), 'Producto de la lista'));
      const n = { ...cur, ...clean(p) };
      n.boughtAt = n.status === 'bought' ? cur.boughtAt ?? this.iso() : null;
      this.run('UPDATE home_shopping SET status = ?, quantity = ?, unit = ?, store = ?, category = ?, price_cents = ?, bought_at = ? WHERE id = ?', n.status, n.quantity, n.unit, n.store, n.category, n.priceCents, n.boughtAt, id);
      if (n.status === 'bought' && cur.status !== 'bought') this.stock(n, 1);
      if (n.status !== 'bought' && cur.status === 'bought') this.stock(cur, -1);
      if (n.status === 'bought' && n.priceCents && n.store && cur.priceCents !== n.priceCents) this.recordPrice({ product: n.name, store: n.store, priceCents: n.priceCents, quantity: n.quantity, unit: n.unit });
      return n;
    })();
  }
  private stock(i: HomeShoppingItem, sign: 1 | -1) {
    try { this.setProduct({ name: i.name, delta: sign * i.quantity, unit: i.unit, ...(this.one('SELECT 1 FROM home_products WHERE key = ?', productKey(i.name)) ? {} : { category: i.category }) }); } catch { /* unidad no comparable con la guardada: la despensa no se toca */ }
  }

  // ── Precios registrados ──
  recordPrice(p: { product: string; store: string; priceCents: number; quantity?: number; unit?: string; offer?: boolean; seenOn?: string }): HomePrice {
    const id = randomUUID();
    this.run('INSERT INTO home_prices (id, key, product, store, price_cents, quantity, unit, offer, seen_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', id, productKey(p.product), p.product.trim(), p.store.trim(), p.priceCents, p.quantity ?? 1, p.unit ?? 'ud', +(p.offer ?? false), p.seenOn ?? this.today());
    return price(this.one('SELECT * FROM home_prices WHERE id = ?', id)!);
  }
  prices(productName?: string): HomePrice[] {
    return (productName ? this.all('SELECT * FROM home_prices WHERE key = ? ORDER BY seen_on DESC, rowid DESC', productKey(productName)) : this.all('SELECT * FROM home_prices ORDER BY seen_on DESC, rowid DESC LIMIT 300')).map(price);
  }
  /** Último precio de cada tienda, ordenado por precio por unidad de medida. */
  comparePrices(productName: string) {
    const last = new Map<string, HomePrice>();
    for (const p of this.prices(productName)) if (!last.has(productKey(p.store))) last.set(productKey(p.store), p);
    const oldest = addDays(this.today(), -PRICE_MAX_AGE);
    return [...last.values()].map((p) => {
      const b = toBase(p.quantity, p.unit);
      return { ...p, perUnit: b ? { cents: Math.round((p.priceCents / b.value) * (b.unit === 'ud' ? 1 : 1000) * 100) / 100, per: { g: 'kg', ml: 'l', ud: 'ud' }[b.unit] } : null, stale: p.seenOn < oldest };
    }).sort((a, b) => (a.perUnit?.per === b.perUnit?.per ? (a.perUnit?.cents ?? a.priceCents) - (b.perUnit?.cents ?? b.priceCents) : a.priceCents - b.priceCents));
  }
  /** Presupuesto estimado de una lista con los precios que hay guardados. Lo que no tiene precio se dice; no se inventa. */
  estimate(items: { name: string; quantity: number; unit: string }[]): Estimate {
    const out: Estimate = { totalCents: 0, items: [], withoutPrice: [] };
    for (const i of items) {
      const options = this.comparePrices(i.name).filter((p) => !p.stale).map((p) => {
        const need = toBase(i.quantity, i.unit); const pack = toBase(p.quantity, p.unit);
        const same = need && pack && need.unit === pack.unit;
        const packs = same ? Math.max(1, Math.ceil(need.value / pack.value - 1e-9)) : 1;
        return { p, cents: p.priceCents * packs, assumption: same ? null : `Se cuenta 1 envase (${p.quantity} ${p.unit}): las unidades no se pueden comparar` };
      }).sort((a, b) => a.cents - b.cents);
      const best = options[0];
      if (!best) { out.withoutPrice.push(i.name); continue; }
      out.totalCents += best.cents;
      out.items.push({ name: i.name, quantity: i.quantity, unit: i.unit, cents: best.cents, store: best.p.store, seenOn: best.p.seenOn, offer: best.p.offer, assumption: best.assumption });
    }
    return out;
  }

  // ── Recetas y menú ──
  recipes(): HomeRecipe[] { return this.all('SELECT * FROM home_recipes ORDER BY title').map(recipe); }
  recipe(id: string): HomeRecipe { return recipe(this.must(this.one('SELECT * FROM home_recipes WHERE id = ?', id), 'Receta')); }
  saveRecipe(r: { id?: string; title: string; servings: number; minutes?: number | null; ingredients: HomeIngredient[]; steps: string[]; tags?: string[]; allergens?: string[] | null; source: string }): HomeRecipe {
    if (r.id) this.recipe(r.id);
    const id = r.id ?? randomUUID();
    this.run(`INSERT INTO home_recipes (id, title, servings, minutes, ingredients, steps, tags, allergens, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, servings = excluded.servings, minutes = excluded.minutes, ingredients = excluded.ingredients, steps = excluded.steps, tags = excluded.tags, allergens = excluded.allergens`,
    id, r.title.trim(), r.servings, r.minutes ?? null, JSON.stringify(r.ingredients), JSON.stringify(r.steps), JSON.stringify(r.tags ?? []), r.allergens ? JSON.stringify(r.allergens) : null, r.source, this.iso());
    return this.recipe(id);
  }
  deleteRecipe(id: string): boolean { return this.run('DELETE FROM home_recipes WHERE id = ?', id) > 0; }
  menu(from = this.today(), to = addDays(from, 6)): HomeMenuEntry[] {
    return this.all("SELECT * FROM home_menu WHERE date BETWEEN ? AND ? ORDER BY date, CASE meal WHEN 'breakfast' THEN 0 WHEN 'lunch' THEN 1 WHEN 'snack' THEN 2 ELSE 3 END", from, to).map(menuRow);
  }
  /** ¿Choca un plato con alguna alergia de la casa? */
  unsafe(r: Pick<HomeRecipe, 'title' | 'allergens' | 'ingredients'>): string[] { return this.allergies().filter((a) => conflictsWith(a, r)); }
  setMenu(entries: MenuDraft[], defaultServings: number): HomeMenuEntry[] {
    const rows = entries.map((e) => {
      const r = e.recipeId ? this.recipe(e.recipeId) : null;
      if (this.unsafe(r ?? { title: e.title, allergens: null, ingredients: [] }).length) throw new Error(`«${r?.title ?? e.title}» no es compatible con las alergias registradas en casa`);
      return { date: e.date, meal: e.meal, recipeId: e.recipeId, title: r?.title ?? e.title, servings: e.servings ?? defaultServings };
    });
    this.db.transaction(() => { for (const r of rows) this.run('INSERT OR REPLACE INTO home_menu (date, meal, recipe_id, title, servings) VALUES (?, ?, ?, ?, ?)', r.date, r.meal, r.recipeId, r.title, r.servings); })();
    return rows;
  }
  clearMenu(date: string, meal: HomeMeal): boolean { return this.run('DELETE FROM home_menu WHERE date = ? AND meal = ?', date, meal) > 0; }

  // ── Agenda ──
  events(from = this.today(), to = addDays(from, 30)): HomeEvent[] {
    return this.all('SELECT * FROM home_events WHERE date BETWEEN ? AND ? ORDER BY date, time IS NOT NULL, time', from, to).map(event);
  }
  event(id: string): HomeEvent { return event(this.must(this.one('SELECT * FROM home_events WHERE id = ?', id), 'Evento')); }
  saveEvent(e: Partial<HomeEvent>): HomeEvent {
    const cur = e.id ? this.event(e.id) : undefined;
    const n: HomeEvent = { id: cur?.id ?? randomUUID(), title: '', date: '', time: null, kind: 'event', place: null, memberIds: [], private: false, remindMinutes: null, ...cur, ...clean(e) };
    if (!n.title || !n.date) throw new Error('El evento necesita título y fecha');
    const known = new Set(this.members().map((m) => m.id));
    if (n.memberIds.some((m) => !known.has(m))) throw new Error('Miembro de la familia desconocido');
    this.run(`INSERT INTO home_events (id, title, date, time, kind, place, member_ids, private, remind_minutes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, date = excluded.date, time = excluded.time, kind = excluded.kind, place = excluded.place, member_ids = excluded.member_ids, private = excluded.private,
      remind_minutes = excluded.remind_minutes, notified_for = NULL`, n.id, n.title, n.date, n.time, n.kind, n.place, JSON.stringify(n.memberIds), +n.private, n.remindMinutes);
    return n;
  }
  deleteEvent(id: string): boolean { return this.run('DELETE FROM home_events WHERE id = ?', id) > 0; }

  // ── Cuentas ──
  expenses(o: { month?: string; unpaid?: boolean } = {}): HomeExpense[] {
    if (o.unpaid) return this.all('SELECT * FROM home_expenses WHERE paid = 0 ORDER BY due_on IS NULL, due_on').map(expense);
    return (o.month ? this.all('SELECT * FROM home_expenses WHERE substr(date, 1, 7) = ? ORDER BY date DESC, rowid DESC', o.month) : this.all('SELECT * FROM home_expenses ORDER BY date DESC, rowid DESC LIMIT 200')).map(expense);
  }
  saveExpense(e: Partial<HomeExpense>): HomeExpense {
    const cur = e.id ? expense(this.must(this.one('SELECT * FROM home_expenses WHERE id = ?', e.id), 'Gasto')) : undefined;
    const n: HomeExpense = { id: cur?.id ?? randomUUID(), date: this.today(), amountCents: 0, category: 'Otros', merchant: null, note: '', kind: 'expense', dueOn: null, paid: (e.kind ?? cur?.kind) !== 'invoice', ...cur, ...clean(e) };
    if (!Number.isInteger(n.amountCents) || n.amountCents <= 0) throw new Error('Importe no válido');
    this.run(`INSERT INTO home_expenses (id, date, amount_cents, category, merchant, note, kind, due_on, paid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET date = excluded.date, amount_cents = excluded.amount_cents, category = excluded.category, merchant = excluded.merchant, note = excluded.note, kind = excluded.kind, due_on = excluded.due_on, paid = excluded.paid`,
    n.id, n.date, n.amountCents, n.category.trim(), n.merchant, n.note, n.kind, n.dueOn, +n.paid);
    return n;
  }
  deleteExpense(id: string): boolean { return this.run('DELETE FROM home_expenses WHERE id = ?', id) > 0; }
  /** Límites mensuales por categoría; «total» es el del mes completo. */
  budgets(): Record<string, number> { return Object.fromEntries(this.all('SELECT category, limit_cents FROM home_budgets ORDER BY category').map((r) => [r.category as string, r.limit_cents as number])); }
  setBudget(category: string, cents: number | null) {
    if (cents === null) this.run('DELETE FROM home_budgets WHERE category = ?', category);
    else this.run('INSERT INTO home_budgets (category, limit_cents) VALUES (?, ?) ON CONFLICT(category) DO UPDATE SET limit_cents = excluded.limit_cents', category, cents);
  }
  summary(month = this.today().slice(0, 7)): HomeFinanceSummary {
    const by = (m: string) => new Map(this.all('SELECT category, SUM(amount_cents) AS c FROM home_expenses WHERE substr(date, 1, 7) = ? GROUP BY category', m).map((r) => [r.category as string, r.c as number]));
    const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
    const prev = monthAdd(month, -1); const a = by(month); const b = by(prev); const budgets = this.budgets();
    const cats = new Set([...a.keys(), ...b.keys(), ...Object.keys(budgets).filter((c) => c !== 'total')]);
    return {
      month, totalCents: sum(a), previousMonth: prev, previousTotalCents: sum(b),
      byCategory: [...cats].map((category) => ({ category, cents: a.get(category) ?? 0, previousCents: b.get(category) ?? 0, budgetCents: budgets[category] ?? null })).sort((x, y) => y.cents - x.cents || y.previousCents - x.previousCents),
      byMonth: Array.from({ length: 6 }, (_, i) => monthAdd(month, i - 5)).map((m) => ({ month: m, cents: sum(by(m)) })),
      budgetCents: budgets.total ?? null, unpaid: this.expenses({ unpaid: true }),
    };
  }

  // ── Avisos (una sola vez por fecha) ──
  dueNotices(): { title: string; body: string }[] {
    const today = this.today(); const now = this.clock(); const out: { title: string; body: string }[] = [];
    const hm = now.toLocaleTimeString('en-GB', { timeZone: this.timezone(), hour: '2-digit', minute: '2-digit' });
    const mins = (d: string, t: string) => Date.parse(`${d}T${t}:00Z`) / 60_000;
    const nowMin = mins(today, hm);
    for (const r of this.all('SELECT * FROM home_events WHERE remind_minutes IS NOT NULL AND date >= ?', today)) {
      const e = event(r); const start = mins(e.date, e.time ?? '09:00'); const key = `${e.date} ${e.time ?? ''}`;
      if (r.notified_for === key || nowMin < start - e.remindMinutes! || nowMin > start + 60) continue;
      this.run('UPDATE home_events SET notified_for = ? WHERE id = ?', key, e.id);
      out.push(e.private ? { title: 'Recordatorio', body: `Tienes un evento privado${e.time ? ` a las ${e.time}` : ''}` } : { title: e.title, body: [e.date === today ? 'Hoy' : e.date, e.time, e.place].filter(Boolean).join(' · ') });
    }
    if (hm < '09:00') return out; // lo demás se avisa a partir de las nueve
    for (const r of this.all('SELECT * FROM home_maintenance WHERE next_due IS NOT NULL AND next_due <= ?', today)) {
      if (r.notified_for === r.next_due) continue;
      this.run('UPDATE home_maintenance SET notified_for = next_due WHERE id = ?', r.id as string);
      out.push({ title: 'Mantenimiento pendiente', body: r.title as string });
    }
    for (const r of this.all('SELECT * FROM home_expenses WHERE paid = 0 AND due_on IS NOT NULL AND due_on <= ?', addDays(today, 3))) {
      if (r.notified_for === r.due_on) continue;
      this.run('UPDATE home_expenses SET notified_for = due_on WHERE id = ?', r.id as string);
      out.push({ title: 'Factura por pagar', body: `${(r.merchant as string | null) ?? (r.category as string)} · vence el ${r.due_on as string}` });
    }
    for (const m of this.members()) {
      if (m.birthday !== today.slice(5)) continue;
      if (this.one("SELECT 1 FROM home_activity WHERE action = 'birthday' AND detail = ?", `${m.id} ${today}`)) continue;
      this.log('jarvis', 'birthday', `${m.id} ${today}`);
      out.push({ title: 'Cumpleaños', body: `Hoy cumple años ${m.name}` });
    }
    return out;
  }
}

/** Quita id y valores no indicados, para fusionar cambios parciales. */
function clean<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([k, v]) => k !== 'id' && v !== undefined)) as Partial<T>;
}
