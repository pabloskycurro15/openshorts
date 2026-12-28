import { color, mezclar } from "./marca.ts";

export type TrazoIris = { d: string; color: string; encendido: boolean };
export type OpcionesIris = {
  /** Lado del lienzo cuadrado. */ lado: number;
  /** 0–1: parte del iris iluminada, en sentido horario desde arriba. */ progreso?: number;
  fibras?: number; semilla?: number;
  /** Radio de la pupila respecto al del iris. */ pupila?: number;
  claro?: string; oscuro?: string; apagado?: string;
};

const azar = (s: number) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const n = (v: number) => Math.round(v * 10) / 10;

/**
 * Dibuja el estroma del iris: fibras finas y casi parejas que llegan al limbo, y el
 * collarete (corona corta alrededor de la pupila). Cada sesión completada ilumina una
 * parte: es a la vez la imagen de la marca y el indicador de progreso. Las fibras se
 * agrupan en pocos trazos por color para que el móvil pinte pocos nodos.
 */
export function iris(o: OpcionesIris): TrazoIris[] {
  const { lado, progreso = 1, fibras = 168, semilla = 7, pupila = 0.36 } = o;
  const claro = o.claro ?? color.azul300, oscuro = o.oscuro ?? color.morado500, apagado = o.apagado ?? color.azul100;
  const r = azar(semilla), c = lado / 2, R = c * 0.95, tramos = 24;
  const grupos = new Map<string, TrazoIris>();
  const fibra = (t: number, desde: number, hasta: number, brillo: number) => {
    const a = t * Math.PI * 2 - Math.PI / 2, giro = (r() - 0.5) * 0.13;
    const p = (rad: number, ang: number) => `${n(c + Math.cos(ang) * rad)} ${n(c + Math.sin(ang) * rad)}`;
    const d = `M${p(R * desde, a)}Q${p((R * (desde + hasta)) / 2, a + giro)} ${p(R * hasta, a + giro * 0.3)}`;
    const encendido = t <= progreso, tramo = Math.floor(t * tramos), clave = encendido ? `${brillo}-${tramo}` : "a";
    const g = grupos.get(clave);
    if (g) { g.d += d; return; }
    const base = mezclar(claro, oscuro, (1 - Math.cos(((tramo + 0.5) / tramos) * Math.PI * 2)) / 2);
    grupos.set(clave, { d, encendido, color: encendido ? (brillo ? mezclar(base, "#FFFFFF", 0.45) : base) : apagado });
  };
  for (let i = 0; i < fibras; i++) {
    const t = (i + 0.2 + r() * 0.6) / fibras;
    fibra(t, pupila + 0.02 + r() * 0.12, 0.93 + r() * 0.07, 0);
    // Collarete: en los iris grandes, una de cada dos fibras lleva una corta y más clara encima.
    if (fibras > 90 && i % 2 === 0) fibra(t, pupila + 0.015, pupila + (1 - pupila) * (0.2 + r() * 0.16), 1);
  }
  return [...grupos.values()];
}
