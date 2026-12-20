import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { callRpc } from './geo'

/** Contrato de `public.city_comparison()` (supabase/migrations/20261226000000_comparator.sql). */
const Nature = z.enum(['fact', 'estimate', 'hypothesis'])
const Obs = z.object({
  id: z.string(), code: z.string(), value: z.number(), nature: Nature, method: z.string().nullable(),
  periodStart: z.string(), periodEnd: z.string(), sourceId: z.string(), retrievedAt: z.string(),
})
const Point = z.object({ id: z.string(), periodStart: z.string(), periodEnd: z.string(), value: z.number(), nature: Nature, sourceId: z.string() })
const Position = z.array(z.number()).min(2)
const Boundary = z.union([
  z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(z.array(Position))) }),
  z.object({ type: z.literal('Polygon'), coordinates: z.array(z.array(Position)) }),
])
export type Boundary = z.infer<typeof Boundary>

export const ComparisonCity = z.object({
  id: z.string(),
  name: z.string(),
  ineCode: z.string(),
  area: z.object({ km2: z.number(), runId: z.string() }).nullable(),
  boundary: Boundary.nullable(),
  latest: z.array(Obs),
  population: z.array(Point),
  establishments: z.array(z.object({ sourceId: z.string(), runId: z.string(), total: z.number().int(), sectors: z.record(z.string(), z.number().int()) })),
  coverage: z.object({ official: z.number().int(), matched: z.number().int(), rtaRunId: z.string().nullable(), osmRunId: z.string().nullable() }).nullable(),
})
export type ComparisonCity = z.infer<typeof ComparisonCity>

export const CityComparison = z.object({
  generatedAt: z.string(),
  definitions: z.array(z.object({ code: z.string(), name: z.string(), unit: z.string(), topic: z.string(), description: z.string(), hasData: z.boolean() })),
  sources: z.array(z.object({ id: z.string(), name: z.string(), publisher: z.string(), homepage: z.string(), license: z.string(), attribution: z.string() })),
  runs: z.array(z.object({ id: z.string(), sourceId: z.string(), cityId: z.string().nullable(), startedAt: z.string().nullable(), finishedAt: z.string().nullable(), dataAt: z.string().nullable() })),
  cities: z.array(ComparisonCity),
})
export type CityComparison = z.infer<typeof CityComparison>

export const fetchCityComparison = (c: SupabaseClient | null) => callRpc(c, 'city_comparison', undefined, CityComparison)
