import { describe, expect, it } from 'vitest';
import { AGENTS, PF_MAIN, allowsTool, divisionOf } from '../src/agents/definitions';
import { classifyDivision } from '../src/agents/division';
import { looksLikeSecret } from '../src/security/secrets';
import { HomeStore } from '../src/home/store';
import { missingFor, suggestMenu } from '../src/home/planner';
import { conflictsWith, productKey, toBase } from '../src/home/text';
import { openDatabase } from '../src/storage/db';
import { PIN, USER, agent, jarvis } from './home-helpers';

const store = (now = '2026-12-23T10:00:00Z') => { const clock = { t: now }; const db = openDatabase(':memory:'); return { clock, db, s: new HomeStore(db, () => 'Europe/Madrid', undefined, () => new Date(clock.t)) }; };
const ing = (name: string, quantity: number, unit: string) => ({ name, quantity, unit });

describe('Jarvis Home: agentes y enrutamiento', () => {
  it('ocho agentes PF y ocho del hogar, sin solaparse', () => {
    expect(PF_MAIN).toHaveLength(8);
    const home = AGENTS.filter((a) => a.division === 'home');
    expect(home).toHaveLength(8);
    expect(PF_MAIN.every((id) => divisionOf(id) === 'pf')).toBe(true);
    expect(divisionOf('supervisor')).toBe('core');
    const compras = home.find((a) => a.id === 'compras')!;
    expect(allowsTool(compras, 'shopping.add')).toBe(true);
    expect(allowsTool(compras, 'expenses.list')).toBe(false);
    expect(allowsTool(compras, 'tasks.create')).toBe(true);
  });
  it.each([
    ['organiza las compras y comidas de esta semana', 'home'], ['¿Qué hay para cenar?', 'home'], ['La lavadora tiene una avería', 'home'], ['apunta el cumpleaños de mi madre', 'home'],
    ['prepara una propuesta comercial para un cliente', 'pf'], ['revisa el código del repositorio de GitHub', 'pf'], ['¿qué oportunidades hay en el mercado?', 'pf'],
    ['prepara el informe del cliente y la lista de la compra', 'both'], ['jarvis home: organiza la semana', 'home'], ['hola, ¿qué tal?', 'general'],
  ])('«%s» → %s', (m, d) => expect(classifyDivision(m)).toBe(d));
  it('plan de ruta: sin activar es el de siempre; activo elige agentes del hogar', async () => {
    const { j } = await jarvis(undefined, { active: false });
    const m = 'Haz el menú y la lista de la compra';
    const enabled = AGENTS.map((a) => a.id);
    expect(j.ai.routePlan(m, enabled).team.some((a) => divisionOf(a) === 'home')).toBe(false);
    expect(j.ai.routePlan(m, enabled, true)).toMatchObject({ division: 'home', agent: 'cocina', team: ['cocina', 'compras'] });
    await j.stop();
  });
});

describe('Jarvis Home: activación, PIN y permisos', () => {
  it('desactivado: agentes sin disponibilidad y herramientas no ofrecidas; activarlo exige PIN; desactivarlo retira permisos', async () => {
    const { j } = await jarvis(undefined, { active: false });
    expect(j.tools.describe().some((t) => t.name === 'home.overview')).toBe(false);
    expect(j.tasks.agents().find((a) => a.id === 'cocina')).toMatchObject({ status: 'needs_setup', division: 'home', main: true });
    expect((await j.tools.invoke(USER, 'home.overview', {})).status).toBe('error');
    const before = j.permissions.listGrants().length;
    expect(() => j.home.configure(USER, { active: true })).toThrow(/PIN/);
    j.home.setPin(USER, PIN);
    j.home.configure(USER, { active: true });
    expect(j.tools.describe().some((t) => t.name === 'home.overview')).toBe(true);
    expect(j.tasks.agents().find((a) => a.id === 'cocina')!.status).not.toBe('needs_setup');
    expect(j.permissions.listGrants().length).toBeGreaterThan(before);
    j.home.configure(USER, { active: false });
    expect(j.permissions.listGrants()).toHaveLength(before);
    await j.stop();
  });
  it('PIN: rechaza fáciles, no se guarda en claro, bloquea a los cinco fallos', async () => {
    const { j } = await jarvis();
    for (const p of ['1111', '1234', '98765', 'abcd', '12']) expect(() => j.home.setPin(USER, p, PIN)).toThrow();
    expect(() => j.home.setPin(USER, '5930', '0000')).toThrow(/incorrecto/);
    expect(JSON.stringify(j.db.prepare('SELECT * FROM settings').all())).not.toContain(PIN);
    for (let i = 0; i < 4; i++) expect(() => j.home.verify('9999')).toThrow();
    expect(() => j.home.verify(PIN)).toThrow(/15 minutos/);
    await j.stop();
  });
  it('barrera: ni con «permitir siempre» cruza un agente de división; tampoco usa lo reservado al usuario', async () => {
    const { j, call } = await jarvis();
    j.permissions.grant(USER, agent('analista'), 'home.read.*');
    j.permissions.grant(USER, agent('compras'), 'connector.github.*');
    expect(await j.tools.invoke(agent('analista'), 'shopping.list', {})).toMatchObject({ status: 'denied', reason: expect.stringMatching(/hogar/) });
    const gh = j.connectors.list().find((c) => c.id === 'github')!.operations[0]!.name;
    j.db.prepare("INSERT INTO settings (key, value) VALUES ('connector.github', '{\"__enabled\":\"true\"}')").run();
    expect(await j.tools.invoke(agent('compras'), gh, {})).toMatchObject({ status: 'denied', reason: expect.stringMatching(/empresa/) });
    expect(await j.tools.invoke(agent('familia'), 'members.save', { name: 'X' })).toMatchObject({ status: 'denied' });
    expect(await call(agent('compras'), 'shopping.list')).toEqual([]);
    // Fuera de sus permisos: no tiene concesión sobre las cuentas.
    expect((await j.tools.invoke(agent('compras'), 'expenses.summary', {})).status).not.toBe('ok');
    // La auditoría de lo doméstico guarda los campos, no el contenido.
    await call(USER, 'shopping.add', { items: [{ name: 'Producto secretísimo' }] });
    expect(JSON.stringify(j.audit.list({ limit: 100 }))).not.toContain('secretísimo');
    await j.stop();
  });
  it('acción de adulto: sin PIN no se aprueba y sigue pendiente; con PIN se ejecuta', async () => {
    const { j, call } = await jarvis();
    const m = (await call(USER, 'members.save', { name: 'Ana', role: 'minor' })) as { id: string };
    const r = await j.tools.invoke(USER, 'members.save', { id: m.id, role: 'adult' });
    if (r.status !== 'pending_approval') throw new Error(r.status);
    expect(j.tools.getApproval(r.approvalId)).toMatchObject({ requiresAdult: true });
    await expect(j.tools.resolveApproval(USER, r.approvalId, 'approved')).rejects.toThrow(/PIN/);
    await expect(j.tools.resolveApproval(USER, r.approvalId, 'approved', '0000')).rejects.toThrow(/incorrecto/);
    expect(j.homeStore.members()[0]!.role).toBe('minor');
    expect((await j.tools.resolveApproval(USER, r.approvalId, 'approved', PIN)).status).toBe('ok');
    expect(j.homeStore.members()[0]!.role).toBe('adult');
    await j.stop();
  });
  it('privacidad familiar: los agentes solo ven lo compartido y lo privado sale como «Ocupado»', async () => {
    const { j, call } = await jarvis();
    const m = (await call(USER, 'members.save', { name: 'Leo', allergies: ['cacahuete'], birthday: '05-02' })) as { id: string };
    const seen = JSON.stringify(await call(agent('familia'), 'members.list'));
    expect(seen).toContain('Leo');
    expect(seen).not.toMatch(/cacahuete|05-02/);
    const day = j.homeStore.today();
    await call(USER, 'events.save', { title: 'Médico', date: day, time: '17:00', place: 'Clínica', private: true });
    const own = (await call(USER, 'events.save', { title: 'Terapia', date: day, memberIds: [m.id] })) as { id: string };
    for (const out of [await call(agent('familia'), 'events.list'), await call(agent('asistente_personal'), 'home.overview')]) {
      expect(JSON.stringify(out)).toContain('Ocupado');
      expect(JSON.stringify(out)).not.toMatch(/Médico|Clínica|Terapia/);
    }
    expect(await j.tools.invoke(agent('familia'), 'events.save', { id: own.id, date: day })).toMatchObject({ status: 'error' });
    expect(JSON.stringify(await call(USER, 'events.list'))).toContain('Médico');
    // El resumen no enseña las cuentas a quien no tiene permiso.
    expect(await call(agent('asistente_personal'), 'home.overview')).not.toHaveProperty('finance');
    await j.stop();
  });
});

describe('Jarvis Home: memoria', () => {
  it('espacios separados y sin claves', async () => {
    const { j, call } = await jarvis();
    for (const [space, title] of [['home', 'Casa verde'], ['pf', 'Empresa verde'], ['general', 'Común verde']] as const) j.memory.create(USER, { category: 'long_term', title, content: 'verde', space }, { source: 'usuario', status: 'confirmed' });
    j.permissions.grant(USER, agent('hogar'), 'memory.read');
    j.permissions.grant(USER, agent('analista'), 'memory.read');
    j.permissions.grant(USER, agent('hogar'), 'memory.write');
    const titles = async (id: string, a = {}) => ((await call(agent(id), 'memory.search', { query: 'verde', ...a })) as { title: string }[]).map((x) => x.title).sort();
    expect(await titles('hogar')).toEqual(['Casa verde', 'Común verde']);
    expect(await titles('analista')).toEqual(['Común verde', 'Empresa verde']);
    expect((await j.tools.invoke(agent('analista'), 'memory.search', { query: 'verde', space: 'home' })).status).toBe('error');
    const s = (await call(agent('hogar'), 'memory.save', { category: 'long_term', title: 'Basura', content: 'Se saca los lunes', space: 'pf' })) as { id: string };
    expect(j.memory.get(s.id)!.space).toBe('home');
    expect(() => j.memory.create(USER, { category: 'long_term', title: 'wifi', content: 'La contraseña del wifi es Casa1234' }, { source: 'usuario', status: 'confirmed' })).toThrow(/contraseñas/);
    await j.stop();
  });
  it.each([['contraseña: hunter22', true], ['mi PIN es 4827', true], ['sk-ant-api03-abcdefghijklmnop', true], ['La clave del éxito es la constancia', false], ['Cambiar la contraseña del router el lunes', false], ['Leche, 2 litros', false]])('«%s» → %s', (t, v) => expect(looksLikeSecret(t)).toBe(v));
});

describe('Jarvis Home: despensa, compra y cocina', () => {
  it('texto: plurales, tildes, unidades y alérgenos', () => {
    expect(productKey('Tomates')).toBe(productKey('tomate'));
    expect(productKey('Limones')).toBe(productKey('limón'));
    expect(productKey('Aceite de oliva')).toBe(productKey('aceites oliva'));
    expect(toBase(1.5, 'kg')).toEqual({ value: 1500, unit: 'g' });
    expect(toBase(1, 'pizca')).toBeNull();
    const r = (title: string, items: string[], allergens: string[] | null = null) => ({ title, allergens, ingredients: items.map((name) => ({ name })) });
    expect(conflictsWith('gluten', r('Pasta', ['Macarrones']))).toBe(true);
    expect(conflictsWith('lactosa', r('Arroz', ['Leche entera']))).toBe(true);
    expect(conflictsWith('frutos secos', r('Tarta', ['Nueces']))).toBe(true);
    expect(conflictsWith('huevos', r('Ensalada', ['Lechuga', 'Tomate']))).toBe(false);
    expect(conflictsWith('gluten', r('Tarta', ['Harina sin gluten']))).toBe(false);
    expect(conflictsWith('gluten', r('Panecillos', ['Pan sin gluten', 'Cerveza']))).toBe(true);
    expect(conflictsWith('sulfitos', r('Guiso', ['Vino'], ['Sulfitos']))).toBe(true);
  });
  it('despensa: suma en otra unidad, no mezcla las incomparables; mínimos y caducidad', () => {
    const { s } = store();
    s.setProduct({ name: 'Arroz', quantity: 1, unit: 'kg', minQuantity: 0.5 });
    expect(s.setProduct({ name: 'arroz', delta: -600, unit: 'g' })).toMatchObject({ quantity: 0.4, unit: 'kg' });
    expect(() => s.setProduct({ name: 'Arroz', delta: 1, unit: 'ud' })).toThrow(/combinar/);
    s.setProduct({ name: 'Yogur', quantity: 4, expiresOn: '2026-12-25' });
    s.setProduct({ name: 'Miel', quantity: 1, expiresOn: '2027-12-25' });
    expect(s.expiring().map((p) => p.name)).toEqual(['Yogur']);
    expect(s.pantry()).toHaveLength(3);
  });
  it('mínimo guardado en otra unidad se convierte con la cantidad', () => {
    const { s } = store();
    s.setProduct({ name: 'Arroz', quantity: 1, unit: 'kg', minQuantity: 0.5 });
    s.setProduct({ name: 'Arroz', delta: -100, unit: 'g' });
    expect(s.low()).toEqual([]); // quedan 900 g y el mínimo son 500 g
    s.setProduct({ name: 'Arroz', delta: -600, unit: 'g' });
    expect(s.low().map((p) => p.name)).toEqual(['Arroz']);
    expect(s.setProduct({ name: 'Arroz', quantity: 800, unit: 'g' })).toMatchObject({ unit: 'g', minQuantity: 500 });
  });
  it('comprar entra en la despensa y guarda el precio; deshacerlo lo retira', () => {
    const { s } = store();
    const i = s.addShopping('usuario', { name: 'Leche', quantity: 1, unit: 'l' });
    expect(s.addShopping('usuario', { name: 'leche', quantity: 500, unit: 'ml' })).toMatchObject({ id: i.id, quantity: 1.5, unit: 'l' });
    s.updateShopping(i.id, { status: 'bought', store: 'Mercado', priceCents: 180 });
    expect(s.pantry()[0]).toMatchObject({ name: 'Leche', quantity: 1.5 });
    expect(s.prices('leche')).toHaveLength(1);
    s.updateShopping(i.id, { status: 'pending' });
    expect(s.pantry()[0]!.quantity).toBe(0);
  });
  it('precios y presupuesto: envases enteros, sin inventar los que faltan ni usar los caducados', () => {
    const { s } = store();
    s.recordPrice({ product: 'Arroz', store: 'A', priceCents: 150, quantity: 1, unit: 'kg' });
    s.recordPrice({ product: 'Arroz', store: 'B', priceCents: 80, quantity: 500, unit: 'g' });
    s.recordPrice({ product: 'Sal', store: 'A', priceCents: 40, seenOn: '2026-01-01' });
    expect(s.comparePrices('arroz').map((p) => [p.store, p.perUnit!.cents])).toEqual([['A', 150], ['B', 160]]);
    const e = s.estimate([ing('Arroz', 1.2, 'kg'), ing('Sal', 1, 'ud'), ing('Azafrán', 1, 'ud')]);
    expect(e.totalCents).toBe(240); // 3 bolsas de 500 g (2,40) ganan a 2 de 1 kg (3,00)
    expect(e.withoutPrice).toEqual(['Sal', 'Azafrán']);
  });
  it('menú: respeta alergias aunque no se compartan, aprovecha lo que caduca, no repite más de dos veces', () => {
    const { s } = store();
    s.saveMember({ name: 'Leo', allergies: ['huevo'], shareDiet: false });
    const base = { servings: 2, steps: ['x'], source: 'usuario' };
    s.saveRecipe({ ...base, title: 'Tortilla', ingredients: [ing('Huevos', 4, 'ud')], allergens: ['huevo'] });
    const sopa = s.saveRecipe({ ...base, title: 'Sopa', ingredients: [ing('Calabacín', 1, 'ud')], allergens: [] });
    s.saveRecipe({ ...base, title: 'Arroz', ingredients: [ing('Arroz', 200, 'g')] });
    s.setProduct({ name: 'Calabacines', quantity: 1, expiresOn: '2026-12-26' });
    const r = suggestMenu(s, { from: '2026-12-23', days: 3, meals: ['lunch', 'dinner'], servings: 2 });
    expect(r.menu[0]).toMatchObject({ title: 'Sopa', recipeId: sopa.id });
    expect(r.menu.map((m) => m.title)).not.toContain('Tortilla');
    expect(r.menu).toHaveLength(4);
    expect(r.gaps).toHaveLength(2);
    expect(r.menu.find((m) => m.title === 'Arroz')!.unverified).toBe(true);
    expect(JSON.stringify(r)).not.toContain('Leo');
    expect(() => s.setMenu([{ date: '2026-12-23', meal: 'dinner', recipeId: null, title: 'Tortilla de patatas' }], 2)).toThrow(/alergias/);
  });
  it('lista desde el menú: escala por comensales, resta la despensa y añade mínimos', () => {
    const { s } = store();
    const r = s.saveRecipe({ title: 'Lentejas', servings: 4, ingredients: [ing('Lentejas', 400, 'g'), ing('Zanahoria', 2, 'ud'), ing('Pimentón', 1, 'pizca')], steps: ['x'], source: 'usuario' });
    s.setProduct({ name: 'Lenteja', quantity: 0.15, unit: 'kg' });
    s.setProduct({ name: 'Café', quantity: 0, minQuantity: 1 });
    const m = missingFor(s, s.setMenu([{ date: '2026-12-23', meal: 'lunch', recipeId: r.id, title: 'x' }, { date: '2026-12-24', meal: 'lunch', recipeId: null, title: 'Fuera' }], 2));
    expect(m.missing).toEqual([expect.objectContaining({ name: 'Lentejas', quantity: 50, unit: 'g' }), expect.objectContaining({ name: 'Zanahoria', quantity: 1 }), expect.objectContaining({ name: 'Pimentón' }), expect.objectContaining({ name: 'Café', quantity: 1 })]);
    expect(m.withoutRecipe).toEqual(['Fuera']);
  });
});

describe('Jarvis Home: mantenimiento, cuentas y avisos', () => {
  it('mantenimiento periódico y gastos por meses en céntimos', () => {
    const { s } = store();
    const m = s.saveMaintenance({ title: 'Filtro', everyDays: 90, nextDue: '2026-12-20' });
    expect(s.doneMaintenance(m.id)).toMatchObject({ lastDone: '2026-12-23', nextDue: '2027-03-23' });
    s.saveExpense({ amountCents: 1010, category: 'Comida' });
    s.saveExpense({ amountCents: 2020, category: 'Comida', date: '2026-11-30' });
    s.saveExpense({ amountCents: 5000, category: 'Luz', kind: 'invoice', dueOn: '2026-12-25' });
    s.setBudget('Comida', 900);
    const f = s.summary();
    expect(f).toMatchObject({ month: '2026-12', totalCents: 6010, previousMonth: '2026-11', previousTotalCents: 2020 });
    expect(f.byCategory.find((c) => c.category === 'Comida')).toEqual({ category: 'Comida', cents: 1010, previousCents: 2020, budgetCents: 900 });
    expect(f.unpaid).toHaveLength(1);
    expect(f.byMonth).toHaveLength(6);
    expect(() => s.saveExpense({ amountCents: 0 })).toThrow();
  });
  it('avisa una sola vez y no revela lo privado', () => {
    const { s, clock } = store('2026-12-23T07:30:00Z'); // 8:30 en Madrid
    s.saveEvent({ title: 'Dentista', date: '2026-12-23', time: '09:00', private: true, remindMinutes: 60 });
    s.saveEvent({ title: 'Cena', date: '2026-12-23', time: '21:00', remindMinutes: 30 });
    s.saveMaintenance({ title: 'Filtro', nextDue: '2026-12-23' });
    s.saveMember({ name: 'Eva', birthday: '12-23' });
    expect(s.dueNotices()).toEqual([{ title: 'Recordatorio', body: 'Tienes un evento privado a las 09:00' }]);
    expect(s.dueNotices()).toEqual([]);
    clock.t = '2026-12-23T08:05:00Z';
    expect(s.dueNotices().map((n) => n.title)).toEqual(['Mantenimiento pendiente', 'Cumpleaños']);
    expect(s.dueNotices()).toEqual([]);
    clock.t = '2026-12-23T19:35:00Z';
    expect(s.dueNotices().map((n) => n.title)).toEqual(['Cena']);
  });
});
