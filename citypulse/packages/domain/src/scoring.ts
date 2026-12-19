import { z } from 'zod';

/**
 * Puntuaciones de oportunidad (requisito §8).
 * IMPORTANTE: son índices ordinales 0–100 calculados de forma DETERMINISTA por código
 * versionado a partir de datos almacenados. NO son probabilidades y NO los genera la IA.
 * La IA puede explicarlos, nunca inventarlos.
 */
export const ScoreKind = z.enum(['demand', 'competition', 'potential', 'evidence_quality']);
export type ScoreKind = z.infer<typeof ScoreKind>;

export const ScoreInput = z
  .object({
    name: z.string().min(1),
    value: z.number().finite(),
    /** Referencia a la observación/registro usado (p. ej. `indicator_observations:<uuid>`). */
    ref: z.string().min(1),
  })
  .strict();
export type ScoreInput = z.infer<typeof ScoreInput>;

export const Score = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('computed'),
      kind: ScoreKind,
      value: z.number().int().min(0).max(100),
      methodVersion: z.string().min(1),
      inputs: z.array(ScoreInput).min(1),
      /** Entradas opcionales que faltaban: el valor es calculable pero menos robusto. */
      missingInputs: z.array(z.string()),
    })
    .strict(),
  z
    .object({
      status: z.literal('insufficient_data'),
      kind: ScoreKind,
      value: z.null(),
      methodVersion: z.string().min(1),
      inputs: z.array(ScoreInput),
      /** Entradas obligatorias ausentes: motivo por el que NO se calcula. */
      missingInputs: z.array(z.string()).min(1),
    })
    .strict(),
]);
export type Score = z.infer<typeof Score>;

export interface ScoreMethod {
  kind: ScoreKind;
  version: string;
  required: readonly string[];
  optional: readonly string[];
  /** Función pura: recibe entradas por nombre y devuelve un valor 0–100 sin redondear. */
  compute: (inputs: Readonly<Record<string, number>>) => number;
}

/**
 * Ejecuta un método de puntuación. Si falta cualquier entrada obligatoria,
 * devuelve `insufficient_data` en lugar de rellenar con supuestos.
 */
export function runScoreMethod(method: ScoreMethod, available: readonly ScoreInput[]): Score {
  const byName = new Map(available.map((i) => [i.name, i]));
  const missingRequired = method.required.filter((n) => !byName.has(n));
  const used = [...method.required, ...method.optional].flatMap((n) => {
    const i = byName.get(n);
    return i ? [i] : [];
  });
  if (missingRequired.length > 0) {
    return { status: 'insufficient_data', kind: method.kind, value: null, methodVersion: method.version, inputs: used, missingInputs: missingRequired };
  }
  const raw = method.compute(Object.fromEntries(used.map((i) => [i.name, i.value])));
  if (!Number.isFinite(raw)) {
    throw new Error(`El método ${method.kind}@${method.version} devolvió un valor no finito`);
  }
  return {
    status: 'computed',
    kind: method.kind,
    value: Math.round(Math.min(100, Math.max(0, raw))),
    methodVersion: method.version,
    inputs: used,
    missingInputs: method.optional.filter((n) => !byName.has(n)),
  };
}

export const OpportunityCategory = z.enum(['high', 'medium', 'low', 'insufficient_evidence']);
export type OpportunityCategory = z.infer<typeof OpportunityCategory>;

/** Umbral mínimo de calidad de evidencia para asignar categoría de potencial. */
export const MIN_EVIDENCE_QUALITY = 40;

/**
 * Categoría general. Sin evidencia suficiente no se categoriza el potencial,
 * aunque el potencial se haya podido calcular.
 */
export function categorize(potential: Score, evidenceQuality: Score): OpportunityCategory {
  if (evidenceQuality.status !== 'computed' || evidenceQuality.value < MIN_EVIDENCE_QUALITY) return 'insufficient_evidence';
  if (potential.status !== 'computed') return 'insufficient_evidence';
  if (potential.value >= 70) return 'high';
  if (potential.value >= 40) return 'medium';
  return 'low';
}
