import { racha, type Dia } from "./calendario.ts";

/** Auge crece con los días de tratamiento completos. `dias` es la fuerza con la que llega a cada etapa. */
export const ETAPAS = [
  { dias: 0, nombre: "Medio dormida", estrena: "" },
  { dias: 1, nombre: "Despierta", estrena: "se despierta" },
  { dias: 3, nombre: "Con su cordón", estrena: "estrena el cordón" },
  { dias: 6, nombre: "En forma", estrena: "saca músculo" },
  { dias: 11, nombre: "Con capa", estrena: "estrena la capa" },
  { dias: 17, nombre: "Súper Auge", estrena: "levanta las pesas" },
] as const;
export const etapa = (fuerza: number) => ETAPAS.reduce((n, e, i) => (fuerza >= e.dias ? i : n), 0);

/**
 * Fuerza acumulada hasta el último día de la lista, que es hoy. Cada día completo suma uno; descansar y quedarse a medias ni suma ni resta.
 * Saltarse un día que tocaba baja una etapa, no a cero. Hoy no resta mientras quede día por delante.
 */
export function fuerza(ds: Dia[]): number {
  return ds.reduce((f, d, i) => {
    if (!d.previstas) return f;
    if (d.hechas >= d.previstas) return f + 1;
    return d.hechas || i === ds.length - 1 ? f : ETAPAS[Math.max(0, etapa(f) - 1)]!.dias;
  }, 0);
}
export function mascota(ds: Dia[]) {
  const f = fuerza(ds), n = etapa(f), sigue = ETAPAS[n + 1], ayer = ds.length ? etapa(fuerza([...ds.slice(0, -1), { ...ds.at(-1)!, previstas: 0, hechas: 0 }])) : 0;
  return { fuerza: f, etapa: n, racha: racha(ds), faltan: sigue ? sigue.dias - f : 0, parte: sigue ? (f - ETAPAS[n]!.dias) / (sigue.dias - ETAPAS[n]!.dias) : 1, estrena: sigue?.estrena ?? "", subeHoy: n > ayer };
}
