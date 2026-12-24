import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import type { ChatEvent, Principal } from '@jarvis/shared';
import { createJarvis, type Jarvis } from '../src/app';
import { loadConfig } from '../src/kernel/config';
import { parseBrain, parseRange, amountOf } from '../src/brain/language';
import { JARVIS_PRINCIPAL } from '../src/ai/engine';
import { buildServer } from '../src/server/http';
import { ScriptedProvider, text, toolCall } from './fakes';
import { tmpDir } from './helpers';

// Todos los datos de estas pruebas son inventados.
const USER: Principal = { kind: 'user', id: 'owner' };
const running: Jarvis[] = [];
afterEach(async () => { for (const j of running.splice(0)) await j.stop().catch(() => undefined); });

async function setup(script: ConstructorParameters<typeof ScriptedProvider>[0] = [], dir = tmpDir(), dbFile = ':memory:') {
  const provider = new ScriptedProvider(script);
  const j = createJarvis(loadConfig({}, { dataDir: dir, logLevel: 'silent' }), { dbFile, providerFactory: () => provider, embedder: null });
  running.push(j);
  await j.start();
  const say = (m: string, channel = 'telegram') => j.converse(m, channel);
  const project = (name: string, state = 'en desarrollo') => j.brain.save(USER, { module: 'project', title: name, entity: name, subcategory: state, content: state, slot: `proyecto:${name.toLowerCase()}` }).item;
  return { j, provider, say, project };
}

describe('Mi cerebro: entender frases normales', () => {
  it.each([
    ['Recuerda que ahora cobro 300 € por una web', { type: 'price', service: 'página web', amount: '300 €' }],
    ['Cobro entre 700 y 900 euros por una app', { type: 'price', service: 'aplicación', amount: '700-900 €' }],
    ['He terminado el proyecto de la panadería', { type: 'project', name: 'panadería', state: 'terminado', explicit: true }],
    ['He conseguido un nuevo cliente', { type: 'client', name: null }],
    ['He conseguido un nuevo cliente: Bar Prueba', { type: 'client', name: 'Bar Prueba' }],
    ['Mi capital ahora es de 1.250 €', { type: 'capital', amount: '1.250 €' }],
    ['Prefiero que los informes sean más cortos', { type: 'preference', text: 'Prefiero que los informes sean más cortos' }],
    ['Guarda esta idea para mi empresa: un bot de reservas', { type: 'idea', business: true, text: 'un bot de reservas' }],
    ['He decidido no trabajar los domingos', { type: 'decision', text: 'no trabajar los domingos' }],
    ['¿Qué te dije sobre Bar Prueba hace dos semanas?', { type: 'ask_about', topic: 'Bar Prueba', soft: false }],
    ['¿Cuáles son todos mis proyectos pendientes?', { type: 'ask_projects', filter: 'open' }],
    ['¿Qué decisiones he tomado este mes?', { type: 'ask_decisions' }],
    ['¿Qué sabes sobre mí?', { type: 'ask_me' }],
    ['¿Cuánto cobro por una web?', { type: 'ask_prices', service: 'página web' }],
    ['He cobrado 120,50 € de Bar Prueba', { type: 'money', kind: 'income', amount: 120.5, concept: 'Bar Prueba' }],
    ['Jarvis, apunta la tarea de llamar a Bar Prueba', { type: 'task', text: 'llamar a Bar Prueba' }],
  ])('%s', (msg, want) => { expect(parseBrain(msg)).toMatchObject(want); });

  it.each(['Hazme una web para una panadería', '¿Qué tiempo hace?', 'Recuérdame mañana llamar a Ana', '¿Puedes recordar lo que hablamos?', 'Guarda el archivo como PDF', 'Recuerda comprar pan', 'Dame 20 negocios que necesiten web', 'Escribe un correo a un cliente nuevo'])('no se mete en: %s', (m) => { expect(parseBrain(m)).toBeNull(); });

  it('fechas e importes', () => {
    const r = parseRange('hace dos semanas', new Date('2030-06-20T12:00:00'))!;
    expect(r.from.toISOString().slice(0, 10) <= '2030-06-05' && r.to.toISOString().slice(0, 10) >= '2030-06-07').toBe(true);
    expect([amountOf('1.500'), amountOf('1.500,50'), amountOf('99.9'), amountOf('200')]).toEqual([1500, 1500.5, 99.9, 200]);
  });
});

describe('Mi cerebro: guardar, cambiar y consultar por conversación', () => {
  it('un precio nuevo pregunta antes de pisar el anterior, y el anterior queda en el histórico', async () => {
    const { j, say, provider } = await setup();
    expect(await say('Recuerda que cobro 100 € por una web')).toMatch(/Guardado/);
    expect(await say('Recuerda que ahora cobro 300 € por una web')).toMatch(/¿Lo cambio/);
    expect(j.brain.bySlot('precio:página-web')?.content ?? j.brain.bySlot('precio:pagina-web')?.content).toMatch(/100/);
    expect(await say('no')).toMatch(/como estaba/);
    await say('Recuerda que ahora cobro 300 € por una web');
    expect(await say('sí')).toMatch(/300/);
    const all = j.brain.list({ module: 'business', lifecycle: 'all' });
    expect(all.map((i) => [i.lifecycle, /\d+/.exec(i.content)![0]]).sort()).toEqual([['active', '300'], ['historic', '100']]);
    expect(await say('¿Cuánto cobro por una web?')).toMatch(/300[\s\S]*Antes:[\s\S]*100/);
    expect(j.brain.detail(all.find((i) => i.lifecycle === 'active')!.id)!.related[0]!.relation).toBe('sustituye a');
    expect(provider.calls).toHaveLength(0); // sin IA
  });

  it('«sí» sin pregunta pendiente no hace nada raro, y la confirmación es de cada conversación', async () => {
    const { j, say } = await setup();
    await say('Mi capital ahora es de 100 €');
    await say('Mi capital ahora es de 500 €');
    await say('sí', 'whatsapp');
    expect(j.brain.bySlot('finanzas:capital')!.content).toContain('100');
    await say('sí');
    expect(j.brain.bySlot('finanzas:capital')!.content).toContain('500');
    expect(await say('¿Cuál es mi capital?')).toMatch(/500[\s\S]*Antes[\s\S]*100/);
  });

  it('proyectos: terminar, avisar si no existe y no confundir «he terminado de comer»', async () => {
    const { j, say, project } = await setup();
    project('Panadería Prueba'); project('Bar Prueba');
    expect(await say('He terminado el proyecto de la panadería')).toMatch(/¿Lo cambio a «terminado»/);
    expect(await say('Sí')).toMatch(/Hecho/);
    expect(await say('¿Cuáles son todos mis proyectos pendientes?')).toBe('Proyectos sin terminar:\n• Bar Prueba — en desarrollo');
    expect(await say('He terminado el proyecto de la luna')).toMatch(/No tengo ningún proyecto/);
    expect(j.brain.list({ module: 'timeline' })[0]!.title).toMatch(/Panadería Prueba: terminado/);
    expect(await say('He terminado de comer')).toMatch(/cerebro no está configurado/); // pasa a la IA (sin clave aquí)
  });

  it('cliente sin nombre queda por aclarar y se completa después', async () => {
    const { j, say } = await setup();
    expect(await say('He conseguido un nuevo cliente')).toMatch(/quién es/);
    expect(j.brain.overview().pending).toBe(1);
    await say('He conseguido un nuevo cliente: Taller Prueba');
    expect(j.brain.list({ module: 'client', lifecycle: 'all' }).map((i) => i.title)).toEqual(['Taller Prueba']);
  });

  it('«qué te dije sobre…»: con fecha, relacionado, y diciendo que no consta', async () => {
    const { j, say, project } = await setup();
    const p = project('Bar Prueba');
    await say('Recuerda que en Bar Prueba quieren pedidos por la web');
    const note = j.brain.list({ q: 'pedidos' })[0]!;
    expect(note.entity).toBe('Bar Prueba');
    expect(j.brain.detail(p.id)!.related.map((r) => r.item.id)).toContain(note.id);
    j.db.prepare('UPDATE memories SET created_at = ?, updated_at = ?').run(...Array(2).fill(new Date(Date.now() - 14 * 86_400_000).toISOString()) as [string, string]);
    j.db.prepare('UPDATE messages SET created_at = ?').run(new Date(Date.now() - 14 * 86_400_000).toISOString());
    expect(await say('¿Qué te dije sobre Bar Prueba hace dos semanas?')).toMatch(/pedidos por la web/);
    expect(await say('¿Qué te dije sobre Bar Prueba ayer?')).toMatch(/No me consta nada[\s\S]*Lo más cercano/);
    expect(await say('¿Qué te dije sobre el submarino?')).toBe('No tengo nada guardado sobre «submarino».');
  });

  it('decisiones del mes, cuentas, tareas e ideas', async () => {
    const { j, say } = await setup();
    await say('He decidido centrarme en automatizaciones');
    expect(await say('¿Qué decisiones he tomado este mes?')).toMatch(/Centrarme en automatizaciones/);
    expect(await say('He cobrado 200 € de Taller Prueba')).toMatch(/200 € de ingresos/);
    expect(j.ledger.summary()).toMatchObject({ income: 200, expense: 0, balance: 200 });
    await say('Apunta la tarea de llamar a Taller Prueba');
    expect(j.board.list({ kind: 'item' })[0]!.name).toBe('Llamar a Taller Prueba');
    expect(await say('Guarda esta idea para mi empresa: un bot de reservas')).toMatch(/Mi empresa/);
    expect(j.brain.list({ module: 'business' })[0]).toMatchObject({ subcategory: 'idea', privacy: 'normal' });
  });

  it('no guarda contraseñas ni duplica, y olvida solo tras confirmar', async () => {
    const { j, say } = await setup();
    await say('Recuerda que la clave del wifi es Prueba1234');
    expect(j.brain.overview().total).toBe(0);
    await say('Recuerda que me gusta el té verde');
    expect(await say('Recuerda que me gusta el té verde')).toMatch(/ya lo tenía/);
    expect(j.brain.overview().total).toBe(1);
    expect(await say('Olvida lo de té verde')).toMatch(/¿Lo borro\?/);
    expect(j.brain.overview().total).toBe(1);
    await say('sí');
    expect(j.brain.overview().total).toBe(0);
    // La propia orden de olvidar no cuenta como algo que «te dije» sobre el tema.
    expect(await say('¿Qué te dije sobre té verde?')).not.toMatch(/Olvida lo de/);
  });
});

describe('Mi cerebro: privacidad', () => {
  it('lo privado resuelto en local no se envía a la IA en el siguiente turno', async () => {
    const { j, provider } = await setup([text('Hola.')]);
    j.ai.setApiKey(USER, 'sk-ant-api03-PRUEBA-0000000000000000');
    let id = '';
    const emit = (e: ChatEvent) => { if (e.type === 'start') id = e.conversationId; };
    await j.ai.engine.run({ message: 'Mi capital ahora es de 777 €' }, emit);
    await j.ai.engine.run({ message: '¿Qué me aconsejas?', conversationId: id }, emit);
    expect(JSON.stringify(provider.calls[0]!.messages)).not.toContain('777');
    expect(JSON.stringify(j.ai.store.view(id))).toContain('777'); // el usuario sí lo ve
  });
  it('el «sí» funciona en una conversación nueva de la app', async () => {
    const { j } = await setup();
    let id = '';
    const emit = (e: ChatEvent) => { if (e.type === 'start') id = e.conversationId; };
    await j.ai.engine.run({ message: 'Mi capital ahora es de 1 €' }, emit);
    await j.ai.engine.run({ message: 'Mi capital ahora es de 2 €' }, emit);
    await j.ai.engine.run({ message: 'sí', conversationId: id }, emit);
    expect(j.brain.bySlot('finanzas:capital')!.content).toContain('2 €');
  });

  it('un agente lee lo normal con permiso; lo privado se pregunta cada vez; y todo queda apuntado', async () => {
    const { j } = await setup();
    j.brain.save(USER, { module: 'personal', title: 'Miedo inventado', content: 'Le asusta el viento' });
    j.brain.save(USER, { module: 'business', title: 'Viento', content: 'Vendemos cometas' });
    const ag: Principal = { kind: 'agent', id: 'conocimiento' };
    j.permissions.grant(USER, ag, 'brain.read');
    const r = await j.tools.invoke(ag, 'brain.search', { query: 'viento' }, { interactive: true });
    expect(r.status === 'ok' && (r.output as { items: { title: string }[] }).items.map((i) => i.title)).toEqual(['Viento']);
    const ask = await j.tools.invoke(ag, 'brain.search', { query: 'viento', includePrivate: true }, { interactive: true });
    expect(ask.status).toBe('pending_approval');
    if (ask.status === 'pending_approval') await j.tools.resolveApproval(USER, ask.approvalId, 'approved_always');
    expect((await j.tools.invoke(ag, 'brain.search', { query: 'viento', includePrivate: true }, { interactive: true })).status).toBe('pending_approval');
    expect(j.brain.accessLog().map((a) => a.action)).toContain('leer (con privados)');
    expect(j.tools.isPrivateCall('brain.search', { query: 'x', includePrivate: true })).toBe(true);
    expect(JSON.stringify(j.audit.list({ limit: 50 }))).not.toContain('viento');
  });

  it('una IA solo propone: no pisa, no cambia y no borra', async () => {
    const { j } = await setup();
    const { item } = j.brain.save(USER, { module: 'business', title: 'Horario', content: 'De 9 a 14', slot: 'horario' });
    const s = j.brain.save(JARVIS_PRINCIPAL, { module: 'business', title: 'Horario', content: 'De 10 a 20', slot: 'horario' }, { source: 'agent:jarvis' });
    expect(s.item.lifecycle).toBe('pending');
    expect(j.brain.bySlot('horario')!.id).toBe(item.id);
    expect(j.brain.conflicts()).toHaveLength(1);
    expect(() => j.brain.update(JARVIS_PRINCIPAL, item.id, { content: 'x' })).toThrow(/usuario/);
    expect(() => j.brain.remove(JARVIS_PRINCIPAL, item.id)).toThrow(/usuario/);
    j.brain.update(USER, s.item.id, { lifecycle: 'active' });
    expect(j.brain.bySlot('horario')!.content).toBe('De 10 a 20');
    expect(j.brain.item(item.id)!.lifecycle).toBe('historic');
    expect(j.brain.conflicts()).toHaveLength(0);
  });

  it('el informe que pide una IA no lleva lo privado; el del usuario, sí', async () => {
    const { j } = await setup([toolCall('a', 'routines.run', { routine: 'pf_digital' })]);
    j.brain.save(USER, { module: 'client', title: 'Cliente Normal', content: 'Pide una web', privacy: 'normal' });
    j.brain.save(USER, { module: 'client', title: 'Cliente Secreto', content: 'Reservado', privacy: 'private' });
    j.ledger.add(USER, { kind: 'income', amount: 42, concept: 'Prueba' });
    const ag: Principal = { kind: 'agent', id: 'informes' };
    j.permissions.grant(USER, ag, 'reports.read');
    const a = await j.tools.invoke(ag, 'routines.run', { routine: 'pf_digital' });
    expect(a.status === 'ok' && a.output).toMatch(/Cliente Normal/);
    expect(a.status === 'ok' && a.output).not.toMatch(/Secreto|42/);
    const u = await j.routines.build('pf_digital', USER);
    expect(u).toMatch(/Cliente Secreto[\s\S]*42/);
  });
});

describe('Mi cerebro: archivo, historial y reinicio', () => {
  it('editar guarda la versión anterior; exportar e importar no duplica', async () => {
    const { j } = await setup();
    const { item } = j.brain.save(USER, { module: 'goal', title: 'Meta', content: 'Uno', lifecycle: 'pending', question: '¿Cuándo?' });
    j.brain.update(USER, item.id, { content: 'Dos', lifecycle: 'active' });
    expect(j.brain.history(item.id).map((h) => h.action)).toEqual(['modificado', 'creado']);
    expect(j.brain.history(item.id)[0]!.before!.content).toBe('Uno');
    expect(j.brain.item(item.id)).toMatchObject({ lifecycle: 'active', question: null });
    const file = JSON.parse(JSON.stringify(j.brain.export(USER))) as object;
    expect(j.brain.import(USER, file)).toMatchObject({ added: 0, skipped: 1 });
    expect(j.brain.removeAll(USER)).toBe(1);
    expect(j.brain.import(USER, file)).toMatchObject({ added: 1 });
    expect(() => j.brain.import(USER, { format: 'otro' })).toThrow();
  });

  it('la memoria sigue ahí después de cerrar y volver a abrir', async () => {
    const dir = tmpDir(); const file = path.join(dir, 'jarvis.db');
    const a = await setup([], dir, file);
    await a.say('Recuerda que cobro 80 € por una automatización');
    a.j.plans.create(USER, { title: 'Plan', steps: [{ title: 'Uno' }] });
    await a.j.stop(); running.splice(running.indexOf(a.j), 1);
    const b = await setup([], dir, file);
    expect(await b.say('¿Cuánto cobro por una automatización?')).toMatch(/80 €/);
    expect(b.j.plans.list()).toHaveLength(1);
  });

  it('API: apartados, filtros, mapa, edición, borrado e importación', async () => {
    const { j, project } = await setup();
    const app = await buildServer(j, 'a'.repeat(43));
    const headers = { authorization: `Bearer ${'a'.repeat(43)}` };
    const p = project('Bar Prueba');
    const call = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) => app.inject({ method, url, headers, payload });
    const made = (await call('POST', '/api/brain/items', { module: 'conversation', title: 'Nota', content: 'En Bar Prueba prefieren el verde' })).json();
    expect(made.result).toBe('created');
    j.brain.save(USER, { module: 'project', title: 'Por aclarar', content: 'x', lifecycle: 'pending', question: '¿Nombre?' });
    expect((await call('GET', '/api/brain/items?module=project')).json()).toHaveLength(2);
    expect((await call('GET', '/api/brain/items?module=project&lifecycle=active')).json()).toHaveLength(1);
    expect((await call('GET', '/api/brain/items?q=VERDE')).json()).toHaveLength(1);
    expect((await call('GET', '/api/brain/items?from=2999-01-01')).json()).toHaveLength(0);
    const map = (await call('GET', '/api/brain/map')).json();
    expect(map.edges).toContainEqual({ from: made.item.id, to: p.id, relation: 'trata de' });
    expect((await call('PATCH', `/api/brain/items/${made.item.id}`, { importance: 5 })).json().importance).toBe(5);
    expect((await call('GET', `/api/brain/items/${made.item.id}`)).json().history).toHaveLength(2);
    const file = (await call('GET', '/api/brain/export')).json();
    expect((await call('POST', '/api/brain/clear', {})).statusCode).toBe(400);
    expect((await call('POST', '/api/brain/clear', { confirm: 'BORRAR' })).json()).toEqual({ deleted: 3 });
    expect((await call('POST', '/api/brain/import', file)).json().added).toBe(3);
    expect((await call('POST', '/api/brain/import', { hola: 1 })).statusCode).toBe(400);
    await app.close();
  });
});
