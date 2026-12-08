import { KeyValueStore } from '../../src/data/KeyValueStore';
import { SyncService, type SyncRequest, type SyncResponse, type SyncTransport } from '../../src/services/SyncService';
import { createTestService } from '../helpers/fakes';

/** Servidor en memoria con la misma lógica que netlify/functions/sync.ts. */
class MemoryServer {
  rows = new Map<string, { data: unknown; deleted: boolean; updatedAt: string; seq: number }>();
  seq = 0;
  requests = 0;
  transport(): SyncTransport {
    return {
      exchange: async (req: SyncRequest): Promise<SyncResponse> => {
        this.requests++;
        for (const it of req.items) {
          const cur = this.rows.get(it.id);
          if (cur && cur.updatedAt >= it.updatedAt) continue;
          this.rows.set(it.id, { data: JSON.parse(JSON.stringify(it.data)), deleted: it.deleted, updatedAt: it.updatedAt, seq: ++this.seq });
        }
        const items = [...this.rows.entries()]
          .filter(([, r]) => r.seq > req.since)
          .sort((a, b) => a[1].seq - b[1].seq)
          .map(([id, r]) => ({ id, data: r.data, deleted: r.deleted, updatedAt: r.updatedAt }));
        return { items, cursor: Math.max(req.since, ...[...this.rows.values()].map((r) => r.seq)), more: false };
      },
      wipe: async () => {
        this.rows.clear();
      },
    };
  }
}

async function device(server: MemoryServer, prefix: string, enabled = { on: true }) {
  const ctx = await createTestService(new Date(2026, 11, 8, 10, 0), prefix);
  const kv = new KeyValueStore(ctx.db);
  const sync = new SyncService(ctx.repo, kv, async () => (enabled.on ? server.transport() : null), (n) => ctx.service.afterRemoteChanges(n), () => ctx.clock.now());
  return { ...ctx, sync };
}

describe('sincronización con Netlify Database', () => {
  test('desactivada: no envía nada y lo dice', async () => {
    const server = new MemoryServer();
    const a = await device(server, 'a', { on: false });
    await a.service.createReminder({ title: 'Secreto', date: '2026-12-09', time: '10:00' });
    await expect(a.sync.syncNow()).rejects.toMatchObject({ code: 'sync_not_configured' });
    expect(server.requests).toBe(0);
  });

  test('crear en A aparece en B con su aviso programado', async () => {
    const server = new MemoryServer();
    const a = await device(server, 'a');
    const b = await device(server, 'b');
    const r = await a.service.createReminder({ title: 'Dentista', date: '2026-12-09', time: '17:00' });
    await a.sync.syncNow();
    const res = await b.sync.syncNow();
    expect(res.applied).toBe(1);
    const got = await b.service.getReminders();
    expect(got.map((x) => x.title)).toEqual(['Dentista']);
    expect(b.gateway.forReminder(r.id)).toHaveLength(1);
  });

  test('gana el cambio más reciente y los borrados se propagan', async () => {
    const server = new MemoryServer();
    const a = await device(server, 'a');
    const b = await device(server, 'b');
    const r = await a.service.createReminder({ title: 'Estudiar', date: '2026-12-09', time: '17:00' });
    await a.sync.syncNow();
    await b.sync.syncNow();

    b.clock.set(new Date(2026, 11, 8, 11, 0));
    await b.service.updateReminder(r.id, { title: 'Estudiar inglés' });
    a.clock.set(new Date(2026, 11, 8, 10, 30)); // cambio más antiguo en A
    await a.service.updateReminder(r.id, { title: 'Estudiar mates' });
    await b.sync.syncNow();
    await a.sync.syncNow();
    expect((await a.service.getReminder(r.id)).title).toBe('Estudiar inglés');

    a.clock.set(new Date(2026, 11, 8, 12, 0));
    await a.service.deleteReminder(r.id);
    await a.sync.syncNow();
    await b.sync.syncNow();
    expect(await b.service.getReminders()).toHaveLength(0);
    expect(b.gateway.forReminder(r.id)).toHaveLength(0);
  });

  test('las compleciones viajan con el recordatorio', async () => {
    const server = new MemoryServer();
    const a = await device(server, 'a');
    const b = await device(server, 'b');
    const r = await a.service.createReminder({ title: 'Agua', date: '2026-12-08', time: '11:00', recurrence: { freq: 'daily', interval: 1, weekdays: [], until: null } });
    a.clock.set(new Date(2026, 11, 8, 10, 5));
    await a.service.completeReminder(r.id);
    await a.sync.syncNow();
    await b.sync.syncNow();
    const done = await b.repo.listCompletions();
    expect(done.map((c) => c.occurrenceDate)).toEqual(['2026-12-08']);
    expect((await b.service.getReminder(r.id)).date).toBe('2026-12-09');
  });

  test('un dato remoto no válido se ignora', async () => {
    const server = new MemoryServer();
    server.rows.set('evil', { data: { reminder: { id: 'evil', title: '', date: 'nope' } }, deleted: false, updatedAt: '2026-12-08T09:00:00.000Z', seq: ++server.seq });
    const b = await device(server, 'b');
    const res = await b.sync.syncNow();
    expect(res.applied).toBe(0);
    expect(await b.service.getReminders()).toHaveLength(0);
  });

  test('solo se suben los cambios nuevos', async () => {
    const server = new MemoryServer();
    const a = await device(server, 'a');
    await a.service.createReminder({ title: 'Uno', date: '2026-12-09', time: '10:00' });
    expect((await a.sync.syncNow()).pushed).toBe(1);
    expect((await a.sync.syncNow()).pushed).toBe(0);
  });
});
