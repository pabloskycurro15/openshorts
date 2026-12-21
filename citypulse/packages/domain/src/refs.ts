/**
 * Referencias citables a registros de la base de datos. Las usan los informes PDF y la
 * API v1 para que toda cifra apunte a su observación, establecimiento, oportunidad,
 * ejecución de ingesta o fuente.
 */
import { z } from 'zod';

/** obs = indicator_observations, est = establishments, opp = opportunities, run = ingestion_runs, src = sources. */
export const REF_KINDS = ['obs', 'est', 'opp', 'run', 'src'] as const;
export type RefKind = (typeof REF_KINDS)[number];

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SOURCE_ID = '[a-z0-9_.-]{2,40}';
/** Una referencia aislada, p. ej. `obs:<uuid>` o `src:ine.padron`. */
export const REF_PATTERN = new RegExp(`^(?:(?:obs|est|opp|run):${UUID}|src:${SOURCE_ID})$`);

export const Ref = z.string().regex(REF_PATTERN, 'Referencia no válida');
export type Ref = z.infer<typeof Ref>;

export function parseRef(ref: string): { kind: RefKind; id: string } | null {
  if (!REF_PATTERN.test(ref)) return null;
  const i = ref.indexOf(':');
  return { kind: ref.slice(0, i) as RefKind, id: ref.slice(i + 1) };
}

/** Referencias que aparecen en cualquier valor, recorriendo el JSON. */
export function collectRefs(value: unknown, into: Set<string> = new Set()): Set<string> {
  if (typeof value === 'string') { if (REF_PATTERN.test(value)) into.add(value); }
  else if (Array.isArray(value)) for (const v of value) collectRefs(v, into);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) collectRefs(v, into);
  return into;
}
