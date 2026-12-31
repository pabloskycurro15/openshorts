// Pequeñas ayudas para las pantallas del juego. Todo el texto entra como texto, nunca como HTML.
type Hijo = Node | string | null | undefined | false;
type Atributos = { class?: string; onclick?: () => void; [k: string]: unknown };
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, a: Atributos = {}, ...hijos: (Hijo | Hijo[])[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a)) if (k === "class") e.className = String(v); else if (k === "onclick") e.addEventListener("click", v as () => void); else if (typeof v === "boolean") { if (v) e.setAttribute(k, ""); } else if (v !== undefined) e.setAttribute(k, String(v));
  e.append(...hijos.flat().filter((x): x is Node | string => !!x)); return e;
}
export function dibujo(caja: string, ...formas: [string, Record<string, string | number>][]) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", caja); s.setAttribute("aria-hidden", "true");
  for (const [tag, a] of formas) { const f = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(a)) f.setAttribute(k, String(v)); s.append(f); }
  return s;
}
const trazo = (d: string) => { const s = dibujo("0 0 24 24", ["path", { d, fill: "none", stroke: "currentColor", "stroke-width": 2.6, "stroke-linecap": "round", "stroke-linejoin": "round" }]); s.setAttribute("width", "24"); s.setAttribute("height", "24"); return s; };
export const icono = { cerrar: () => trazo("M6 6l12 12M18 6L6 18"), sonido: () => trazo("M4 10v4h4l5 4V6L8 10H4M16.5 9.5a4 4 0 010 5M19 7a8 8 0 010 10"), mudo: () => trazo("M4 10v4h4l5 4V6L8 10H4M17 10l4 4M21 10l-4 4"), izquierda: () => trazo("M15 5l-7 7 7 7"), derecha: () => trazo("M9 5l7 7-7 7") };
export const estrella = (llena: boolean, i = 0) => { const s = dibujo("0 0 24 24", ["path", { d: "M12 2.2l2.95 6.2 6.75.85-4.95 4.7 1.27 6.75L12 17.4l-6.02 3.3 1.27-6.75L2.3 9.25l6.75-.85z", fill: llena ? "#9A2F92" : "#E3DCE8", stroke: llena ? "#72246C" : "#D3C9DA", "stroke-width": 1, "stroke-linejoin": "round" }]); s.style.animationDelay = `${0.15 + i * 0.18}s`; return s; };
export const alAzar = <T,>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)]!;
export const barajar = <T,>(l: readonly T[]) => l.map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
/** Sonidos cortos hechos en el momento, sin archivos. */
export class Sonido {
  private c?: AudioContext; mudo = false;
  despertar() { try { this.c ??= new AudioContext(); void this.c.resume(); } catch { /* sin sonido */ } }
  private nota(f: number, en: number, dura: number, tipo: OscillatorType = "sine", fuerza = 0.11) { const c = this.c; if (!c || this.mudo || c.state !== "running") return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + en; o.type = tipo; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(fuerza, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0006, t + dura); o.connect(g).connect(c.destination); o.start(t); o.stop(t + dura + 0.02); }
  toque() { this.nota(620, 0, 0.09); } bien() { this.nota(660, 0, 0.13); this.nota(990, 0.08, 0.2); } mal() { this.nota(220, 0, 0.18, "triangle", 0.09); } logro() { [523, 659, 784, 1047].forEach((f, i) => this.nota(f, i * 0.11, 0.34)); } paso() { this.nota(120 + Math.random() * 25, 0, 0.05, "triangle", 0.035); }
  cerrar() { void this.c?.close().catch(() => undefined); }
}
