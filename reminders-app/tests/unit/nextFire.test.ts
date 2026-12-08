import { markDirty, readMarker, saveNextFire, shouldCheckDatabase, SAFETY_CHECK_MS, type MarkerStore } from '../../netlify/lib/nextFire';

/** Store falso con la misma semántica de etag que Netlify Blobs. */
class FakeStore implements MarkerStore {
  value: string | null = null;
  etag = 0;
  failReads = false;
  failWrites = 0;
  async getWithMetadata() {
    if (this.failReads) throw new Error('blobs down');
    return this.value === null ? null : { data: JSON.parse(this.value), etag: `"${this.etag}"` };
  }
  async setJSON(_key: string, value: unknown, opts: { onlyIfMatch?: string; onlyIfNew?: boolean } = {}) {
    if (this.failWrites > 0) {
      this.failWrites--;
      throw new Error('blobs down');
    }
    if (opts.onlyIfNew && this.value !== null) return { modified: false };
    if (opts.onlyIfMatch && (this.value === null || opts.onlyIfMatch !== `"${this.etag}"`)) return { modified: false };
    this.value = JSON.stringify(value);
    this.etag++;
    return { modified: true, etag: `"${this.etag}"` };
  }
}

const NOW = Date.parse('2026-12-08T10:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();

describe('pista del próximo aviso', () => {
  it('sin pista: consulta la base de datos y luego la guarda', async () => {
    const store = new FakeStore();
    const read = await readMarker(store);
    expect(shouldCheckDatabase(read, NOW)).toBe(true);
    expect(await saveNextFire(store, read, new Date(NOW + 3_600_000 * 3), new Date(NOW))).toBe(true);
    expect(shouldCheckDatabase(await readMarker(store), NOW + 60_000)).toBe(false);
  });

  it('despierta la base de datos justo cuando toca el aviso', async () => {
    const store = new FakeStore();
    const fire = NOW + 10 * 60_000;
    await saveNextFire(store, await readMarker(store), new Date(fire), new Date(NOW));
    expect(shouldCheckDatabase(await readMarker(store), fire - 60_000)).toBe(false);
    expect(shouldCheckDatabase(await readMarker(store), fire)).toBe(true);
  });

  it('sin avisos pendientes: no consulta, salvo la comprobación de cada hora', async () => {
    const store = new FakeStore();
    await saveNextFire(store, await readMarker(store), null, new Date(NOW));
    expect(shouldCheckDatabase(await readMarker(store), NOW + 30 * 60_000)).toBe(false);
    expect(shouldCheckDatabase(await readMarker(store), NOW + SAFETY_CHECK_MS)).toBe(true);
  });

  it('un cambio de avisos obliga a consultar', async () => {
    const store = new FakeStore();
    await saveNextFire(store, await readMarker(store), null, new Date(NOW));
    expect(await markDirty(store)).toBe(true);
    expect(shouldCheckDatabase(await readMarker(store), NOW + 60_000)).toBe(true);
  });

  it('carrera: si llega un aviso nuevo mientras se consulta, la pista sigue sucia', async () => {
    const store = new FakeStore();
    await saveNextFire(store, await readMarker(store), null, new Date(NOW));
    await markDirty(store);
    const read = await readMarker(store); // la función empieza a consultar
    await markDirty(store); // el usuario crea un aviso para dentro de 2 minutos
    // La función guarda lo que vio (nada pendiente): debe fallar.
    expect(await saveNextFire(store, read, null, new Date(NOW))).toBe(false);
    expect(shouldCheckDatabase(await readMarker(store), NOW + 60_000)).toBe(true);
  });

  it('carrera con pista inexistente: no pisa la que otro creó', async () => {
    const store = new FakeStore();
    const read = await readMarker(store);
    await markDirty(store);
    expect(await saveNextFire(store, read, null, new Date(NOW))).toBe(false);
    expect(shouldCheckDatabase(await readMarker(store), NOW)).toBe(true);
  });

  it('si Blobs falla al leer, se consulta la base de datos y no se escribe', async () => {
    const store = new FakeStore();
    store.failReads = true;
    const read = await readMarker(store);
    expect(shouldCheckDatabase(read, NOW)).toBe(true);
    expect(await saveNextFire(store, read, null, new Date(NOW))).toBe(false);
  });

  it('marcar como sucia reintenta y avisa si no lo consigue', async () => {
    const store = new FakeStore();
    store.failWrites = 2;
    expect(await markDirty(store)).toBe(true);
    store.failWrites = 5;
    expect(await markDirty(store)).toBe(false);
  });

  it('pista corrupta o rara: consulta', () => {
    expect(shouldCheckDatabase({ value: { at: 'xx', checkedAt: iso(NOW) }, etag: '"1"' }, NOW)).toBe(true);
    expect(shouldCheckDatabase({ value: { at: iso(NOW + 1e6) }, etag: '"1"' }, NOW)).toBe(true);
    expect(shouldCheckDatabase({ value: { checkedAt: iso(NOW) }, etag: '"1"' }, NOW)).toBe(true);
  });
});
