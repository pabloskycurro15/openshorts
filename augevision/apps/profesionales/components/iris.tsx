"use client";
// Se dibuja en el cliente y en el servidor con la misma semilla: así viajan cuatro números y no cientos de trazos.
import { iris, type OpcionesIris } from "@augevision/core";

export function Iris({ clase, etiqueta, children, ...o }: Partial<OpcionesIris> & { clase?: string; etiqueta?: string; children?: React.ReactNode }) {
  const lado = o.lado ?? 200, c = lado / 2, fibras = o.fibras ?? 168, detalle = fibras > 90;
  return (
    <svg className={clase} viewBox={`0 0 ${lado} ${lado}`} role={etiqueta ? "img" : undefined} aria-label={etiqueta} aria-hidden={etiqueta ? undefined : true}>
      {iris({ ...o, lado }).map((t, i) => <path key={i} d={t.d} stroke={t.color} strokeWidth={Math.max(1.2, (lado / fibras) * 0.95)} strokeLinecap="round" fill="none" />)}
      {detalle && <><circle cx={c} cy={c} r={c * 0.955} fill="none" stroke={o.oscuro ?? "#72246C"} strokeOpacity=".5" strokeWidth={lado * 0.016} />{!children && !etiqueta && <path d={reflejo(c)} fill="#fff" stroke="#fff" strokeWidth={lado * 0.012} strokeLinejoin="round" opacity=".92" />}</>}
      {children}
    </svg>
  );
}

/** Reflejo de una ventana sobre la córnea: la única luz blanca de la imagen. */
const reflejo = (c: number) => { const p = (a: number, r: number) => `${(c + Math.cos(a) * r * c).toFixed(1)} ${(c + Math.sin(a) * r * c).toFixed(1)}`, k = c * 0.44, j = c * 0.26; return `M${p(-2.62, 0.44)}A${k} ${k} 0 0 1 ${p(-2.02, 0.44)}L${p(-2.02, 0.26)}A${j} ${j} 0 0 0 ${p(-2.62, 0.26)}Z`; };

/** Iris pequeño que se ilumina según el cumplimiento; el dato siempre va también en texto. */
export function IrisDato({ valor, grande }: { valor: number | null; grande?: boolean }) {
  return (
    <span className={grande ? "iris-dato grande" : "iris-dato"}>
      <Iris lado={grande ? 160 : 44} fibras={grande ? 132 : 36} progreso={(valor ?? 0) / 100} pupila={grande ? 0.46 : 0.4} claro="#34657F" oscuro="#72246C" apagado="#BACCD5"><g /></Iris>
      <b>{valor === null ? "Sin datos" : `${valor} %`}</b>
    </span>
  );
}
