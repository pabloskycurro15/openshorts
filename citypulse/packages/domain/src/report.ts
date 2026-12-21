/**
 * Informes (Fase 8): construcción PURA del documento a partir de datos almacenados.
 * El documento es un modelo neutro (títulos, párrafos, tablas, gráficos, afirmaciones y
 * fuentes) que la Edge Function `reports` pinta en PDF. Aquí no se inventa nada:
 * cada cifra procede de una entrada con referencia, y las fuentes del informe son
 * exactamente las referencias usadas (resueltas en la BD antes de pintar).
 */
import { z } from 'zod';
import { collectRefs } from './assistant.ts';
import { DataNature } from './provenance.ts';
import { SECTOR_LABEL, Sector } from './taxonomy.ts';

export const ReportKind = z.enum(['opportunity', 'comparison', 'sector', 'territorial', 'research']);
export type ReportKind = z.infer<typeof ReportKind>;

export const REPORT_KIND_LABEL: Record<ReportKind, string> = {
  opportunity: 'Informe de oportunidad',
  comparison: 'Comparación de municipios',
  sector: 'Análisis sectorial',
  territorial: 'Informe territorial',
  research: 'Informe de investigación',
};

const CityId = z.string().regex(/^[a-z0-9-]{2,40}$/);
const Uuid = z.uuid();

/** Parámetros de cada tipo de informe (validados en la función y en la web). */
export const ReportRequest = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('territorial'), city: CityId }).strict(),
  z.object({ kind: z.literal('comparison'), cities: z.array(CityId).min(2).max(6) }).strict(),
  z.object({ kind: z.literal('sector'), sector: Sector, cities: z.array(CityId).min(1).max(6) }).strict(),
  z.object({ kind: z.literal('opportunity'), opportunityId: Uuid }).strict(),
  z.object({ kind: z.literal('research'), runId: Uuid }).strict(),
]);
export type ReportRequest = z.infer<typeof ReportRequest>;

// ---------------------------------------------------------------------------
// Modelo de documento
// ---------------------------------------------------------------------------

export type ReportBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string; muted?: boolean }
  | { type: 'table'; columns: string[]; rows: string[][]; align?: ('left' | 'right')[] }
  | { type: 'bars'; title: string; unit: string; items: { label: string; value: number }[] }
  | { type: 'line'; title: string; unit: string; points: { label: string; value: number }[] }
  | { type: 'claims'; items: { text: string; nature: DataNature; refs: string[] }[] };

export interface ReportDoc {
  kind: ReportKind;
  title: string;
  subtitle: string;
  generatedAt: string;
  /** Fecha más reciente de los datos usados (no la de generación). */
  dataAsOf: string;
  blocks: ReportBlock[];
  /** Referencias usadas, en orden; la función las resuelve y las imprime como fuentes. */
  refs: string[];
  disclaimer: string;
}

const DISCLAIMER = 'Informe generado por CITYPULSE con datos almacenados de fuentes públicas. Cada cifra cita su registro; '
  + 'las estimaciones y las hipótesis se señalan como tales. La ausencia de registros no implica ausencia de negocios. '
  + 'Las oportunidades son hipótesis de estudio, no negocios garantizados.';

// ---------------------------------------------------------------------------
// Entradas (forma de las RPC ai_* / opportunity_detail / report_research)
// ---------------------------------------------------------------------------

const Src = z.object({ ref: z.string(), name: z.string(), publisher: z.string() });
export const IndicatorRow = z.object({
  ref: z.string(), code: z.string(), name: z.string(), topic: z.string(), unit: z.string(), value: z.number(),
  periodStart: z.string(), periodEnd: z.string(), nature: DataNature, method: z.string().nullable(),
  source: Src, retrievedAt: z.string(),
});
export const LatestIndicators = z.object({ city: z.string(), indicators: z.array(IndicatorRow) });
export const Series = z.object({
  city: z.string(), code: z.string(), definition: z.object({ name: z.string(), unit: z.string() }).nullable(),
  points: z.array(z.object({ ref: z.string(), periodStart: z.string(), periodEnd: z.string(), value: z.number(), nature: DataNature })),
});
export const SectorCounts = z.object({
  city: z.string(),
  population: z.object({ ref: z.string(), value: z.number(), periodEnd: z.string() }).nullable(),
  sectors: z.array(z.object({ sector: z.string(), registered: z.number(), sources: z.array(z.string()) })),
});
const ClaimIn = z.object({ text: z.string(), nature: DataNature, refs: z.array(z.string()) });
const ScoreIn = z.object({ status: z.string(), value: z.number().nullable(), methodVersion: z.string() }).passthrough();
export const OpportunityItem = z.object({
  ref: z.string(), name: z.string(), city: z.string(), sector: z.string(), category: z.string(), description: z.string(),
  scores: z.record(z.string(), ScoreIn),
});
export const Opportunities = z.object({ items: z.array(OpportunityItem) });
export const CityRow = z.object({ id: z.string(), name: z.string() });

export const OpportunityDetailIn = z.object({
  id: z.string(), name: z.string(), description: z.string(), cityId: z.string(), cityName: z.string(), sector: z.string(), type: z.string(),
  detectedNeed: ClaimIn, evidence: z.array(ClaimIn), advantages: z.array(ClaimIn), risks: z.array(ClaimIn), barriers: z.array(ClaimIn),
  recommendations: z.array(ClaimIn), analyzedAt: z.string(), category: z.string(), status: z.string(), competitorCount: z.number(),
  scores: z.record(z.string(), ScoreIn.extend({ missingInputs: z.array(z.string()).optional() })),
  sources: z.array(z.object({ ref: z.string(), retrievedAt: z.string().nullable().optional() }).passthrough()),
});
export type OpportunityDetailIn = z.infer<typeof OpportunityDetailIn>;

export const ResearchIn = z.object({
  runId: z.string(), question: z.string(), model: z.string(), status: z.string(), startedAt: z.string(), finishedAt: z.string().nullable(),
  answer: z.object({ text: z.string(), refs: z.array(z.object({ ref: z.string(), label: z.string() })) }).nullable(),
  findings: z.array(z.object({ agent: z.string(), status: z.string(), findings: z.array(ClaimIn), dataGaps: z.array(z.string()) })),
});
export type ResearchIn = z.infer<typeof ResearchIn>;

// ---------------------------------------------------------------------------
// Formato (es-ES, determinista)
// ---------------------------------------------------------------------------

export function formatNumber(v: number, unit = ''): string {
  const digits = Math.abs(v) >= 100 || Number.isInteger(v) ? 0 : Math.abs(v) >= 10 ? 1 : 2;
  const s = v.toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: digits, useGrouping: 'always' } as Intl.NumberFormatOptions);
  return unit ? `${s} ${unit}` : s;
}

export function formatPeriodLabel(start: string, end: string): string {
  const s = start.slice(0, 10); const e = end.slice(0, 10);
  if (s.slice(5) === '01-01' && e.slice(5) === '12-31' && s.slice(0, 4) === e.slice(0, 4)) return s.slice(0, 4);
  if (s === e) return s;
  if (s.slice(0, 7) === e.slice(0, 7)) return s.slice(0, 7);
  return `${s} – ${e}`;
}

const NATURE_ES: Record<DataNature, string> = { fact: 'Hecho', estimate: 'Estimación', hypothesis: 'Hipótesis' };
export const natureLabel = (n: DataNature) => NATURE_ES[n];
export const sectorName = (s: string) => (s in SECTOR_LABEL ? SECTOR_LABEL[s as Sector] : s);

const maxDate = (dates: (string | null | undefined)[], fallback: string) =>
  dates.filter((d): d is string => Boolean(d)).sort().at(-1) ?? fallback;

function finish(doc: Omit<ReportDoc, 'refs' | 'disclaimer'>, extraRefs: Iterable<string> = []): ReportDoc {
  const refs = new Set<string>(extraRefs);
  for (const b of doc.blocks) {
    if (b.type === 'claims') for (const c of b.items) for (const r of c.refs) refs.add(r);
  }
  return { ...doc, refs: [...refs], disclaimer: DISCLAIMER };
}

function indicatorTable(rows: z.infer<typeof IndicatorRow>[]): ReportBlock {
  return {
    type: 'table', columns: ['Indicador', 'Valor', 'Periodo', 'Naturaleza', 'Fuente'], align: ['left', 'right', 'left', 'left', 'left'],
    rows: rows.map((i) => [i.name, formatNumber(i.value, i.unit), formatPeriodLabel(i.periodStart, i.periodEnd), natureLabel(i.nature), i.source.name]),
  };
}

// ---------------------------------------------------------------------------
// Constructores
// ---------------------------------------------------------------------------

export interface TerritorialInput {
  city: z.infer<typeof CityRow>;
  latest: z.infer<typeof LatestIndicators>;
  population: z.infer<typeof Series>;
  sectors: z.infer<typeof SectorCounts>;
  opportunities: z.infer<typeof Opportunities>;
}

export function buildTerritorialReport(input: TerritorialInput, now: string): ReportDoc {
  const { city, latest, population, sectors, opportunities } = input;
  const blocks: ReportBlock[] = [{ type: 'heading', text: 'Indicadores' }];
  blocks.push(latest.indicators.length ? indicatorTable(latest.indicators) : { type: 'paragraph', text: 'No hay indicadores almacenados para este municipio.', muted: true });
  const pts = [...population.points].reverse();
  if (pts.length >= 2) {
    blocks.push({ type: 'line', title: `${population.definition?.name ?? 'Población'} (${city.name})`, unit: population.definition?.unit ?? '', points: pts.map((p) => ({ label: p.periodStart.slice(0, 4), value: p.value })) });
  }
  blocks.push({ type: 'heading', text: 'Oferta registrada por sector' });
  blocks.push({ type: 'paragraph', text: 'Recuento de establecimientos REGISTRADOS en las fuentes cargadas; no es el total real de negocios.', muted: true });
  const top = sectors.sectors.slice(0, 12);
  if (top.length) {
    blocks.push({ type: 'bars', title: 'Establecimientos registrados', unit: 'establecimientos', items: top.map((s) => ({ label: sectorName(s.sector), value: s.registered })) });
    if (sectors.population) {
      blocks.push({
        type: 'table', columns: ['Sector', 'Registrados', 'Por 1.000 hab. (estimación)'], align: ['left', 'right', 'right'],
        rows: top.map((s) => [sectorName(s.sector), formatNumber(s.registered), formatNumber((s.registered / sectors.population!.value) * 1000)]),
      });
    }
  } else blocks.push({ type: 'paragraph', text: 'No hay establecimientos registrados.', muted: true });
  blocks.push({ type: 'heading', text: 'Oportunidades abiertas del radar' });
  if (opportunities.items.length) {
    blocks.push({
      type: 'table', columns: ['Oportunidad', 'Sector', 'Categoría', 'Potencial'], align: ['left', 'left', 'left', 'right'],
      rows: opportunities.items.map((o) => [o.name, sectorName(o.sector), o.category, o.scores.potential?.value == null ? 'sin datos' : String(o.scores.potential.value)]),
    });
  } else blocks.push({ type: 'paragraph', text: 'No hay oportunidades abiertas para este municipio.', muted: true });

  const extra = collectRefs([latest, population.points, sectors, opportunities]);
  return finish({
    kind: 'territorial', title: `Informe territorial: ${city.name}`, subtitle: 'Indicadores, oferta registrada y oportunidades',
    generatedAt: now, dataAsOf: maxDate(latest.indicators.map((i) => i.retrievedAt), now), blocks,
  }, extra);
}

export interface ComparisonInput { cities: { city: z.infer<typeof CityRow>; latest: z.infer<typeof LatestIndicators>; sectors: z.infer<typeof SectorCounts> }[] }

export function buildComparisonReport(input: ComparisonInput, now: string): ReportDoc {
  const names = input.cities.map((c) => c.city.name);
  const codes = new Map<string, { name: string; unit: string }>();
  for (const c of input.cities) for (const i of c.latest.indicators) if (!codes.has(i.code)) codes.set(i.code, { name: i.name, unit: i.unit });
  const rows = [...codes.entries()].map(([code, def]) => [
    def.name,
    ...input.cities.map((c) => {
      const i = c.latest.indicators.find((x) => x.code === code);
      return i ? `${formatNumber(i.value, def.unit)} (${formatPeriodLabel(i.periodStart, i.periodEnd)})` : 'sin datos';
    }),
  ]);
  const blocks: ReportBlock[] = [
    { type: 'heading', text: 'Indicadores (último periodo disponible de cada municipio)' },
    { type: 'paragraph', text: 'Los periodos pueden diferir entre municipios: compárense con cautela.', muted: true },
    rows.length ? { type: 'table', columns: ['Indicador', ...names], rows, align: ['left', ...names.map(() => 'right' as const)] } : { type: 'paragraph', text: 'Sin indicadores almacenados.', muted: true },
  ];
  const pop = input.cities.map((c) => ({ c, p: c.latest.indicators.find((i) => i.code === 'population.total') }));
  if (pop.every((x) => x.p)) blocks.push({ type: 'bars', title: 'Población (padrón)', unit: 'habitantes', items: pop.map((x) => ({ label: x.c.city.name, value: x.p!.value })) });
  const sectorsAll = [...new Set(input.cities.flatMap((c) => c.sectors.sectors.map((s) => s.sector)))];
  if (sectorsAll.length && input.cities.every((c) => c.sectors.population)) {
    blocks.push({ type: 'heading', text: 'Oferta registrada por 1.000 habitantes (estimación)' });
    blocks.push({
      type: 'table', columns: ['Sector', ...names], align: ['left', ...names.map(() => 'right' as const)],
      rows: sectorsAll.map((s) => [sectorName(s), ...input.cities.map((c) => {
        const n = c.sectors.sectors.find((x) => x.sector === s)?.registered ?? 0;
        return formatNumber((n / c.sectors.population!.value) * 1000);
      })]),
    });
  }
  const extra = collectRefs(input.cities.map((c) => [c.latest, c.sectors]));
  return finish({
    kind: 'comparison', title: `Comparación: ${names.join(' · ')}`, subtitle: 'Indicadores y oferta registrada',
    generatedAt: now, dataAsOf: maxDate(input.cities.flatMap((c) => c.latest.indicators.map((i) => i.retrievedAt)), now), blocks,
  }, extra);
}

export interface SectorInput {
  sector: string;
  cities: { city: z.infer<typeof CityRow>; sectors: z.infer<typeof SectorCounts>; establishments: { total: number; items: { ref: string; name: string | null }[] } }[];
  opportunities: z.infer<typeof Opportunities>;
}

export function buildSectorReport(input: SectorInput, now: string): ReportDoc {
  const label = sectorName(input.sector);
  const blocks: ReportBlock[] = [
    { type: 'heading', text: 'Oferta registrada' },
    { type: 'paragraph', text: 'Establecimientos REGISTRADOS en las fuentes cargadas; la cobertura de OpenStreetMap es incompleta.', muted: true },
    {
      type: 'table', columns: ['Municipio', 'Registrados', 'Población', 'Por 1.000 hab. (estimación)'], align: ['left', 'right', 'right', 'right'],
      rows: input.cities.map((c) => {
        const n = c.sectors.sectors.find((s) => s.sector === input.sector)?.registered ?? 0;
        const p = c.sectors.population?.value;
        return [c.city.name, formatNumber(n), p ? formatNumber(p) : 'sin datos', p ? formatNumber((n / p) * 1000) : 'sin datos'];
      }),
    },
  ];
  if (input.cities.length > 1) {
    blocks.push({ type: 'bars', title: `${label}: registrados`, unit: 'establecimientos', items: input.cities.map((c) => ({ label: c.city.name, value: c.sectors.sectors.find((s) => s.sector === input.sector)?.registered ?? 0 })) });
  }
  blocks.push({ type: 'heading', text: 'Oportunidades abiertas del sector' });
  blocks.push(input.opportunities.items.length
    ? { type: 'table', columns: ['Oportunidad', 'Municipio', 'Categoría'], rows: input.opportunities.items.map((o) => [o.name, o.city, o.category]) }
    : { type: 'paragraph', text: 'No hay oportunidades abiertas en este sector.', muted: true });
  const extra = collectRefs([input.cities.map((c) => [c.sectors.population, c.sectors.sectors.find((s) => s.sector === input.sector)]), input.opportunities]);
  return finish({
    kind: 'sector', title: `Análisis sectorial: ${label}`, subtitle: input.cities.map((c) => c.city.name).join(' · '),
    generatedAt: now, dataAsOf: now, blocks,
  }, extra);
}

/** Las referencias del radar usan `indicator_observations:<id>` / `ingestion_runs:<id>`. */
export function normalizeRadarRef(ref: string): string {
  if (ref.startsWith('indicator_observations:')) return `obs:${ref.slice(23)}`;
  if (ref.startsWith('ingestion_runs:')) return `run:${ref.slice(15)}`;
  return ref;
}

export function buildOpportunityReport(o: OpportunityDetailIn, now: string): ReportDoc {
  const fix = (c: z.infer<typeof ClaimIn>) => ({ ...c, refs: c.refs.map(normalizeRadarRef) });
  const section = (title: string, items: z.infer<typeof ClaimIn>[]): ReportBlock[] => [
    { type: 'heading', text: title },
    items.length ? { type: 'claims', items: items.map(fix) } : { type: 'paragraph', text: 'Sin elementos.', muted: true },
  ];
  const scoreRows = Object.entries(o.scores).map(([k, s]) => [k, s.value == null ? 'datos insuficientes' : String(s.value), s.methodVersion, (s.missingInputs ?? []).join(', ') || '—']);
  const blocks: ReportBlock[] = [
    { type: 'paragraph', text: o.description },
    { type: 'table', columns: ['Municipio', 'Sector', 'Tipo', 'Categoría', 'Estado', 'Competidores registrados'], rows: [[o.cityName, sectorName(o.sector), o.type, o.category, o.status, String(o.competitorCount)]] },
    ...section('Necesidad detectada', [o.detectedNeed]),
    ...section('Evidencia', o.evidence),
    { type: 'heading', text: 'Puntuaciones (deterministas, versionadas)' },
    { type: 'table', columns: ['Puntuación', 'Valor', 'Método', 'Entradas que faltan'], rows: scoreRows, align: ['left', 'right', 'left', 'left'] },
    { type: 'bars', title: 'Puntuaciones (0–100)', unit: 'puntos', items: Object.entries(o.scores).filter(([, s]) => s.value != null).map(([k, s]) => ({ label: k, value: s.value! })) },
    ...section('Ventajas', o.advantages),
    ...section('Riesgos', o.risks),
    ...section('Barreras', o.barriers),
    ...section('Recomendaciones', o.recommendations),
  ];
  return finish({
    kind: 'opportunity', title: o.name, subtitle: `Informe de oportunidad · ${o.cityName} · análisis ${o.analyzedAt.slice(0, 10)}`,
    generatedAt: now, dataAsOf: maxDate(o.sources.map((s) => s.retrievedAt ?? null), o.analyzedAt), blocks,
  }, o.sources.map((s) => normalizeRadarRef(s.ref)));
}

export function buildResearchReport(r: ResearchIn, now: string): ReportDoc {
  const blocks: ReportBlock[] = [
    { type: 'heading', text: 'Pregunta' },
    { type: 'paragraph', text: r.question },
    { type: 'heading', text: 'Respuesta del asistente' },
  ];
  if (r.answer) {
    for (const para of r.answer.text.split(/\n+/).map((s) => s.trim()).filter(Boolean)) blocks.push({ type: 'paragraph', text: para.replace(/^#+\s*/, '') });
  } else blocks.push({ type: 'paragraph', text: 'La ejecución no produjo respuesta.', muted: true });
  for (const f of r.findings) {
    blocks.push({ type: 'heading', text: `Agente ${f.agent} (${f.status})` });
    blocks.push(f.findings.length ? { type: 'claims', items: f.findings } : { type: 'paragraph', text: 'Sin hallazgos verificados.', muted: true });
    if (f.dataGaps.length) blocks.push({ type: 'paragraph', text: `Lagunas de datos: ${f.dataGaps.join(' · ')}`, muted: true });
  }
  blocks.push({ type: 'paragraph', text: `Modelo ${r.model}; ejecución ${r.runId} (${r.status}).`, muted: true });
  return finish({
    kind: 'research', title: 'Informe de investigación', subtitle: r.question.slice(0, 120),
    generatedAt: now, dataAsOf: r.finishedAt ?? r.startedAt, blocks,
  }, r.answer?.refs.map((x) => x.ref) ?? []);
}
