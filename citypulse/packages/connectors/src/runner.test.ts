import { describe, expect, it } from 'vitest';
import ineData from './fixtures/ine-2882-extract.json' with { type: 'json' };
import ineTables from './fixtures/ine-tables-extract.json' with { type: 'json' };
import { runIngestion, type IngestDeps, type PlannedRequest } from './index.ts';

const NERJA = { id: 'nerja', name: 'Nerja', ineCode: '29075', province: 'Málaga', osmRelationId: 345092 };

function fakeDeps(over: Partial<IngestDeps> & { responses?: Record<string, unknown> } = {}) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const deps: IngestDeps = {
    userAgent: 'test',
    now: () => new Date('2026-12-20T12:00:00Z'),
    async fetchJson(req: PlannedRequest) {
      const json = over.responses?.[req.key];
      if (json === undefined) throw new Error(`HTTP 503 en ${req.url}`);
      return { json, bytes: new TextEncoder().encode(JSON.stringify(json)) };
    },
    async saveSnapshot(_path, data) { return { sha256: 'x', bytes: data.length }; },
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      if (fn === 'ingest_begin') return 'run-1' as T;
      if (fn === 'ingest_observations') return { inserted: (args.p_records as unknown[]).length, revised: 0, unchanged: 0 } as T;
      return null as T;
    },
    ...over,
  };
  return { deps, calls };
}

describe('runIngestion', () => {
  it('INE: guarda instantánea, carga observaciones y cierra como correcta', async () => {
    const { deps, calls } = fakeDeps({ responses: { tables: ineTables, data: ineData } });
    const s = await runIngestion('ine.padron', NERJA, deps, 'manual');
    expect(s.status).toBe('succeeded');
    expect(calls.map((c) => c.fn)).toEqual(['ingest_begin', 'ingest_raw_snapshot', 'ingest_observations', 'ingest_finish']);
    expect(calls[1]!.args.p_storage_path).toBe('ine.padron/nerja/2026-12-20/run-1-data.json.gz');
    expect(calls[3]!.args).toMatchObject({ p_status: 'succeeded', p_error: null });
    expect((s.stats.totals as { observations: { inserted: number } }).observations.inserted).toBe(2);
  });

  it('un fallo de la fuente cierra la ejecución como fallida con el motivo', async () => {
    const { deps, calls } = fakeDeps({ responses: {} });
    const s = await runIngestion('ine.padron', NERJA, deps, 'cron');
    expect(s.status).toBe('failed');
    expect(s.error).toMatch(/HTTP 503/);
    expect(calls.at(-1)).toMatchObject({ fn: 'ingest_finish', args: { p_status: 'failed' } });
  });

  it('si no se puede guardar la instantánea, la carga sigue pero queda como parcial', async () => {
    const { deps } = fakeDeps({ responses: { tables: ineTables, data: ineData }, saveSnapshot: async () => { throw new Error('bucket'); } });
    const s = await runIngestion('ine.padron', NERJA, deps, 'manual');
    expect(s.status).toBe('partial');
    expect(s.warnings[0]).toMatch(/bucket/);
  });

  it('si la fuente no está activada no se crea ejecución y el error se propaga', async () => {
    const { deps } = fakeDeps({ rpc: async () => { throw new Error('La fuente no está activada'); } });
    await expect(runIngestion('ine.padron', NERJA, deps, 'cron')).rejects.toThrow(/no está activada/);
    await expect(runIngestion('ine.sin_conector', NERJA, deps, 'cron')).rejects.toThrow(/No hay conector/);
  });
});
