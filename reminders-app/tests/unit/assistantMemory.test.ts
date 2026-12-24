import { AssistantEngine, HISTORY_CHARS, trimHistory } from '../../src/ai/AssistantEngine';
import type { AiTransport, ChatTurn, GenerateOptions } from '../../src/ai/GeminiClient';
import { newMemories, type MemoryItem } from '../../src/domain/memory';
import { AppError } from '../../src/utils/errors';
import { mergeTranscript } from '../../src/voice/transcript';
import { createTestService } from '../helpers/fakes';

const NOW = new Date(2026, 11, 8, 10, 0);
const at = (hour: number) => ({ hour, minute: 0 });
const create = (title: string, amount: number, hour: number | null) => ({ intent: 'create_reminder', title, date: { kind: 'relative_days', amount }, time: hour === null ? null : at(hour) });

async function setup(replies: unknown[], saved: ChatTurn[] = []) {
  const ctx = await createTestService(NOW);
  const calls: { user: string; opts?: GenerateOptions }[] = [];
  const store = { history: saved, agenda: false };
  const transport: AiTransport = {
    kind: 'proxy',
    async generateJson(_s, user, opts) {
      calls.push({ user, opts: opts && { ...opts, history: [...(opts.history ?? [])] } });
      const r = replies.shift();
      if (r instanceof Error) throw r;
      return typeof r === 'string' ? r : JSON.stringify(r);
    },
  };
  const memories: MemoryItem[] = [];
  const make = () =>
    new AssistantEngine({
      service: ctx.service,
      getTransport: () => transport,
      now: () => NOW,
      timeZone: () => 'Europe/Madrid',
      defaultTime: () => '09:00',
      organizerConsent: () => false,
      agendaConsent: () => store.agenda,
      grantAgendaConsent: () => {
        store.agenda = true;
      },
      remember: async (raw) => {
        const items = newMemories(raw, memories).map((m, i): MemoryItem => ({ ...m, id: `m${memories.length + i}`, enabled: true, source: 'learned', key: null, createdAt: '' }));
        memories.push(...items);
        return items;
      },
      loadHistory: async () => store.history,
      saveHistory: async (t) => {
        store.history = t;
      },
    });
  return { ...ctx, engine: make(), make, calls, store, memories };
}

describe('asistente: conversación, varias órdenes y memoria', () => {
  test('un mensaje con varios recordatorios los propone todos y los guarda con una confirmación', async () => {
    const { engine, service } = await setup([{ reply: 'Semana cargada.', actions: [create('Dentista', 1, 10), create('Estudiar física', 2, 17), create('Comprar regalo', 3, null)] }]);
    const r = await engine.handle('mañana dentista a las 10, pasado estudiar física a las 5 de la tarde y en tres días comprar un regalo');
    expect(r.action).toMatchObject({ kind: 'confirm_batch' });
    expect(r.text).toContain('Me falta la hora de «Comprar regalo»');
    expect(await service.getReminders()).toHaveLength(0);
    const done = await engine.confirm();
    expect(done.text).toContain('2 cambios');
    expect((await service.getReminders()).map((x) => x.title).sort()).toEqual(['Dentista', 'Estudiar física']);
  });

  test('un mensaje muy largo llega entero a la IA, y su respuesta larga al usuario', async () => {
    const long = 'palabra '.repeat(5000).trim();
    const answer = 'Explicación. '.repeat(400).trim();
    const { engine, calls } = await setup([{ reply: answer, actions: [] }]);
    const r = await engine.handle(long);
    expect(calls[0].user).toContain(long);
    expect(calls[0].opts?.smart).toBe(true);
    expect(r.text).toBe(answer);
  });

  test('recuerda la conversación, también tras cerrar y volver a abrir', async () => {
    const { engine, make, calls } = await setup([
      { reply: 'Encantado, Leo.', actions: [] },
      { reply: 'Te llamas Leo.', actions: [] },
    ]);
    await engine.handle('Me llamo Leo');
    const reopened = make();
    await reopened.handle('¿Cómo me llamo?');
    expect(calls[1].opts?.history).toEqual([
      { role: 'user', text: 'Me llamo Leo' },
      { role: 'model', text: 'Encantado, Leo.' },
    ]);
    await reopened.newConversation();
    expect(await make().restore()).toEqual([]);
  });

  test('guarda datos duraderos una sola vez', async () => {
    const remember = [{ text: 'Estudio 2.º de bachillerato', kind: 'fact' }];
    const { engine, memories } = await setup([
      { reply: 'Anotado.', actions: [], remember },
      { reply: 'Sí.', actions: [], remember: [{ text: 'estudio 2º de Bachillerato.' }, { text: '' }] },
    ]);
    expect((await engine.handle('Estudio 2.º de bachillerato')).remembered).toHaveLength(1);
    expect((await engine.handle('Que estudio segundo')).remembered).toBeUndefined();
    expect(memories).toHaveLength(1);
  });

  test('la agenda solo se envía con permiso y sin notas', async () => {
    const { engine, service, calls } = await setup([
      { reply: '', actions: [{ intent: 'need_agenda' }] },
      { reply: 'Tienes hueco a las 12.', actions: [] },
    ]);
    await service.createReminder({ title: 'Reunión', date: '2026-12-09', time: '10:00', notes: 'NOTA PRIVADA' });
    const r = await engine.handle('¿Cuándo tengo un hueco mañana?');
    expect(r.action?.kind).toBe('agenda_consent');
    expect(calls[0].user).not.toContain('Reunión');
    const ok = await engine.confirm();
    expect(ok.text).toBe('Tienes hueco a las 12.');
    expect(calls[1].user).toContain('Reunión');
    expect(calls[1].user).not.toContain('NOTA PRIVADA');
  });

  test('«no, mejor a las 7» corrige la propuesta; «sí, y además…» guarda y sigue', async () => {
    const { engine, service, calls } = await setup([
      { reply: '', actions: [create('Correr', 1, 18)] },
      { reply: '', actions: [create('Correr', 1, 19)] },
      { reply: '', actions: [create('Ducha', 1, 20)] },
    ]);
    await engine.handle('Correr mañana a las 18');
    const fixed = await engine.handle('No, mejor ponlo a las 7 de la tarde');
    expect(calls[1].opts?.history?.[1].text).toContain('Correr');
    expect(fixed.action).toMatchObject({ kind: 'confirm_create', draft: { time: '19:00' } });
    const next = await engine.handle('Sí, y además añade ducha a las 8 de la tarde');
    expect((await service.getReminders()).map((r) => r.title)).toEqual(['Correr']);
    expect(next.action).toMatchObject({ kind: 'confirm_create', draft: { title: 'Ducha' } });
  });

  test('una respuesta mal formada se reintenta; si la IA cae, un mensaje largo no se interpreta a medias', async () => {
    const { engine } = await setup(['esto no es json', { reply: 'Ahora sí.', actions: [] }, new AppError('ai_unavailable', 'x')]);
    expect((await engine.handle('hola')).text).toBe('Ahora sí.');
    const r = await engine.handle(`Recuérdame mañana a las 18:00 llamar a mamá ${'y también otra cosa '.repeat(20)}`);
    expect(r).toMatchObject({ error: true });
    expect(r.action).toBeUndefined();
  });

  test('el historial se recorta por lo más antiguo', () => {
    const turns = Array.from({ length: 50 }, (_, i): ChatTurn => ({ role: i % 2 ? 'model' : 'user', text: `${i}`.padEnd(4000, 'x') }));
    const out = trimHistory(turns);
    expect(out[0].role).toBe('user');
    expect(out.at(-1)).toBe(turns.at(-1));
    expect(out.reduce((n, t) => n + t.text.length, 0)).toBeLessThanOrEqual(HISTORY_CHARS);
  });
});

test('dictado: une frases sin duplicar', () => {
  expect(mergeTranscript('', 'hola')).toBe('hola');
  expect(mergeTranscript('Mañana dentista', 'a las diez')).toBe('Mañana dentista a las diez');
  expect(mergeTranscript('Mañana dentista', 'mañana dentista a las diez')).toBe('mañana dentista a las diez');
  expect(mergeTranscript('sí', 'sí')).toBe('sí');
  expect(mergeTranscript('compra pan y leche', 'pan y leche')).toBe('compra pan y leche');
});
