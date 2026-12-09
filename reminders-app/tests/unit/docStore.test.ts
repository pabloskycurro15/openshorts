import { DocStore, type DocChange } from '../../src/data/DocStore';
import { KeyValueStore } from '../../src/data/KeyValueStore';
import { SyncService, type SyncTransport } from '../../src/services/SyncService';
import { createTestService } from '../helpers/fakes';

/** Servidor en memoria con la misma lógica que docs_exchange (Supabase). */
class DocServer {
  rows = new Map<string, DocChange & { seq: number }>();
  seq = 0;
  transport(): SyncTransport {
    return {
      exchange: async (req) => ({ items: [], cursor: req.since, more: false }),
      exchangeDocs: async (since, items) => {
        for (const it of items) {
          if (!/^[a-z_]{2,32}$/.test(it.kind)) continue;
          const key = `${it.kind}/${it.id}`;
          const cur = this.rows.get(key);
          if (cur && cur.updatedAt >= it.updatedAt) continue;
          this.rows.set(key, { ...JSON.parse(JSON.stringify(it)), seq: ++this.seq });
        }
        const out = [...this.rows.values()].filter((r) => r.seq > since).sort((a, b) => a.seq - b.seq);
        return { items: out.map(({ seq: _s, ...r }) => r), cursor: Math.max(since, this.seq), more: false };
      },
      wipe: async () => {
        this.rows.clear();
      },
    };
  }
}

async function device(server: DocServer, prefix: string) {
  const ctx = await createTestService(new Date(2026, 11, 8, 10, 0), prefix);
  const docs = new DocStore(ctx.db, () => ctx.clock.now());
  const sync = new SyncService(ctx.repo, new KeyValueStore(ctx.db), async () => server.transport(), async () => {}, () => ctx.clock.now(), docs);
  return { ...ctx, docs, sync };
}

describe('DocStore', () => {
  test('guarda, lista, actualiza y borra con lápida', async () => {
    const { db, clock } = await createTestService();
    const docs = new DocStore(db, () => clock.now());
    const seen: string[] = [];
    docs.subscribe((k) => seen.push(k));
    await docs.put('trip', 't1', { name: 'Roma' });
    await docs.put('trip', 't1', { name: 'Roma y Florencia' });
    expect((await docs.list<{ name: string }>('trip')).map((d) => d.data.name)).toEqual(['Roma y Florencia']);
    // misma hora: la segunda marca debe ser posterior igualmente
    const changes = await docs.changedSince(null);
    expect(changes).toHaveLength(1);
    await docs.remove('trip', 't1');
    expect(await docs.get('trip', 't1')).toBeNull();
    expect((await docs.changedSince(null))[0]).toMatchObject({ deleted: true, data: null });
    expect(seen).toEqual(['trip', 'trip', 'trip']);
  });

  test('rechaza tipos, ids y datos no válidos', async () => {
    const { db } = await createTestService();
    const docs = new DocStore(db);
    await expect(docs.put('Trip!', 'x', {})).rejects.toThrow();
    await expect(docs.put('trip', 'id con espacios', {})).rejects.toThrow();
    await expect(docs.put('trip', 'x', 'texto' as unknown as object)).rejects.toThrow();
    await expect(docs.put('trip', 'x', { big: 'a'.repeat(300 * 1024) })).rejects.toThrow();
  });

  test('cambio remoto antiguo no pisa uno local más nuevo', async () => {
    const { db, clock } = await createTestService();
    const docs = new DocStore(db, () => clock.now());
    await docs.put('memory', 'm1', { text: 'nuevo' });
    const applied = await docs.applyRemote({ kind: 'memory', id: 'm1', data: { text: 'viejo' }, deleted: false, updatedAt: '2020-01-01T00:00:00.000Z' });
    expect(applied).toBe(false);
    expect((await docs.get<{ text: string }>('memory', 'm1'))?.data.text).toBe('nuevo');
  });
});

describe('sincronización de documentos', () => {
  test('viaja entre dispositivos, con borrados', async () => {
    const server = new DocServer();
    const a = await device(server, 'a');
    const b = await device(server, 'b');
    await a.docs.put('trip', 't1', { name: 'Lisboa' });
    await a.sync.syncNow();
    await b.sync.syncNow();
    expect((await b.docs.get<{ name: string }>('trip', 't1'))?.data.name).toBe('Lisboa');

    b.clock.set(new Date(2026, 11, 8, 11, 0));
    await b.docs.remove('trip', 't1');
    await b.sync.syncNow();
    await a.sync.syncNow();
    expect(await a.docs.get('trip', 't1')).toBeNull();
  });

  test('solo sube lo que cambió desde la última vez', async () => {
    const server = new DocServer();
    const a = await device(server, 'a');
    await a.docs.put('goal', 'g1', { title: 'Leer' });
    const first = await a.sync.syncNow();
    expect(first.pushed).toBe(1);
    const second = await a.sync.syncNow();
    expect(second.pushed).toBe(0);
  });
});
