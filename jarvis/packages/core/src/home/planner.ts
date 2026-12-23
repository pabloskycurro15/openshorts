import type { HomeMeal, HomeMenuEntry, HomeRecipe } from '@jarvis/shared';
import { addDays, type HomeStore } from './store';
import { conflictsWith, fromBase, productKey, toBase, type BaseUnit } from './text';

export interface MenuSuggestion {
  menu: (Omit<HomeMenuEntry, 'servings'> & { servings: number; reasons: string[]; unverified: boolean })[];
  /** Huecos sin plato: faltan recetas compatibles. */
  gaps: { date: string; meal: HomeMeal }[];
  notes: string[];
}

/** Proporción de ingredientes que ya hay en la despensa, contando la cantidad. */
export function coverage(r: HomeRecipe, stock: Map<string, { value: number; unit: BaseUnit | null }>, servings: number): number {
  if (!r.ingredients.length) return 0;
  const f = servings / r.servings;
  return r.ingredients.reduce((n, i) => {
    const have = stock.get(productKey(i.name)); const need = toBase(i.quantity * f, i.unit);
    if (!have || have.value <= 0) return n;
    return n + (need && have.unit === need.unit ? Math.min(1, have.value / need.value) : 0.5);
  }, 0) / r.ingredients.length;
}

const stockOf = (store: HomeStore) => new Map(store.pantry().map((p) => { const b = toBase(p.quantity, p.unit); return [productKey(p.name), { value: b?.value ?? p.quantity, unit: b?.unit ?? null }] as [string, { value: number; unit: BaseUnit | null }]; }));

/**
 * Propone un menú con las recetas guardadas: descarta las incompatibles con las alergias de la casa,
 * prioriza lo que caduca y lo que ya hay, y no repite. Determinista y sin coste de IA.
 */
export function suggestMenu(store: HomeStore, o: { from: string; days: number; meals: HomeMeal[]; servings: number }): MenuSuggestion {
  const members = store.members();
  const allergies = store.allergies();
  const all = store.recipes();
  const safe = all.filter((r) => !allergies.some((a) => conflictsWith(a, r)));
  const stock = stockOf(store);
  const expiring = new Set(store.expiring(7).map((p) => productKey(p.name)));
  const dislikes = members.flatMap((m) => m.dislikes);
  const used = new Map<string, number>();
  for (const e of store.menu(addDays(o.from, -7), addDays(o.from, -1))) if (e.recipeId) used.set(e.recipeId, (used.get(e.recipeId) ?? 0) + 1);
  const planned = new Set(store.menu(o.from, addDays(o.from, o.days - 1)).map((e) => `${e.date} ${e.meal}`));
  const TAGS: Record<HomeMeal, string[]> = { breakfast: ['desayuno'], lunch: ['comida', 'almuerzo'], snack: ['merienda'], dinner: ['cena'] };
  const MEAL_TAGS = new Set(Object.values(TAGS).flat());
  const out: MenuSuggestion = { menu: [], gaps: [], notes: [] };

  for (let d = 0; d < o.days; d++) {
    const date = addDays(o.from, d);
    for (const meal of o.meals) {
      if (planned.has(`${date} ${meal}`)) continue;
      const best = safe.filter((r) => {
        const tags = r.tags.map(productKey).filter((t) => MEAL_TAGS.has(t));
        return tags.length ? tags.some((t) => TAGS[meal].includes(t)) : meal === 'lunch' || meal === 'dinner';
      }).map((r) => {
        const cov = coverage(r, stock, o.servings);
        const exp = r.ingredients.filter((i) => expiring.has(productKey(i.name))).map((i) => i.name);
        const bad = dislikes.filter((x) => conflictsWith(x, { ...r, allergens: null })).length;
        return { r, cov, exp, score: cov * 3 + exp.length * 2 - (used.get(r.id) ?? 0) * 6 - bad * 2 };
      }).sort((a, b) => b.score - a.score || a.r.title.localeCompare(b.r.title))[0];
      // Un mismo plato como mucho dos veces: mejor un hueco honesto que repetir toda la semana.
      if (!best || (used.get(best.r.id) ?? 0) >= 2) { out.gaps.push({ date, meal }); continue; }
      used.set(best.r.id, (used.get(best.r.id) ?? 0) + 1);
      const reasons = [...(best.exp.length ? [`Aprovecha lo que caduca: ${best.exp.join(', ')}`] : []), ...(best.cov > 0 ? [`${Math.round(best.cov * 100)} % de los ingredientes en casa`] : [])];
      out.menu.push({ date, meal, recipeId: best.r.id, title: best.r.title, servings: o.servings, reasons, unverified: allergies.length > 0 && best.r.allergens === null });
      // Lo que gasta este plato ya no cuenta para el siguiente.
      for (const i of best.r.ingredients) {
        const have = stock.get(productKey(i.name)); const need = toBase((i.quantity * o.servings) / best.r.servings, i.unit);
        if (have && need && have.unit === need.unit) have.value = Math.max(0, have.value - need.value);
      }
    }
  }
  if (!all.length) out.notes.push('No hay recetas guardadas: guarda alguna para poder proponer un menú.');
  else if (safe.length < all.length) out.notes.push(`Se han descartado ${all.length - safe.length} receta(s) por alergias registradas en casa.`);
  if (out.menu.some((m) => m.unverified)) out.notes.push('Hay recetas sin alérgenos declarados: revísalas antes de cocinarlas.');
  if (allergies.length) out.notes.push('Comprueba siempre las etiquetas: este filtro no las sustituye.');
  if (out.gaps.length && all.length) out.notes.push(`Faltan recetas para ${out.gaps.length} comida(s).`);
  return out;
}

export interface Missing { name: string; quantity: number; unit: string; note: string | null }

/** Lo que falta por comprar para cocinar el menú: ingredientes menos despensa, más lo que está por debajo del mínimo. */
export function missingFor(store: HomeStore, menu: HomeMenuEntry[]): { missing: Missing[]; withoutRecipe: string[] } {
  const need = new Map<string, { name: string; base: Map<BaseUnit, number>; loose: Map<string, number> }>();
  const withoutRecipe: string[] = [];
  for (const m of menu) {
    if (!m.recipeId) { withoutRecipe.push(m.title); continue; }
    const r = store.recipe(m.recipeId);
    for (const i of r.ingredients) {
      const k = productKey(i.name); const q = (i.quantity * m.servings) / r.servings; const b = toBase(q, i.unit);
      const e = need.get(k) ?? { name: i.name, base: new Map<BaseUnit, number>(), loose: new Map<string, number>() };
      if (b) e.base.set(b.unit, (e.base.get(b.unit) ?? 0) + b.value); else e.loose.set(i.unit, (e.loose.get(i.unit) ?? 0) + q);
      need.set(k, e);
    }
  }
  const pantry = new Map(store.pantry().map((p) => [productKey(p.name), p]));
  const missing: Missing[] = [];
  for (const [k, e] of need) {
    const p = pantry.get(k); const have = p ? toBase(p.quantity, p.unit) : null;
    for (const [unit, value] of e.base) {
      const comparable = have?.unit === unit;
      const left = value - (comparable ? have.value : 0);
      if (left > 0.001) missing.push({ name: e.name, ...fromBase(unit === 'ud' ? Math.ceil(left - 1e-9) : left, unit), note: p && p.quantity > 0 && !comparable ? `En casa hay ${p.quantity} ${p.unit}: comprueba si basta` : null });
    }
    for (const [unit, q] of e.loose) if (!p || p.quantity <= 0) missing.push({ name: e.name, quantity: Math.round(q * 100) / 100, unit, note: null });
  }
  for (const p of store.low()) {
    if (!need.has(productKey(p.name))) missing.push({ name: p.name, quantity: Math.round((p.minQuantity! - p.quantity) * 1000) / 1000, unit: p.unit, note: 'Por debajo del mínimo' });
  }
  return { missing, withoutRecipe };
}
