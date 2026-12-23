import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { type ApiDeps, handleApi, RATE_LIMIT_PER_MINUTE, RpcError, timingSafeEqual } from './api.ts';
import { OPENAPI } from './openapi.ts';

// Claves y referencias de PRUEBA: no existen en ningún sistema real.
const KEY = `cp_0a1b2c3d_${'e'.repeat(64)}`;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const OPP = '33333333-3333-4333-8333-333333333333';

function deps(over: Partial<ApiDeps> & { scopes?: string[]; active?: boolean; calls?: number } = {}) {
  const audit = vi.fn(async () => undefined);
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    if (fn === 'ai_opportunities') return { note: 'n', items: [{ ref: `opp:${OPP}`, category: 'gap' }, { ref: 'opp:x', category: 'saturation' }] };
    if (fn === 'opportunity_detail') return args.p_id === OPP ? { id: OPP } : null;
    return { fn, args };
  });
  const d: ApiDeps = {
    lookup: async (p) => (p === '0a1b2c3d' ? { id: 'client-1', keyHash: sha(KEY), scopes: over.scopes ?? ['stats:read', 'opportunities:read'], active: over.active ?? true } : null),
    recentCalls: async () => over.calls ?? 0,
    audit, rpc,
    report: async () => null,
    sha256Hex: async (t) => sha(t),
    now: () => new Date('2026-12-21T00:00:00Z'),
    ...over,
  };
  return { d, audit, rpc };
}
const call = (d: ApiDeps, method: string, path: string, auth: string | null = `Bearer ${KEY}`, qs = '', body: unknown = null) =>
  handleApi(method, path, new URL(`https://x.test/api-v1${path}${qs}`), auth, d, body);

describe('autenticación', () => {
  it('rechaza sin clave, con formato erróneo, con prefijo desconocido o secreto incorrecto (sin auditar)', async () => {
    const { d, audit } = deps();
    for (const auth of [null, 'Bearer abc', `Bearer ${KEY.replace('0a1b2c3d', 'ffffffff')}`, `Bearer ${KEY.slice(0, -1)}f`, `Basic ${KEY}`]) {
      const r = await call(d, 'GET', '/v1/stats', auth, '?city=nerja');
      expect(r.status, auth ?? 'null').toBe(401);
    }
    expect(audit).not.toHaveBeenCalled();
  });

  it('una clave revocada no sirve', async () => {
    const r = await call(deps({ active: false }).d, 'GET', '/v1/stats', undefined, '?city=nerja');
    expect(r).toMatchObject({ status: 401, body: { error: { code: 'revoked' } } });
  });

  it('comparación en tiempo constante correcta', () => {
    expect(timingSafeEqual('abc', 'abc')).toBe(true);
    expect(timingSafeEqual('abc', 'abd')).toBe(false);
    expect(timingSafeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('permisos, límites y auditoría', () => {
  it('sin el scope necesario devuelve 403 y queda auditado', async () => {
    const { d, audit, rpc } = deps({ scopes: ['stats:read'] });
    const r = await call(d, 'GET', '/v1/data-status');
    expect(r.status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledWith('client-1', 'GET /v1/data-status', 403);
  });

  it('limita a 60 llamadas por minuto', async () => {
    const { d, rpc } = deps({ calls: RATE_LIMIT_PER_MINUTE });
    const r = await call(d, 'GET', '/v1/stats', undefined, '?city=nerja');
    expect(r.status).toBe(429);
    expect(r.headers?.['Retry-After']).toBe('60');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('método incorrecto → 405; ruta desconocida → 404 sin autenticar', async () => {
    expect((await call(deps().d, 'DELETE', '/v1/stats')).status).toBe(405);
    expect((await call(deps().d, 'GET', '/v1/admin', null)).status).toBe(404);
  });

  it('los errores internos no filtran detalles', async () => {
    const { d } = deps({ rpc: async () => { throw new Error('relation "public.secret_table" does not exist') } });
    const r = await call(d, 'GET', '/v1/stats', undefined, '?city=nerja');
    expect(r.status).toBe(500);
    expect(JSON.stringify(r.body)).not.toContain('secret_table');
  });
});

describe('endpoints', () => {
  it('stats valida el municipio y usa las lecturas de sólo lectura', async () => {
    const { d, rpc } = deps();
    expect((await call(d, 'GET', '/v1/stats', undefined, "?city=nerja';drop")).status).toBe(400);
    const r = await call(d, 'GET', '/v1/stats', undefined, '?city=nerja');
    expect(r.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('ai_latest_indicators', { p_city: 'nerja', p_topic: null });
    expect(r.body).toMatchObject({ meta: { apiVersion: '1' } });
  });

  it('oportunidades: filtro por categoría, sector validado y ficha 404', async () => {
    const { d } = deps();
    const r = await call(d, 'GET', '/v1/opportunities', undefined, '?category=gap');
    expect((r.body as { data: { items: unknown[] } }).data.items).toHaveLength(1);
    expect((await call(d, 'GET', '/v1/opportunities', undefined, '?sector=casinos')).status).toBe(400);
    expect((await call(d, 'GET', `/v1/opportunities/${OPP}`)).status).toBe(200);
    expect((await call(d, 'GET', '/v1/opportunities/44444444-4444-4444-8444-444444444444')).status).toBe(404);
    expect((await call(d, 'GET', '/v1/opportunities/no-uuid')).status).toBe(400);
  });

  it('compare exige 2–6 municipios válidos', async () => {
    const { d } = deps({ scopes: ['compare:read'] });
    expect((await call(d, 'GET', '/v1/compare', undefined, '?cities=nerja')).status).toBe(400);
    expect((await call(d, 'GET', '/v1/compare', undefined, '?a=nerja&b=torrox')).status).toBe(200);
  });

  it('el análisis bajo demanda responde 501 honestamente', async () => {
    const r = await call(deps({ scopes: ['analysis:request'] }).d, 'POST', '/v1/analysis');
    expect(r).toMatchObject({ status: 501, body: { error: { code: 'not_implemented' } } });
  });

  it('OpenAPI público y coherente con las rutas', async () => {
    const r = await call(deps().d, 'GET', '/v1/openapi.json', null);
    expect(r.status).toBe(200);
    expect(Object.keys(OPENAPI.paths).sort()).toEqual(
      ['/v1/analysis', '/v1/analysis/{run_id}', '/v1/cities', '/v1/compare', '/v1/data-status', '/v1/opportunities', '/v1/opportunities/{id}', '/v1/places', '/v1/prospects', '/v1/prospects/{id}/status', '/v1/reports/{id}', '/v1/stats', '/v1/zones'],
    );
  });

  it('places: «negocios de Nerja sin web» traduce filtros y exige el permiso places:read', async () => {
    const sin = await call(deps().d, 'GET', '/v1/places', undefined, '?city=nerja&web=not_listed');
    expect(sin).toMatchObject({ status: 403 });
    const { d, rpc } = deps({ scopes: ['places:read'] });
    const r = await call(d, 'GET', '/v1/places', undefined, '?city=nerja&web=not_listed&chains=exclude&sector=personal_services&street=%20Pintada%20&limit=100');
    expect(r.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('establishments_search', {
      p_city: 'nerja', p_web: 'not_listed', p_chains: 'exclude', p_sector: 'personal_services', p_street: 'Pintada', p_limit: 100,
    });
    const cerca = await call(d, 'GET', '/v1/places', undefined, '?city=nerja&lat=36.7461&lon=-3.8772');
    expect(cerca.status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith('establishments_search', { p_city: 'nerja', p_lat: 36.7461, p_lon: -3.8772, p_radius_m: 500 });
  });

  it('places valida los parámetros antes de consultar', async () => {
    const { d, rpc } = deps({ scopes: ['places:read'] });
    for (const qs of ['', '?city=Nerja!', '?city=nerja&web=none', '?city=nerja&sector=x', '?city=nerja&chains=yes', '?city=nerja&postcode=297',
      '?city=nerja&zone=1', '?city=nerja&lat=36.7', '?city=nerja&radius=100', '?city=nerja&lat=a&lon=1', '?city=nerja&lat=36.7&lon=-3.8&radius=9000',
      '?city=nerja&limit=0', '?city=nerja&limit=501', '?city=nerja&offset=-1', `?city=nerja&q=${'x'.repeat(81)}`]) {
      const r = await call(d, 'GET', '/v1/places', undefined, qs);
      expect(r.status, qs).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it('zones lista las zonas del municipio', async () => {
    const { d, rpc } = deps({ scopes: ['places:read'] });
    expect((await call(d, 'GET', '/v1/zones', undefined, '?city=torrox')).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('zones_list', { p_city: 'torrox' });
    expect((await call(d, 'GET', '/v1/zones')).status).toBe(400);
  });

  it('prospects: 20 locales repartidos entre municipios, con parámetros validados', async () => {
    const { d, rpc } = deps({ scopes: ['places:read'] });
    expect((await call(d, 'GET', '/v1/prospects', undefined, '?cities=nerja,torrox,nerja')).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith('digital_prospects', { p_cities: ['nerja', 'torrox'], p_limit: 20, p_per_need: 3, p_offset: 0, p_needs: null, p_sector: null, p_include_marked: false });
    expect((await call(d, 'GET', '/v1/prospects')).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith('digital_prospects', { p_cities: null, p_limit: 20, p_per_need: 3, p_offset: 0, p_needs: null, p_sector: null, p_include_marked: false });
    for (const qs of ['?cities=', '?cities=Nerja!', '?limit=0', '?limit=101', '?per_need=x']) {
      expect((await call(d, 'GET', '/v1/prospects', undefined, qs)).status, qs).toBe(400);
    }
    expect((await call(deps().d, 'GET', '/v1/prospects')).status).toBe(403);
  });

  it('un municipio sin datos se dice con un 404, no con un error interno ni una lista vacía', async () => {
    const rpc = vi.fn(async (fn: string) => (fn === 'ai_cities' ? [{ id: 'nerja' }, { id: 'torrox' }] : { items: [] }));
    const { d } = deps({ scopes: ['stats:read', 'places:read', 'compare:read', 'opportunities:read'], rpc });
    for (const [path, qs] of [['prospects', '?cities=nerja,madrid'], ['places', '?city=madrid'], ['stats', '?city=madrid'], ['zones', '?city=madrid'], ['compare', '?cities=nerja,madrid'], ['opportunities', '?city=madrid']]) {
      const r = await call(d, 'GET', `/v1/${path}`, undefined, qs);
      expect(r, path).toMatchObject({ status: 404, body: { error: { code: 'city_not_loaded', message: 'Todavía no hay datos de: madrid. Municipios disponibles: nerja, torrox' } } });
    }
    expect((await call(d, 'GET', '/v1/prospects', undefined, '?cities=torrox')).status).toBe(200);
  });

  it('prospects: siguientes páginas, filtro por necesidad/sector e incluir marcados', async () => {
    const { d, rpc } = deps({ scopes: ['places:read'] });
    expect((await call(d, 'GET', '/v1/prospects', undefined, '?cities=nerja&offset=20&need=citas,restauracion&sector=health&include_marked=true')).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith('digital_prospects', {
      p_cities: ['nerja'], p_limit: 20, p_per_need: 3, p_offset: 20, p_needs: ['citas', 'restauracion'], p_sector: 'health', p_include_marked: true,
    });
    for (const qs of ['?offset=-1', '?need=', '?need=vender', '?sector=x', '?include_marked=si']) {
      expect((await call(d, 'GET', '/v1/prospects', undefined, qs)).status, qs).toBe(400);
    }
  });

  it('marcar un prospecto exige prospects:write, valida y firma con el cliente autenticado', async () => {
    const id = '55555555-5555-4555-8555-555555555555';
    expect((await call(deps({ scopes: ['places:read'] }).d, 'POST', `/v1/prospects/est:${id}/status`, undefined, '', { status: 'contacted' })).status).toBe(403);
    const { d, rpc } = deps({ scopes: ['prospects:write'] });
    const r = await call(d, 'POST', `/v1/prospects/est:${id}/status`, undefined, '', { status: 'contacted' });
    expect(r.status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith('prospect_set_status_api', { p_establishment: id, p_status: 'contacted', p_client: 'client-1' });
    for (const [path, body] of [[`/v1/prospects/x/status`, { status: 'contacted' }], [`/v1/prospects/${id}/status`, { status: 'vendido' }], [`/v1/prospects/${id}/status`, null]] as const) {
      expect((await call(d, 'POST', path, undefined, '', body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await call(d, 'GET', `/v1/prospects/${id}/status`)).status).toBe(405);
    const missing = deps({ scopes: ['prospects:write'], rpc: async () => { throw new RpcError(404, 'x'); } });
    expect(await call(missing.d, 'POST', `/v1/prospects/${id}/status`, undefined, '', { status: 'client' })).toMatchObject({ status: 404, body: { error: { code: 'not_found' } } });
  });
});
