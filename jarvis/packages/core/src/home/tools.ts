import { z } from 'zod';
import { HomeDate, HomeMeal, type HomeEvent, type HomeMember, type HomeOverview, type Principal } from '@jarvis/shared';
import { defineTool, type ToolDefinition } from '../tools/registry';
import type { TaskBoard } from '../agents/board';
import type { HomeAccess } from './access';
import { addDays, type HomeStore } from './store';
import { missingFor, suggestMenu } from './planner';

const name = z.string().trim().min(1).max(120);
const text = z.string().trim().max(2000);
const id = z.string().min(1).max(60);
const qty = z.number().min(0).max(100_000);
const unit = z.string().trim().max(20).describe('g, kg, ml, l, ud u otra medida');
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Usa AAAA-MM');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Usa HH:MM');
const euros = z.number().positive().max(1_000_000).describe('Importe en euros');
const cents = (e: number) => Math.round(e * 100);
const eur = (c: number) => c / 100;

/** Lo que un agente puede ver de una persona: solo lo que esa persona comparte. El usuario lo ve todo. */
export function memberView(m: HomeMember, by: Principal) {
  if (by.kind === 'user') return m;
  return {
    id: m.id, name: m.name, role: m.role,
    birthday: m.shareBirthday ? m.birthday : 'no compartido',
    ...(m.shareDiet ? { allergies: m.allergies, dislikes: m.dislikes, preferences: m.preferences } : { diet: 'no compartida' }),
  };
}

/** Un evento privado (o de quien no comparte su agenda) solo dice que hay algo a esa hora. */
export function eventView(e: HomeEvent, members: HomeMember[], by: Principal): HomeEvent {
  if (by.kind === 'user') return e;
  const hidden = e.private || e.memberIds.some((x) => members.find((m) => m.id === x)?.shareAgenda === false);
  return hidden ? { ...e, title: 'Ocupado (privado)', place: null, kind: 'event' } : e;
}

export function overview(store: HomeStore, board: TaskBoard, by: Principal): HomeOverview {
  const today = store.today();
  const members = store.members();
  const tasks = board.list({ division: 'home', open: true });
  const fin = store.summary();
  const inc = store.incidents({ open: true });
  const mt = store.maintenance().filter((m) => m.nextDue);
  return {
    date: today,
    tasks: { pending: tasks.length, overdue: tasks.filter((t) => t.dueDate && t.dueDate < today).length, next: tasks.slice(0, 6) },
    incidents: { open: inc.length, high: inc.filter((i) => i.severity === 'high').length },
    maintenance: { overdue: mt.filter((m) => m.nextDue! < today).length, next: mt.slice(0, 4) },
    pantry: { products: store.pantry().length, low: store.low().map((p) => p.name), expiring: store.expiring().map((p) => ({ name: p.name, expiresOn: p.expiresOn! })) },
    shopping: { pending: store.shopping('pending').length },
    menuToday: store.menu(today, today),
    events: store.events(today, addDays(today, 14)).slice(0, 6).map((e) => eventView(e, members, by)),
    finance: { month: fin.month, totalCents: fin.totalCents, budgetCents: fin.budgetCents, unpaid: fin.unpaid.length },
  };
}

export function createHomeTools(store: HomeStore, board: TaskBoard, access: HomeAccess): ToolDefinition[] {
  const who = (p: Principal) => (p.kind === 'user' ? 'usuario' : p.id);
  const base = { space: 'home' as const, available: () => access.active(), risks: [] as string[] };
  const read = (domain: string) => ({ ...base, permissions: [`home.read.${domain}`], risk: 'low' as const, sideEffects: false });
  const write = (domain: string) => ({ ...base, permissions: [`home.write.${domain}`], risk: 'low' as const, sideEffects: true, risks: ['Modifica los datos del hogar guardados en JARVIS'] });
  const remove = (domain: string) => ({ ...write(domain), risk: 'high' as const, risks: ['Borra el dato de forma definitiva'] });
  const servings = () => access.settings().servings;

  return ([
    defineTool({ ...read('household'), name: 'home.overview', description: 'Resumen real de la casa: tareas, incidencias, mantenimiento, despensa, compra, menú de hoy, próximos eventos, gasto del mes, localidad y comensales.',
      parameters: z.object({}).strict(), returns: 'Resumen con cifras reales; lo que no hay aparece vacío.',
      // Las cuentas solo van en el resumen para quien ya puede leerlas (el usuario y JARVIS).
      execute: (_a, c) => { const { finance, ...o } = overview(store, board, c.principal); return { ...o, place: access.settings().place || null, servings: servings(), ...(c.principal.kind === 'user' || c.principal.id === 'jarvis' ? { finance } : {}) }; } }),

    // ── Incidencias ──
    defineTool({ ...read('incidents'), agentOnly: true, name: 'incidents.list', description: 'Averías e incidencias de la casa.', parameters: z.object({ onlyOpen: z.boolean().default(true) }).strict(), returns: 'Lista de incidencias.', execute: (a) => store.incidents({ open: a.onlyOpen }) }),
    defineTool({ ...write('incidents'), agentOnly: true, name: 'incidents.save', description: 'Registra una avería o incidencia, o actualiza una existente (con id): estado, notas, coste real.',
      parameters: z.object({ id: id.optional(), title: name.optional(), description: text.optional(), room: name.nullable().optional(), asset: name.nullable().optional(), severity: z.enum(['low', 'normal', 'high']).optional(), status: z.enum(['open', 'in_progress', 'resolved']).optional(), notes: text.optional(), cost: euros.nullable().optional() }).strict(),
      returns: 'La incidencia.', execute: ({ cost, ...a }, c) => { const r = store.saveIncident({ ...a, ...(cost === undefined ? {} : { costCents: cost === null ? null : cents(cost) }) }); store.log(who(c.principal), 'incidents.save', `${r.title} (${r.status})`); return r; } }),

    // ── Mantenimiento ──
    defineTool({ ...read('maintenance'), agentOnly: true, name: 'maintenance.list', description: 'Calendario de limpieza, revisiones y reparaciones, con la próxima fecha y la última vez.', parameters: z.object({}).strict(), returns: 'Lista ordenada por fecha.', execute: () => store.maintenance() }),
    defineTool({ ...write('maintenance'), agentOnly: true, name: 'maintenance.save', description: 'Crea o cambia un mantenimiento (con id). everyDays lo repite.',
      parameters: z.object({ id: id.optional(), title: name.optional(), kind: z.enum(['cleaning', 'review', 'repair']).optional(), asset: name.nullable().optional(), room: name.nullable().optional(), everyDays: z.number().int().min(1).max(3650).nullable().optional(), nextDue: HomeDate.nullable().optional(), notes: text.optional() }).strict(),
      returns: 'El mantenimiento.', execute: (a, c) => { const r = store.saveMaintenance(a); store.log(who(c.principal), 'maintenance.save', r.title); return r; } }),
    defineTool({ ...write('maintenance'), agentOnly: true, name: 'maintenance.done', description: 'Marca un mantenimiento como hecho y calcula la próxima fecha.', parameters: z.object({ id, on: HomeDate.optional() }).strict(), returns: 'El mantenimiento actualizado.',
      execute: (a, c) => { const r = store.doneMaintenance(a.id, a.on); store.log(who(c.principal), 'maintenance.done', r.title); return r; } }),
    defineTool({ ...remove('maintenance'), userOnly: true, name: 'maintenance.delete', description: 'Borra un mantenimiento.', parameters: z.object({ id }).strict(), returns: 'Confirmación.', execute: (a, c) => ok(store.deleteMaintenance(a.id), () => store.log(who(c.principal), 'maintenance.delete')) }),

    // ── Despensa ──
    defineTool({ ...read('pantry'), name: 'pantry.list', description: 'Inventario de la despensa. filter: low (por debajo del mínimo) o expiring (caduca en 5 días).', parameters: z.object({ filter: z.enum(['all', 'low', 'expiring']).default('all') }).strict(), returns: 'Productos con cantidad, mínimo y caducidad.',
      execute: (a) => (a.filter === 'low' ? store.low() : a.filter === 'expiring' ? store.expiring() : store.pantry()) }),
    defineTool({ ...write('pantry'), name: 'pantry.set', description: 'Guarda lo que hay de un producto: quantity fija la cantidad, delta suma o resta.',
      parameters: z.object({ name, quantity: qty.optional(), delta: z.number().min(-100_000).max(100_000).optional(), unit: unit.optional(), category: name.optional(), minQuantity: qty.nullable().optional(), expiresOn: HomeDate.nullable().optional() }).strict().refine((a) => a.quantity === undefined || a.delta === undefined, 'Usa quantity o delta, no los dos'),
      returns: 'El producto.', execute: (a, c) => { const r = store.setProduct(a); store.log(who(c.principal), 'pantry.set', `${r.name}: ${r.quantity} ${r.unit}`); return r; } }),
    defineTool({ ...remove('pantry'), userOnly: true, name: 'pantry.delete', description: 'Quita un producto del inventario.', parameters: z.object({ id }).strict(), returns: 'Confirmación.', execute: (a, c) => ok(store.deleteProduct(a.id), () => store.log(who(c.principal), 'pantry.delete')) }),

    // ── Compra ──
    defineTool({ ...read('shopping'), name: 'shopping.list', description: 'Lista de la compra pendiente, o el historial de lo comprado.', parameters: z.object({ status: z.enum(['pending', 'bought']).default('pending') }).strict(), returns: 'Productos por categoría.', execute: (a) => store.shopping(a.status) }),
    defineTool({ ...write('shopping'), name: 'shopping.add', description: 'Añade productos a la lista de la compra (no compra nada).',
      parameters: z.object({ items: z.array(z.object({ name, quantity: z.number().positive().max(100_000).optional(), unit: unit.optional(), category: name.optional(), store: name.optional() }).strict()).min(1).max(60) }).strict(),
      returns: 'Productos añadidos o actualizados.', execute: (a, c) => { const r = a.items.map((i) => store.addShopping(who(c.principal), i)); store.log(who(c.principal), 'shopping.add', r.map((x) => x.name).join(', ')); return r; } }),
    defineTool({ ...write('shopping'), name: 'shopping.update', description: 'Cambia un producto de la lista: cantidad, tienda o estado. «bought» solo cuando una persona dice que ya lo ha comprado; entra en la despensa y guarda el precio pagado.',
      parameters: z.object({ id, status: z.enum(['pending', 'bought', 'removed']).optional(), quantity: z.number().positive().max(100_000).optional(), unit: unit.optional(), store: name.nullable().optional(), category: name.optional(), price: euros.nullable().optional() }).strict(),
      returns: 'El producto.', execute: ({ id: x, price, ...a }, c) => { const r = store.updateShopping(x, { ...a, ...(price === undefined ? {} : { priceCents: price === null ? null : cents(price) }) }); store.log(who(c.principal), 'shopping.update', `${r.name}: ${r.status}`); return r; } }),
    defineTool({ ...write('shopping'), agentOnly: true, name: 'shopping.from_menu', description: 'Calcula lo que falta para el menú guardado (ingredientes menos despensa, más lo que está bajo mínimos) y lo añade a la lista. Repetirlo no duplica.',
      parameters: z.object({ from: HomeDate.optional(), days: z.number().int().min(1).max(14).default(7), onlyCalculate: z.boolean().default(false) }).strict(), permissions: ['home.write.shopping', 'home.read.menu', 'home.read.pantry'],
      returns: 'Lo que falta y los platos sin receta (no se puede calcular qué necesitan).',
      execute: (a, c) => { const from = a.from ?? store.today(); const r = missingFor(store, store.menu(from, addDays(from, a.days - 1))); if (!a.onlyCalculate && r.missing.length) { for (const m of r.missing) store.addShopping(who(c.principal), m, 'max'); store.log(who(c.principal), 'shopping.from_menu', `${r.missing.length} productos`); } return { ...r, added: !a.onlyCalculate }; } }),
    defineTool({ ...read('shopping'), agentOnly: true, name: 'shopping.estimate', description: 'Presupuesto estimado de la lista pendiente con los precios registrados. Dice qué productos no tienen precio.', parameters: z.object({}).strict(), returns: 'Total estimado en euros, detalle y productos sin precio.',
      execute: () => { const list = store.shopping('pending'); const e = store.estimate(list); return { pending: list.length, estimatedTotal: eur(e.totalCents), complete: list.length > 0 && !e.withoutPrice.length, items: e.items.map(({ cents: x, ...i }) => ({ ...i, price: eur(x) })), withoutPrice: e.withoutPrice, nature: 'estimación con precios registrados por el usuario' }; } }),
    defineTool({ ...write('shopping'), agentOnly: true, name: 'prices.record', description: 'Guarda un precio u oferta que el usuario ha visto. Nunca precios supuestos.',
      parameters: z.object({ product: name, store: name, price: euros, quantity: z.number().positive().max(100_000).default(1), unit: unit.default('ud'), offer: z.boolean().default(false), seenOn: HomeDate.optional() }).strict(),
      returns: 'El precio guardado.', execute: ({ price, ...a }, c) => { const r = store.recordPrice({ ...a, priceCents: cents(price) }); store.log(who(c.principal), 'prices.record', `${r.product} · ${r.store}`); return r; } }),
    defineTool({ ...read('shopping'), agentOnly: true, name: 'prices.compare', description: 'Compara el último precio registrado de un producto en cada tienda, por kilo, litro o unidad.', parameters: z.object({ product: name }).strict(), returns: 'Precios ordenados; vacío si no hay ninguno registrado.', execute: (a) => store.comparePrices(a.product) }),

    // ── Cocina ──
    defineTool({ ...read('menu'), agentOnly: true, name: 'recipes.list', description: 'Recetas guardadas, con filtro por texto o por lo que haya en casa.', parameters: z.object({ query: z.string().max(100).optional(), limit: z.number().int().min(1).max(50).default(30) }).strict(), returns: 'Id, título, raciones, minutos, etiquetas, alérgenos y si es compatible con las alergias de casa.',
      execute: (a) => store.recipes().filter((r) => !a.query || `${r.title} ${r.tags.join(' ')} ${r.ingredients.map((i) => i.name).join(' ')}`.toLowerCase().includes(a.query.toLowerCase())).slice(0, a.limit).map((r) => ({ id: r.id, title: r.title, servings: r.servings, minutes: r.minutes, tags: r.tags, allergens: r.allergens ?? 'sin declarar', compatible: !store.unsafe(r).length })) }),
    defineTool({ ...read('menu'), agentOnly: true, name: 'recipes.get', description: 'Una receta completa, con ingredientes ajustados a los comensales y los pasos.', parameters: z.object({ id, servings: z.number().int().min(1).max(50).optional() }).strict(), returns: 'La receta.',
      execute: (a) => { const r = store.recipe(a.id); const n = a.servings ?? r.servings; return { ...r, servings: n, ingredients: r.ingredients.map((i) => ({ ...i, quantity: Math.round(((i.quantity * n) / r.servings) * 100) / 100 })), compatible: !store.unsafe(r).length }; } }),
    defineTool({ ...write('menu'), agentOnly: true, name: 'recipes.save', description: 'Guarda una receta (o la cambia, con id). Declara siempre los alérgenos; lista vacía si no lleva ninguno.',
      parameters: z.object({ id: id.optional(), title: name, servings: z.number().int().min(1).max(50), minutes: z.number().int().min(1).max(2000).nullable().optional(), ingredients: z.array(z.object({ name, quantity: z.number().positive().max(100_000), unit }).strict()).min(1).max(60), steps: z.array(z.string().trim().min(1).max(1000)).min(1).max(40), tags: z.array(name).max(12).optional().describe('desayuno, comida, merienda, cena, rápida…'), allergens: z.array(name).max(20).nullable().optional() }).strict(),
      returns: 'La receta y si es compatible con las alergias de casa.', execute: (a, c) => { const r = store.saveRecipe({ ...a, source: who(c.principal) }); store.log(who(c.principal), 'menu.recipe', r.title); return { ...r, compatible: !store.unsafe(r).length }; } }),
    defineTool({ ...remove('menu'), userOnly: true, name: 'recipes.delete', description: 'Borra una receta.', parameters: z.object({ id }).strict(), returns: 'Confirmación.', execute: (a, c) => ok(store.deleteRecipe(a.id), () => store.log(who(c.principal), 'menu.recipe_delete')) }),
    defineTool({ ...read('menu'), name: 'menu.get', description: 'Menú guardado entre dos fechas (por defecto, 7 días desde hoy).', parameters: z.object({ from: HomeDate.optional(), to: HomeDate.optional() }).strict(), returns: 'Platos por día y comida.', execute: (a) => store.menu(a.from, a.to) }),
    defineTool({ ...read('menu'), agentOnly: true, name: 'menu.suggest', description: 'Propone un menú con las recetas guardadas: respeta alergias, aprovecha lo que caduca y lo que hay en casa, y no repite. No lo guarda.', permissions: ['home.read.menu', 'home.read.pantry'],
      parameters: z.object({ from: HomeDate.optional(), days: z.number().int().min(1).max(14).default(7), meals: z.array(HomeMeal).min(1).default(['lunch', 'dinner']), servings: z.number().int().min(1).max(20).optional() }).strict(), returns: 'Propuesta, huecos sin receta y avisos.',
      execute: (a) => suggestMenu(store, { from: a.from ?? store.today(), days: a.days, meals: a.meals, servings: a.servings ?? servings() }) }),
    defineTool({ ...write('menu'), agentOnly: true, name: 'menu.set', description: 'Guarda platos en el menú. Rechaza los incompatibles con las alergias registradas.',
      parameters: z.object({ entries: z.array(z.object({ date: HomeDate, meal: HomeMeal, recipeId: id.nullable().default(null), title: name, servings: z.number().int().min(1).max(20).optional() }).strict()).min(1).max(56) }).strict(), returns: 'Platos guardados.',
      execute: (a, c) => { const r = store.setMenu(a.entries, servings()); store.log(who(c.principal), 'menu.set', `${r.length} platos`); return r; } }),
    defineTool({ ...write('menu'), agentOnly: true, name: 'menu.clear', description: 'Quita un plato del menú.', parameters: z.object({ date: HomeDate, meal: HomeMeal }).strict(), returns: 'Confirmación.', execute: (a, c) => ok(store.clearMenu(a.date, a.meal), () => store.log(who(c.principal), 'menu.clear', a.date)) }),

    // ── Familia ──
    defineTool({ ...read('members'), name: 'members.list', description: 'Personas de la casa, con lo que cada una comparte.', parameters: z.object({}).strict(), returns: 'Miembros; lo no compartido aparece como tal.', execute: (_a, c) => store.members().map((m) => memberView(m, c.principal)) }),
    defineTool({ ...write('members'), userOnly: true, name: 'members.save', description: 'Añade o cambia una persona de la casa y lo que comparte. Cambiar una ficha existente requiere el PIN de un adulto.', adult: (a: { id?: string }) => !!a.id,
      parameters: z.object({ id: id.optional(), name: name.optional(), role: z.enum(['adult', 'minor']).optional(), birthday: z.string().regex(/^\d{2}-\d{2}$/).nullable().optional(), allergies: z.array(name).max(20).optional(), dislikes: z.array(name).max(30).optional(), preferences: z.array(name).max(30).optional(), shareDiet: z.boolean().optional(), shareBirthday: z.boolean().optional(), shareAgenda: z.boolean().optional() }).strict(),
      returns: 'La ficha.', execute: (a, c) => { const r = store.saveMember(a); store.log(who(c.principal), 'members.save'); return r; } }),
    defineTool({ ...remove('members'), userOnly: true, name: 'members.delete', description: 'Borra la ficha de una persona.', adult: () => true, parameters: z.object({ id }).strict(), returns: 'Confirmación.', execute: (a, c) => ok(store.deleteMember(a.id), () => store.log(who(c.principal), 'members.delete')) }),
    defineTool({ ...read('events'), name: 'events.list', description: 'Agenda familiar guardada en JARVIS (por defecto, 30 días). Lo privado aparece como «Ocupado».', parameters: z.object({ from: HomeDate.optional(), to: HomeDate.optional() }).strict(), returns: 'Eventos.',
      execute: (a, c) => { const m = store.members(); return store.events(a.from, a.to).map((e) => eventView(e, m, c.principal)); } }),
    defineTool({ ...write('events'), name: 'events.save', description: 'Crea o cambia un evento, cumpleaños, actividad o recordatorio de la familia. remindMinutes avisa con antelación (sin hora, se toma las 9:00).',
      parameters: z.object({ id: id.optional(), title: name.optional(), date: HomeDate.optional(), time: time.nullable().optional(), kind: z.enum(['event', 'birthday', 'reminder', 'activity', 'commitment']).optional(), place: name.nullable().optional(), memberIds: z.array(id).max(20).optional(), private: z.boolean().optional(), remindMinutes: z.number().int().min(0).max(20_160).nullable().optional() }).strict(),
      returns: 'El evento.', execute: (a, c) => { if (a.id && c.principal.kind !== 'user' && eventView(store.event(a.id), store.members(), c.principal).title !== store.event(a.id).title) throw new Error('Ese evento es privado: solo se cambia desde la interfaz'); const r = store.saveEvent(a); store.log(who(c.principal), 'events.save', r.private ? 'privado' : r.title); return r; } }),
    defineTool({ ...remove('events'), name: 'events.delete', description: 'Borra un evento de la agenda familiar.', parameters: z.object({ id }).strict(), returns: 'Confirmación.', execute: (a, c) => ok(store.deleteEvent(a.id), () => store.log(who(c.principal), 'events.delete')) }),

    // ── Cuentas ──
    defineTool({ ...read('expenses'), agentOnly: true, name: 'expenses.list', description: 'Gastos y facturas registrados de un mes, o las facturas pendientes.', parameters: z.object({ month: month.optional(), unpaid: z.boolean().default(false) }).strict(), returns: 'Lista en euros.', execute: (a) => store.expenses(a).map(({ amountCents, ...e }) => ({ ...e, amount: eur(amountCents) })) }),
    defineTool({ ...read('expenses'), name: 'expenses.summary', description: 'Informe del mes: total, por categorías, comparación con el mes anterior, presupuestos y facturas por pagar.', parameters: z.object({ month: month.optional() }).strict(), returns: 'Cifras exactas en euros de lo registrado.',
      execute: (a) => { const s = store.summary(a.month); return { month: s.month, total: eur(s.totalCents), previousMonth: s.previousMonth, previousTotal: eur(s.previousTotalCents), budget: s.budgetCents === null ? null : eur(s.budgetCents), byCategory: s.byCategory.map((x) => ({ category: x.category, amount: eur(x.cents), previous: eur(x.previousCents), budget: x.budgetCents === null ? null : eur(x.budgetCents), overBudget: x.budgetCents !== null && x.cents > x.budgetCents })), byMonth: s.byMonth.map((x) => ({ month: x.month, total: eur(x.cents) })), unpaid: s.unpaid.map((e) => ({ merchant: e.merchant, category: e.category, amount: eur(e.amountCents), dueOn: e.dueOn })) }; } }),
    defineTool({ ...write('expenses'), name: 'expenses.save', description: 'Registra un gasto o una factura, o lo cambia (con id). Solo apunta: no paga nada.',
      parameters: z.object({ id: id.optional(), amount: euros.optional(), date: HomeDate.optional(), category: name.optional(), merchant: name.nullable().optional(), note: z.string().max(300).optional(), kind: z.enum(['expense', 'invoice']).optional(), dueOn: HomeDate.nullable().optional(), paid: z.boolean().optional() }).strict(),
      returns: 'El gasto.', execute: ({ amount, ...a }, c) => { const r = store.saveExpense({ ...a, ...(amount === undefined ? {} : { amountCents: cents(amount) }) }); store.log(who(c.principal), 'expenses.save', r.category); return { ...r, amount: eur(r.amountCents) }; } }),
    defineTool({ ...remove('expenses'), userOnly: true, name: 'expenses.delete', description: 'Borra un gasto registrado.', parameters: z.object({ id }).strict(), returns: 'Confirmación.', execute: (a, c) => ok(store.deleteExpense(a.id), () => store.log(who(c.principal), 'expenses.delete')) }),
    defineTool({ ...write('expenses'), agentOnly: true, name: 'budgets.set', description: 'Fija el límite mensual de una categoría («total» para el mes completo); null lo quita.', risk: 'medium', parameters: z.object({ category: name, amount: euros.nullable() }).strict(), returns: 'Presupuestos en euros.',
      execute: (a, c) => { store.setBudget(a.category, a.amount === null ? null : cents(a.amount)); store.log(who(c.principal), 'expenses.budget', a.category); return Object.fromEntries(Object.entries(store.budgets()).map(([k, v]) => [k, eur(v)])); } }),
  ] as unknown[]) as ToolDefinition[];
}

function ok(done: boolean, log: () => void) {
  if (!done) throw new Error('No existe');
  log();
  return { deleted: true };
}
