import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { fetchDataCenter, fetchMapFeatures, runIngestNow } from './geo'
import { readMapStyleUrl, DEFAULT_MAP_STYLE_URL } from '../config/env'

const client = (rpc: unknown, invoke?: unknown) => ({
  rpc: async () => rpc,
  functions: { invoke: async () => invoke },
}) as unknown as SupabaseClient

describe('RPC de la Fase 4', () => {
  it('sin cliente: no configurado (nunca datos de ejemplo)', async () => {
    expect(await fetchDataCenter(null)).toEqual({ state: 'unconfigured' })
  })
  it('null (ciudad desconocida o sin permiso) y forma inválida son errores explícitos', async () => {
    expect(await fetchMapFeatures(client({ data: null, error: null }), 'x')).toMatchObject({ state: 'error', message: expect.stringMatching(/sin resultado/) })
    expect(await fetchDataCenter(client({ data: { foo: 1 }, error: null }))).toMatchObject({ state: 'error', message: expect.stringMatching(/no válida/) })
    expect(await fetchDataCenter(client({ data: null, error: { message: 'permission denied' } }))).toEqual({ state: 'error', message: 'permission denied' })
  })
})

describe('runIngestNow', () => {
  it('extrae el mensaje de error del cuerpo de la función', async () => {
    const context = new Response(JSON.stringify({ error: 'Acceso restringido al administrador' }), { status: 403 })
    const r = await runIngestNow(client(null, { data: null, error: { message: 'Edge Function returned a non-2xx status code', context } }), 'junta.rta', 'nerja')
    expect(r).toEqual({ ok: false, message: 'Acceso restringido al administrador' })
  })
  it('resultado de la ejecución y omisión por programación desactivada', async () => {
    expect(await runIngestNow(client(null, { data: { status: 'partial', error: 'Límite no actualizado' }, error: null }), 's', 'c'))
      .toEqual({ ok: true, status: 'partial', detail: 'Límite no actualizado' })
    expect(await runIngestNow(client(null, { data: { skipped: true, reason: 'Programación desactivada' }, error: null }), 's', 'c'))
      .toEqual({ ok: true, status: 'skipped', detail: 'Programación desactivada' })
  })
})

describe('estilo del mapa', () => {
  it('sólo acepta URLs https; si no, usa el estilo por defecto', () => {
    expect(readMapStyleUrl({})).toBe(DEFAULT_MAP_STYLE_URL)
    expect(readMapStyleUrl({ VITE_MAP_STYLE_URL: 'http://inseguro.example/style.json' })).toBe(DEFAULT_MAP_STYLE_URL)
    expect(readMapStyleUrl({ VITE_MAP_STYLE_URL: 'https://tiles.example/style.json' })).toBe('https://tiles.example/style.json')
  })
})
