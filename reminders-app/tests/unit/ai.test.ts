import { DEFAULT_EXTRAS } from '../../src/domain/extras';
import { resolveDateExpr, parseSpanishTime, ambiguousTimeOptions } from '../../src/ai/dateResolver';
import { interpretCommand, interpretLocally } from '../../src/ai/commands';
import { DirectGeminiTransport, ProxyGeminiTransport, extractGeminiText, parseModelJson, type AiTransport } from '../../src/ai/GeminiClient';
import { AssistantEngine } from '../../src/ai/AssistantEngine';
import { detectConflicts, validateOrganizerOutput, buildOrganizerPayload } from '../../src/ai/organizer';
import { createTestService } from '../helpers/fakes';
import { AppError } from '../../src/utils/errors';

// Martes 8 de diciembre de 2026, 10:00
const NOW = new Date(2026, 11, 8, 10, 0);
const TODAY = '2026-12-08';

describe('resolución local de fechas (zona del dispositivo)', () => {
  test.each([
    [{ kind: 'relative_days', amount: 0 }, '2026-12-08'],
    [{ kind: 'relative_days', amount: 1 }, '2026-12-09'], // mañana
    [{ kind: 'relative_weeks', amount: 2 }, '2026-12-22'], // dentro de dos semanas
    [{ kind: 'relative_months', amount: 1 }, '2027-01-08'],
    [{ kind: 'weekday', weekday: 5 }, '2026-12-11'], // el próximo viernes
    [{ kind: 'weekday', weekday: 1 }, '2026-12-14'], // el próximo lunes
    [{ kind: 'weekday', weekday: 2 }, '2026-12-15'], // "el martes" siendo martes → el siguiente
    [{ kind: 'weekday', weekday: 5, nextWeek: true }, '2026-12-18'], // el viernes de la semana que viene
    [{ kind: 'day_of_month', day: 15 }, '2026-12-15'],
    [{ kind: 'day_of_month', day: 3 }, '2027-01-03'],
    [{ kind: 'day_of_month', day: 3, month: 3 }, '2027-03-03'],
    [{ kind: 'day_of_month', day: 20, month: 12 }, '2026-12-20'],
    [{ kind: 'absolute', date: '2027-02-01' }, '2027-02-01'],
  ])('%j → %s', (expr, expected) => {
    expect(resolveDateExpr(expr as any, TODAY)).toBe(expected);
  });

  test('expresiones inválidas devuelven null', () => {
    expect(resolveDateExpr({ kind: 'absolute', date: '2027-02-30' }, TODAY)).toBeNull();
    expect(resolveDateExpr({ kind: 'weekday', weekday: 9 }, TODAY)).toBeNull();
    expect(resolveDateExpr({ kind: 'relative_days', amount: -3 }, TODAY)).toBeNull();
    expect(resolveDateExpr({ kind: 'day_of_month', day: 31, month: 2 }, TODAY)).toBeNull();
    expect(resolveDateExpr(null, TODAY)).toBeNull();
  });

  test('horas en español sin IA', () => {
    expect(parseSpanishTime('a las 5 de la tarde')).toEqual({ time: '17:00', ambiguous: false });
    expect(parseSpanishTime('a las ocho y media de la mañana')).toEqual({ time: '08:30', ambiguous: false });
    expect(parseSpanishTime('17:45')).toEqual({ time: '17:45', ambiguous: false });
    expect(parseSpanishTime('a las seis')).toEqual({ time: '06:00', ambiguous: true });
    expect(parseSpanishTime('las nueve menos cuarto de la noche')).toEqual({ time: '20:45', ambiguous: false });
    expect(parseSpanishTime('a mediodía')).toEqual({ time: '12:00', ambiguous: false });
    expect(parseSpanishTime('no sé')).toBeNull();
    expect(ambiguousTimeOptions('06:00')).toEqual(['06:00', '18:00']);
    expect(ambiguousTimeOptions('18:00')).toEqual(['06:00', '18:00']);
  });
});

describe('interpretación de respuestas de Gemini', () => {
  test('«Recuérdame estudiar inglés mañana a las seis»', () => {
    const cmd = interpretCommand(
      { intent: 'create_reminder', title: 'estudiar inglés', category: 'study', date: { kind: 'relative_days', amount: 1 }, time: { hour: 18, minute: 0 }, timeAmbiguous: true },
      NOW,
    );
    expect(cmd).toMatchObject({
      type: 'create',
      draft: { title: 'Estudiar inglés', category: 'study', date: '2026-12-09', time: '18:00' },
      missing: [],
      timeOptions: ['06:00', '18:00'],
    });
  });

  test('«Tengo un examen de matemáticas el próximo viernes» → falta la hora', () => {
    const cmd = interpretCommand(
      { intent: 'create_reminder', title: 'Examen de matemáticas', category: 'exam', priority: 'high', date: { kind: 'weekday', weekday: 5 }, time: null },
      NOW,
    );
    expect(cmd).toMatchObject({ type: 'create', draft: { date: '2026-12-11', priority: 'high', category: 'exam' }, missing: ['time'] });
  });

  test('«Todos los días a las ocho recuérdame preparar la mochila»', () => {
    const cmd = interpretCommand(
      { intent: 'create_reminder', title: 'Preparar la mochila', category: 'daily', date: null, time: { hour: 8, minute: 0 }, recurrence: { freq: 'daily', interval: 1, weekdays: [], until: null } },
      NOW,
    );
    // Son las 10:00: las 08:00 de hoy ya pasaron → empieza mañana.
    expect(cmd).toMatchObject({ type: 'create', draft: { date: '2026-12-09', time: '08:00', recurrence: { freq: 'daily', interval: 1 } }, missing: [] });
  });

  test('«Recuérdame entregar el trabajo dentro de dos semanas» → falta la hora', () => {
    const cmd = interpretCommand({ intent: 'create_reminder', title: 'Entregar el trabajo', category: 'homework', date: { kind: 'relative_weeks', amount: 2 } }, NOW);
    expect(cmd).toMatchObject({ type: 'create', draft: { date: '2026-12-22' }, missing: ['time'] });
  });

  test('«El próximo lunes tengo entrenamiento a las cinco»', () => {
    const cmd = interpretCommand(
      { intent: 'create_reminder', title: 'Entrenamiento', category: 'event', date: { kind: 'weekday', weekday: 1 }, time: { hour: 17, minute: 0 }, timeAmbiguous: false },
      NOW,
    );
    expect(cmd).toMatchObject({ type: 'create', draft: { date: '2026-12-14', time: '17:00' }, missing: [], timeOptions: [] });
  });

  test('datos basura del modelo se descartan sin romper', () => {
    const cmd = interpretCommand({ intent: 'create_reminder', title: 42, category: 'hack', priority: 'máxima', date: { kind: 'x' }, time: { hour: 99, minute: 0 }, recurrence: { freq: 'hourly' } }, NOW);
    expect(cmd).toMatchObject({ type: 'create', draft: { category: 'other', priority: 'medium', recurrence: { freq: 'none' } }, missing: ['title', 'date', 'time'] });
    expect(interpretCommand('nada', NOW)).toEqual({ type: 'unknown', question: null });
    expect(interpretCommand({ intent: 'borrar_todo' }, NOW)).toEqual({ type: 'unknown', question: null });
  });

  test('consultas y acciones', () => {
    expect(interpretCommand({ intent: 'list_today' }, NOW)).toEqual({ type: 'list_today' });
    expect(interpretCommand({ intent: 'complete_reminder', target: 'inglés' }, NOW)).toEqual({ type: 'complete', target: 'inglés' });
    expect(interpretCommand({ intent: 'reschedule_reminder', target: 'dentista', time: { hour: 19, minute: 0 } }, NOW)).toEqual({ type: 'reschedule', target: 'dentista', date: null, time: '19:00' });
    expect(interpretCommand({ intent: 'list_date', date: { kind: 'weekday', weekday: 5 } }, NOW)).toEqual({ type: 'list_date', date: '2026-12-11' });
  });

  test('intérprete local sin IA', () => {
    expect(interpretLocally('¿Qué tengo que hacer hoy?', NOW)).toEqual({ type: 'list_today' });
    expect(interpretLocally('¿Cuál es mi próximo recordatorio?', NOW)).toEqual({ type: 'next' });
    expect(interpretLocally('¿Qué tareas tengo pendientes?', NOW)).toEqual({ type: 'list_pending' });
    expect(interpretLocally('Marca como completada la tarea de inglés', NOW)).toEqual({ type: 'complete', target: 'ingles' });
    expect(interpretLocally('Marca la tarea de inglés como hecha', NOW)).toEqual({ type: 'complete', target: 'ingles' });
    expect(interpretLocally('Recuérdame estudiar mañana a las seis', NOW)).toBeNull();
  });
});

describe('cliente de Gemini', () => {
  const geminiOk = (text: string) => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] });
  const fakeFetch = (status: number, body: string) => {
    const calls: any[] = [];
    const fn = async (url: string, init: any) => {
      calls.push({ url, init });
      return { ok: status >= 200 && status < 300, status, text: async () => body };
    };
    return Object.assign(fn, { calls });
  };

  test('envía la clave en cabecera (no en la URL) y extrae el texto', async () => {
    const f = fakeFetch(200, geminiOk('{"intent":"list_today"}'));
    const t = new DirectGeminiTransport(async () => 'CLAVE', 'gemini-3.5-flash-lite', f);
    expect(await t.generateJson('sys', 'hola')).toBe('{"intent":"list_today"}');
    expect(f.calls[0].url).not.toContain('CLAVE');
    expect(f.calls[0].init.headers['x-goog-api-key']).toBe('CLAVE');
    expect(JSON.parse(f.calls[0].init.body).generationConfig.responseMimeType).toBe('application/json');
  });

  test('sin clave → ai_not_configured', async () => {
    const t = new DirectGeminiTransport(async () => null, 'm', fakeFetch(200, ''));
    await expect(t.generateJson('s', 'u')).rejects.toMatchObject({ code: 'ai_not_configured' });
  });

  test.each([
    [429, 'ai_rate_limited'],
    [403, 'ai_auth'],
    [400, 'ai_auth', '{"error":{"message":"API key not valid"}}'],
    [503, 'ai_unavailable'],
  ])('HTTP %s → %s', async (status, code, body = '{}') => {
    const t = new DirectGeminiTransport(async () => 'k', 'm', fakeFetch(status as number, body as string));
    await expect(t.generateJson('s', 'u')).rejects.toMatchObject({ code });
  });

  test('error de red → ai_network (tras un reintento)', async () => {
    let n = 0;
    const t = new DirectGeminiTransport(async () => 'k', 'm', async () => {
      n++;
      throw new TypeError('Network request failed');
    });
    await expect(t.generateJson('s', 'u')).rejects.toMatchObject({ code: 'ai_network' });
    expect(n).toBe(2);
  });

  test('proxy: usa token Bearer y valida formato', async () => {
    const f = fakeFetch(200, JSON.stringify({ text: '{"intent":"next_reminder"}' }));
    const t = new ProxyGeminiTransport('https://mi-proxy.example/', async () => 'tok', f);
    expect(await t.generateJson('s', 'u')).toBe('{"intent":"next_reminder"}');
    expect(f.calls[0].url).toBe('https://mi-proxy.example/v1/generate');
    expect(f.calls[0].init.headers.Authorization).toBe('Bearer tok');
    await expect(new ProxyGeminiTransport('https://x', async () => null, fakeFetch(200, '{"nope":1}')).generateJson('s', 'u')).rejects.toMatchObject({ code: 'ai_bad_response' });
  });

  test('respuestas bloqueadas o vacías y JSON con bloques de código', () => {
    expect(() => extractGeminiText(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }))).toThrow();
    expect(() => extractGeminiText(JSON.stringify({ candidates: [] }))).toThrow();
    expect(parseModelJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseModelJson('Aquí tienes: {"a":2}')).toEqual({ a: 2 });
    expect(() => parseModelJson('sin json')).toThrow();
  });
});

describe('asistente: flujos completos', () => {
  class ScriptedTransport implements AiTransport {
    readonly kind = 'direct' as const;
    sent: string[] = [];
    constructor(private replies: unknown[]) {}
    async generateJson(_s: string, user: string) {
      this.sent.push(user);
      const r = this.replies.shift();
      if (r instanceof Error) throw r;
      return JSON.stringify(r);
    }
  }

  async function setup(replies: unknown[] | null) {
    const ctx = await createTestService(NOW);
    const transport = replies ? new ScriptedTransport(replies) : null;
    let consent = false;
    const engine = new AssistantEngine({
      service: ctx.service,
      getTransport: () => transport,
      now: () => NOW,
      timeZone: () => 'Europe/Madrid',
      defaultTime: () => '09:00',
      organizerConsent: () => consent,
      grantOrganizerConsent: () => {
        consent = true;
      },
    });
    return { ...ctx, engine, transport };
  }

  test('crear con hora ambigua: pregunta, elige, confirma y solo entonces guarda', async () => {
    const { engine, service, gateway } = await setup([
      { intent: 'create_reminder', title: 'Estudiar inglés', category: 'study', date: { kind: 'relative_days', amount: 1 }, time: { hour: 18, minute: 0 }, timeAmbiguous: true },
    ]);
    const r1 = await engine.handle('Recuérdame estudiar inglés mañana a las seis');
    expect(r1.action?.kind).toBe('choose_time');
    expect(await service.getReminders()).toHaveLength(0);
    const r2 = engine.chooseTime('18:00');
    expect(r2.action?.kind).toBe('confirm_create');
    expect(r2.text).toContain('mañana a las 18:00');
    expect(await service.getReminders()).toHaveLength(0);
    const r3 = await engine.handle('sí');
    expect(r3.text).toMatch(/^Hecho/);
    const all = await service.getReminders();
    expect(all).toHaveLength(1);
    expect(gateway.forReminder(all[0].id)).toHaveLength(1);
  });

  test('falta la hora: pregunta y combina la respuesta con la frase original', async () => {
    const { engine, transport, service } = await setup([
      { intent: 'create_reminder', title: 'Examen de matemáticas', category: 'exam', date: { kind: 'weekday', weekday: 5 } },
      { intent: 'create_reminder', title: 'Examen de matemáticas', category: 'exam', date: { kind: 'weekday', weekday: 5 }, time: { hour: 9, minute: 0 } },
    ]);
    const r1 = await engine.handle('Tengo un examen de matemáticas el próximo viernes');
    expect(r1.text).toMatch(/A qué hora/);
    const r2 = await engine.handle('a las nueve de la mañana');
    expect(transport!.sent[1]).toContain('Tengo un examen de matemáticas el próximo viernes. a las nueve de la mañana');
    expect(r2.action?.kind).toBe('confirm_create');
    await engine.confirm();
    expect((await service.getReminders())[0]).toMatchObject({ date: '2026-12-11', time: '09:00', category: 'exam' });
  });

  test('sin IA: crea con el intérprete local, pregunta lo que falta y confirma', async () => {
    const { engine, service } = await setup(null);
    const r1 = await engine.handle('Recuérdame llamar a Lucía');
    expect(r1.text).toMatch(/qué día y a qué hora/);
    expect(await service.getReminders()).toHaveLength(0);
    const r2 = await engine.handle('mañana a las 18:30');
    expect(r2.action?.kind).toBe('confirm_create');
    expect(await service.getReminders()).toHaveLength(0);
    await engine.confirm();
    expect((await service.getReminders())[0]).toMatchObject({ title: 'Llamar a Lucía', date: '2026-12-09', time: '18:30' });
  });

    test('decir "no" cancela sin guardar', async () => {
    const { engine, service } = await setup([
      { intent: 'create_reminder', title: 'Algo', date: { kind: 'relative_days', amount: 1 }, time: { hour: 20, minute: 0 } },
    ]);
    await engine.handle('Recuérdame algo mañana a las 20');
    const r = await engine.handle('no, cancela');
    expect(r.text).toContain('No he cambiado nada');
    expect(await service.getReminders()).toHaveLength(0);
  });

  test('consultas usan datos reales, no texto del modelo', async () => {
    const { engine, service } = await setup([{ intent: 'list_today', reply: 'Tienes 50 tareas inventadas' }]);
    await service.createReminder({ title: 'Estudiar inglés', date: TODAY, time: '18:00' });
    const r = await engine.handle('¿Qué tengo que hacer hoy?');
    expect(r.text).toBe('Hoy tienes 1 recordatorio: Estudiar inglés a las 18:00.');
  });

  test('marcar como completada pide confirmación y usa el servicio', async () => {
    const { engine, service } = await setup([{ intent: 'complete_reminder', target: 'inglés' }]);
    const created = await service.createReminder({ title: 'Estudiar inglés', date: TODAY, time: '18:00' });
    const r1 = await engine.handle('Marca como completada la tarea de inglés');
    expect(r1.action?.kind).toBe('confirm_complete');
    expect((await service.getReminder(created.id)).status).toBe('pending');
    await engine.confirm();
    expect((await service.getReminder(created.id)).status).toBe('completed');
  });

  test('si no encuentra la tarea lo dice y no hace nada', async () => {
    const { engine } = await setup([{ intent: 'delete_reminder', target: 'piano' }]);
    const r = await engine.handle('Borra la clase de piano');
    expect(r.text).toContain('No encuentro');
    expect(r.action).toBeUndefined();
  });

  test('sin Gemini: consultas locales funcionan y crear usa el intérprete local', async () => {
    const { engine, service } = await setup(null);
    await service.createReminder({ title: 'Llamar a mamá', date: '2026-12-09', time: '19:00' });
    expect((await engine.handle('¿Cuál es mi próximo recordatorio?')).text).toContain('Llamar a mamá');
    const r = await engine.handle('Recuérdame estudiar mañana');
    expect(r.openEditor).toBeUndefined();
    expect(r.action?.kind).toBe('choose_time');
    expect(r.text).toContain('Estudiar');
    // Una frase que no entiende y no es una orden de crear no inventa nada.
    const r2 = await engine.handle('Ponte a bailar');
    expect(r2.action).toBeUndefined();
    expect(await service.getReminders()).toHaveLength(1);
  });

  test('si Gemini falla, hace fallback local y si no puede informa del error', async () => {
    const { engine } = await setup([new AppError('ai_rate_limited', 'x'), new AppError('ai_network', 'x')]);
    expect((await engine.handle('¿Qué tareas tengo pendientes?')).text).toContain('No tienes tareas pendientes');
    const r = await engine.handle('¿Me cuentas un chiste?');
    expect(r.error).toBe(true);
    expect(r.text).toContain('conexión');
  });

  test('organizador: pide consentimiento, envía datos mínimos y valida sugerencias', async () => {
    const { engine, service, transport } = await setup([
      { intent: 'organize' },
      { summary: 'Empieza por el examen.', order: [{ ref: 'r1', reason: 'Urgente' }, { ref: 'r99', reason: 'inventada' }], changes: [{ ref: 'r2', action: 'set_priority', priority: 'high', reason: 'Pronto' }, { ref: 'zz', action: 'reschedule', date: '2026-12-10' }], tips: ['Descansa'] },
    ]);
    await service.createReminder({ title: 'Examen', date: TODAY, time: '12:00', notes: 'NOTA PRIVADA' });
    await service.createReminder({ title: 'Estudiar', date: TODAY, time: '12:10' });
    const r1 = await engine.handle('Organiza mi día');
    expect(r1.action?.kind).toBe('organizer_consent');
    const r2 = await engine.confirm();
    expect(transport!.sent[1]).not.toContain('NOTA PRIVADA');
    expect(transport!.sent[1]).not.toContain('id-1');
    expect(r2.organizer?.order.map((o) => o.title)).toEqual(['Examen']);
    expect(r2.organizer?.changes).toHaveLength(1);
    expect(r2.organizer?.conflicts).toHaveLength(1);
    // Aplicar una sugerencia requiere confirmación explícita.
    const p = engine.proposeChange(r2.organizer!.changes[0]);
    expect(p.action?.kind).toBe('confirm_change');
    expect((await service.findReminders('Estudiar'))[0].priority).toBe('medium');
    await engine.confirm();
    expect((await service.findReminders('Estudiar'))[0].priority).toBe('high');
  });
});

describe('organizador (funciones puras)', () => {
  test('conflictos de horario', () => {
    const r = (id: string) => ({ id, title: id } as any);
    const c = detectConflicts([
      { reminder: r('a'), date: TODAY, time: '10:00', completed: false },
      { reminder: r('b'), date: TODAY, time: '10:20', completed: false },
      { reminder: r('c'), date: TODAY, time: '12:00', completed: false },
      { reminder: r('d'), date: TODAY, time: '10:05', completed: true },
    ]);
    expect(c).toHaveLength(1);
    expect(c[0].minutesApart).toBe(20);
  });

  test('el payload no incluye notas ni ids', () => {
    const { items } = buildOrganizerPayload(
      [{ id: 'secret-id', title: 'T', notes: 'privado', category: 'study', priority: 'high', startDate: TODAY, date: TODAY, time: '10:00', recurrence: { freq: 'none', interval: 1, weekdays: [], until: null }, status: 'pending', completedAt: null, createdAt: '', updatedAt: '', ...DEFAULT_EXTRAS }],
      NOW,
    );
    expect(JSON.stringify(items)).not.toMatch(/secret-id|privado/);
  });

  test('descarta cambios a fechas pasadas', () => {
    const refs = new Map([['r1', { id: 'x', title: 'T', priority: 'low' } as any]]);
    const out = validateOrganizerOutput({ changes: [{ ref: 'r1', action: 'reschedule', date: '2020-01-01' }] }, refs, TODAY);
    expect(out.changes).toHaveLength(0);
  });
});
