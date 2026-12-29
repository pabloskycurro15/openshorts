import type { Dia } from "./calendario.ts";

/** Lo que Auge puede ponerse. `dias` son los días completos que hacen falta. La base de datos tiene la misma lista y es la que decide (migración 11). */
export const PREMIOS = {
  gorra: { tipo: "accesorio", nombre: "Gorra", dias: 2 },
  mar: { tipo: "color", nombre: "Color mar", dias: 4 },
  pajarita: { tipo: "accesorio", nombre: "Pajarita", dias: 6 },
  gafas: { tipo: "accesorio", nombre: "Gafas de estrella", dias: 8 },
  frambuesa: { tipo: "color", nombre: "Color frambuesa", dias: 10 },
  fiesta: { tipo: "accesorio", nombre: "Gorro de fiesta", dias: 13 },
  auriculares: { tipo: "accesorio", nombre: "Auriculares", dias: 16 },
  noche: { tipo: "color", nombre: "Color noche", dias: 20 },
  mago: { tipo: "accesorio", nombre: "Sombrero de mago", dias: 25 },
  arcoiris: { tipo: "color", nombre: "Color arcoíris", dias: 30 },
  corona: { tipo: "accesorio", nombre: "Corona", dias: 40 },
  astronauta: { tipo: "accesorio", nombre: "Casco de astronauta", dias: 60 },
} as const satisfies Record<string, { tipo: "accesorio" | "color"; nombre: string; dias: number }>;
export type IdPremio = keyof typeof PREMIOS;
export type TipoPremio = (typeof PREMIOS)[IdPremio]["tipo"];
export const LISTA_PREMIOS = (Object.keys(PREMIOS) as IdPremio[]).map((id) => ({ id, ...PREMIOS[id] }));
export const esPremio = (x: string | null | undefined, tipo: TipoPremio): x is IdPremio => !!x && Object.hasOwn(PREMIOS, x) && PREMIOS[x as IdPremio].tipo === tipo;

/** Días con todo lo previsto hecho. A diferencia de la fuerza de Auge, no baja nunca: un premio ganado no se pierde. */
export const diasCompletos = (ds: Dia[]) => ds.filter((d) => d.previstas > 0 && d.hechas >= d.previstas).length;
export const siguientePremio = (dias: number) => LISTA_PREMIOS.find((p) => p.dias > dias) ?? null;
