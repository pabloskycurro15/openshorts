import { z } from 'zod';
import { DataNature } from './provenance.ts';
import { OpportunityCategory, Score } from './scoring.ts';
import { Sector } from './taxonomy.ts';

/** Afirmación con su naturaleza explícita: hechos, estimaciones e hipótesis no se mezclan. */
export const Claim = z
  .object({
    text: z.string().min(1),
    nature: DataNature,
    /** Referencias a registros que la respaldan. Un `fact` sin referencias no es válido. */
    refs: z.array(z.string().min(1)),
  })
  .strict()
  .refine((c) => c.nature !== 'fact' || c.refs.length > 0, { message: 'Un hecho debe citar al menos un registro', path: ['refs'] });
export type Claim = z.infer<typeof Claim>;

export const OpportunityType = z.enum(['service_gap', 'underserved_segment', 'seasonal', 'quality_gap', 'location_gap', 'trend']);

/** Ficha de oportunidad: los 13 campos del requisito §5 + puntuaciones §8. */
export const Opportunity = z
  .object({
    id: z.uuid(),
    name: z.string().min(1),                       // 1
    description: z.string().min(1),                // 2
    cityId: z.string().min(1),                     // 3
    zoneId: z.uuid().nullable(),                   // 4
    sector: Sector,
    type: OpportunityType,
    detectedNeed: Claim,                           // 5
    evidence: z.array(Claim).min(1),               // 6
    dataUsed: z.array(z.string().min(1)).min(1),   // 7 (refs a fuentes/observaciones)
    competitors: z.array(z.uuid()),                // 8 (establecimientos)
    advantages: z.array(Claim),                    // 9
    risks: z.array(Claim),                         // 10
    barriers: z.array(Claim),                      // 11
    recommendations: z.array(Claim),               // 12
    analyzedAt: z.iso.datetime({ offset: true }),  // 13
    scores: z
      .object({ demand: Score, competition: Score, potential: Score, evidenceQuality: Score })
      .strict()
      .refine((s) => s.demand.kind === 'demand' && s.competition.kind === 'competition' && s.potential.kind === 'potential' && s.evidenceQuality.kind === 'evidence_quality', {
        message: 'Cada puntuación debe corresponder a su tipo',
      }),
    category: OpportunityCategory,
    /** Aviso fijo: una oportunidad es una hipótesis de estudio, no un negocio garantizado. */
    disclaimer: z.literal('hypothesis_for_study'),
  })
  .strict();
export type Opportunity = z.infer<typeof Opportunity>;
