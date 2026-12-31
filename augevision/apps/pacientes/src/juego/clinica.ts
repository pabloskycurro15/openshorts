// El local de Augevisión en 3D, sacado del vídeo y de las fotografías de la clínica: fachada, recepción con la escalera,
// pasillo y gabinete abajo; por la escalera, galería, sala amplia, sala de terapia y zona de postura.
// Medidas en metros; x hacia la derecha, z hacia la calle, y hacia arriba (la planta alta empieza en PISO).
import * as THREE from "three";
import { cristal, lamina, lienzo, Lote, mover, redondo, type Pincel } from "./piezas";

export type Imagenes = { logo: HTMLImageElement; simbolo: HTMLImageElement; blanco: HTMLCanvasElement; equipo: HTMLImageElement };
export type Muro = { grupo: THREE.Group; eje: "x" | "z"; en: number; desde: number; hasta: number; alto: number; planta: 0 | 1 };
export type Planta = 0 | 1;
export type Punto = [x: number, z: number, planta: Planta];
export type Sala = "calle" | "recepcion" | "pasillo" | "escalera" | "galeria" | "gabinete" | "amplia" | "terapia" | "postura";
export const NOMBRE_SALA: Record<Sala, string> = { calle: "La entrada", recepcion: "Recepción y sala de espera", pasillo: "Pasillo", escalera: "Escalera", galeria: "Planta de arriba", gabinete: "Gabinete", amplia: "Sala amplia", terapia: "Sala de terapia visual", postura: "Zona de postura" };
/** Altura del suelo de la planta de arriba. */
export const PISO = 3;
const TRAMO = { x0: 1.35, x1: 4.95, z0: -1.25, z1: 0 }, CAMBIO = 4.4;
const enEscalera = (x: number, z: number) => x > TRAMO.x0 && x < TRAMO.x1 && z > TRAMO.z0 - 0.1 && z < TRAMO.z1;
/** A qué altura se pisa en ese punto. */
export const pisada = (x: number, z: number, planta: Planta) => enEscalera(x, z) ? ((x - TRAMO.x0) / (TRAMO.x1 - TRAMO.x0)) * PISO : planta * PISO;
/** En la escalera se cambia de planta casi arriba del todo. */
export const plantaEn = (x: number, z: number, planta: Planta): Planta => enEscalera(x, z) ? (x > CAMBIO ? 1 : 0) : planta;
const ALTO = 2.8, PARED = "#F4F6F5", MADERA = "#D9B98C", VERDE = "#1F7272", MORADO = "#8E2C86", METAL = "#B9C0C6", NEGRO = "#1D2024", BLANCO = "#FFFFFF", HOJA = "#3E8A4C", HOJA2 = "#2C6B3C";
const PASO = 0.25, X0 = -4, Z0 = -9, NX = 116, NZ = 88;

/** Por dónde se puede andar: dos cuadrículas de 25 cm, una por planta, unidas por la escalera. */
export class Suelo {
  private libre = new Uint8Array(NX * NZ * 2).fill(1, 0, NX * NZ);
  private i(x: number, z: number, p: Planta) { const a = Math.floor((x - X0) / PASO), b = Math.floor((z - Z0) / PASO); return a < 0 || b < 0 || a >= NX || b >= NZ ? -1 : b * NX + a + p * NX * NZ; }
  tapar(x: number, z: number, w: number, d: number, libre = 0, p: Planta = 0) { for (let a = x - w / 2 + 0.01; a < x + w / 2 + PASO - 0.02; a += PASO) for (let b = z - d / 2 + 0.01; b < z + d / 2 + PASO - 0.02; b += PASO) { const i = this.i(Math.min(a, x + w / 2 - 0.01), Math.min(b, z + d / 2 - 0.01), p); if (i >= 0) this.libre[i] = libre; } }
  pasa(x: number, z: number, p: Planta) { const i = this.i(x, z, p); return i >= 0 && !!this.libre[i]; }
  cabe(x: number, z: number, p: Planta, r = 0.17) { return this.pasa(x - r, z - r, p) && this.pasa(x + r, z - r, p) && this.pasa(x - r, z + r, p) && this.pasa(x + r, z + r, p); }
  private punto(i: number): Punto { const p = (i >= NX * NZ ? 1 : 0) as Planta, j = i - p * NX * NZ; return [((j % NX) + 0.5) * PASO + X0, (Math.floor(j / NX) + 0.5) * PASO + Z0, p]; }
  private cerca(x: number, z: number, p: Planta) { for (let r = 0; r < 8; r++) for (let a = 0; a < 16; a++) { const i = this.i(x + Math.cos((a / 8) * Math.PI) * r * PASO, z + Math.sin((a / 8) * Math.PI) * r * PASO, p); if (i >= 0 && this.cabe(...this.punto(i))) return i; } return -1; }
  /** Camino más corto (A*), ya suavizado, también de una planta a otra. Vacío si no se puede llegar. */
  camino([x, z, p]: Punto, [hx, hz, hp]: Punto): Punto[] {
    const N = NX * NZ, a = this.cerca(x, z, p), b = this.cerca(hx, hz, hp); if (a < 0 || b < 0) return [];
    const meta = this.punto(b), subida: Punto = [CAMBIO, -0.75, 0], lejos = (m: Punto, n: Punto) => Math.hypot(m[0] - n[0], m[1] - n[1]) / PASO, tramo = lejos(subida, meta), h = (i: number) => { const m = this.punto(i); return m[2] === meta[2] ? lejos(m, meta) : Math.max(0, lejos(m, subida) + tramo - 3); };
    const g = new Float32Array(N * 2).fill(1e9), de = new Int32Array(N * 2).fill(-1), hecho = new Uint8Array(N * 2), cola: [number, number][] = [[h(a), a]]; g[a] = 0;
    const meter = (f: number, i: number) => { let k = cola.push([f, i]) - 1; while (k) { const q = (k - 1) >> 1; if (cola[q]![0] <= cola[k]![0]) break; [cola[q], cola[k]] = [cola[k]!, cola[q]!]; k = q; } };
    const sacar = () => { const t = cola[0]!, u = cola.pop()!; if (cola.length) { cola[0] = u; let k = 0; for (;;) { let m = k; for (const c of [2 * k + 1, 2 * k + 2]) if (c < cola.length && cola[c]![0] < cola[m]![0]) m = c; if (m === k) break; [cola[m], cola[k]] = [cola[k]!, cola[m]!]; k = m; } } return t[1]; };
    while (cola.length) {
      const i = sacar(); if (i === b) break; if (hecho[i]) continue; hecho[i] = 1; const [ix, iz, ip] = this.punto(i), abre = (j: number, coste: number) => { const c = g[i]! + coste; if (!hecho[j] && c < g[j]!) { g[j] = c; de[j] = i; meter(c + h(j), j); } };
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) { const j = this.i(ix + dx * PASO, iz + dz * PASO, ip); if (j >= 0 && this.cabe(...this.punto(j))) abre(j, Math.hypot(dx, dz)); }
      if (enEscalera(ix, iz) && Math.abs(ix - CAMBIO) < 0.2) { const j = i + (ip ? -N : N); if (this.cabe(...this.punto(j))) abre(j, 0.01); }
    }
    if (a !== b && de[b]! < 0) return [];
    const r: Punto[] = []; for (let i = b; i >= 0; i = de[i]!) r.unshift(this.punto(i));
    const recto = (m: Punto, n: Punto) => { if (m[2] !== n[2]) return false; const l = Math.hypot(n[0] - m[0], n[1] - m[1]); for (let q = 0; q <= l; q += 0.1) if (!this.cabe(m[0] + ((n[0] - m[0]) * q) / l, m[1] + ((n[1] - m[1]) * q) / l, m[2], 0.19)) return false; return true; };
    const s = [r[0]!]; for (let i = 0; i < r.length - 1; ) { let j = r.length - 1; while (j > i + 1 && !recto(r[i]!, r[j]!)) j--; s.push(r[j]!); i = j; }
    if (this.cabe(hx, hz, hp)) s[s.length - 1] = [hx, hz, hp];
    return s;
  }
}
export type Clinica = {
  raiz: THREE.Group; suelo: Suelo; muros: Muro[]; sala: (x: number, z: number, planta: Planta) => Sala;
  /** Todo lo de arriba, el tejado del gabinete y los edificios de al lado: se quitan de en medio según dónde esté la cámara. */
  alta: THREE.Group; tejado: THREE.Object3D; lados: THREE.Object3D; escalera: THREE.Object3D;
  luces: THREE.Mesh[]; colgantes: THREE.Group[]; puerta: THREE.Group; mover: (dt: number, t: number) => void; cuentas: THREE.Group; letras: THREE.Mesh; ojoPantalla: THREE.Mesh;
};
const FUENTE = "Figtree_800ExtraBold, ui-rounded, system-ui, sans-serif";
function hojas(l: Lote, x: number, y: number, z: number, n: number, largo: number, ancho = 0.05, abre = 1) {
  for (let i = 0; i < n; i++) { const a = i * 2.4, e = 0.35 + ((i * 7) % 10) / 14, g = new THREE.SphereGeometry(1, 6, 5).scale(ancho, largo / 2, 0.012).translate(0, largo / 2, 0).rotateX(e * abre).rotateY(a); l.pon(g, i % 3 ? HOJA : HOJA2, [x, y, z]); }
}
function maceta(l: Lote, x: number, z: number, y = 0, alto = 0.34, tinta = "#F7F7F5") { l.tubo(0.13, alto, tinta, [x, y + alto / 2, z], undefined, 0.17, 16).tubo(0.15, 0.02, "#4B3527", [x, y + alto - 0.005, z]); }
function silla(l: Lote, x: number, z: number, giro: number) { // silla tapizada verde de la sala de espera
  const s = Math.sin(giro), c = Math.cos(giro), p = (a: number, y: number, b: number): [number, number, number] => [x + a * c + b * s, y, z - a * s + b * c];
  l.suave(0.5, 0.12, 0.48, 0.055, VERDE, p(0, 0.45, 0), [0, giro, 0]).suave(0.5, 0.42, 0.1, 0.048, VERDE, p(0, 0.72, -0.22), [-0.12, giro, 0], );
  for (const [a, b] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]] as const) l.barra(p(a, 0.4, b), p(a * 1.25, 0, b * 1.25), 0.017, MADERA);
}
function sillaBlanca(l: Lote, x: number, z: number, giro: number) {
  const s = Math.sin(giro), c = Math.cos(giro), p = (a: number, y: number, b: number): [number, number, number] => [x + a * c + b * s, y, z - a * s + b * c];
  l.suave(0.4, 0.03, 0.4, 0.014, BLANCO, p(0, 0.45, 0), [0, giro, 0]).suave(0.42, 0.26, 0.025, 0.012, BLANCO, p(0, 0.72, -0.2), [-0.1, giro, 0]);
  for (let i = -2; i <= 2; i++) for (const y of [0.67, 0.76]) l.caja(0.03, 0.045, 0.03, "#CBD5D8", p(i * 0.07, y, -0.2), [-0.1, giro, 0]);
  for (const a of [-0.18, 0.18]) l.barra(p(a, 0.45, 0.17), p(a * 1.1, 0, 0.2), 0.012, "#EDF0F1").barra(p(a, 0.82, -0.21), p(a * 1.1, 0, -0.17), 0.012, "#EDF0F1");
}
function mesa(l: Lote, x: number, z: number, w: number, d: number, tapa: string, patas = "#F3F5F6", h = 0.74) { l.suave(w, 0.045, d, 0.018, tapa, [x, h, z]); for (const a of [-1, 1]) for (const b of [-1, 1]) l.tubo(0.022, h - 0.02, patas, [x + a * (w / 2 - 0.07), h / 2 - 0.01, z + b * (d / 2 - 0.07)]); }
function aire(l: Lote, x: number, y: number, z: number) { l.suave(0.9, 0.27, 0.2, 0.05, "#FAFBFB", [x, y, z + 0.1]).caja(0.78, 0.035, 0.02, "#C9CFD2", [x, y - 0.09, z + 0.2]); }
function archivador(l: Lote, x: number, z: number, alto = 4, giro = 0) { for (let i = 0; i < alto; i++) l.caja(0.46, 0.31, 0.55, "#C3C9C6", [x, 0.17 + i * 0.325, z], [0, giro, 0]).caja(giro ? 0.02 : 0.38, 0.27, giro ? 0.38 : 0.02, "#D3D8D5", [x + Math.sin(giro) * 0.28, 0.17 + i * 0.325, z + Math.cos(giro) * 0.28]).caja(0.1, 0.025, 0.02, "#8D9693", [x + Math.sin(giro) * 0.295, 0.23 + i * 0.325, z + Math.cos(giro) * 0.295], [0, giro, 0]); }
const TROFEOS = ["#D94B4B", "#2F8FC4", "#4FA35D", "#E88A3A", "#8E5BB5", "#F1F1EE", "#2BA6A0", "#C8447C"];
function estanteria(l: Lote, x: number, z: number, filas: number, col: number, semilla: number, giro = 0) {
  const s = Math.sin(giro), c = Math.cos(giro), p = (a: number, y: number, b: number): [number, number, number] => [x + a * c + b * s, y, z - a * s + b * c], u = 0.36, w = col * u, h = filas * u;
  l.caja(w + 0.04, h + 0.03, 0.02, "#EEF1F1", p(0, h / 2, -0.17), [0, giro, 0]);
  for (let i = 0; i <= col; i++) l.caja(0.03, h, 0.36, BLANCO, p(-w / 2 + i * u, h / 2, 0), [0, giro, 0]); for (let j = 0; j <= filas; j++) l.caja(w + 0.03, 0.03, 0.36, BLANCO, p(0, j * u + 0.005, 0), [0, giro, 0]);
  let k = semilla; const azar = () => ((k = (k * 73 + 41) % 997) / 997);
  for (let i = 0; i < col; i++) for (let j = 0; j < filas; j++) { let q = -u / 2 + 0.05; const cajon = azar() < 0.28; if (cajon) { l.suave(0.28, 0.22, 0.28, 0.02, TROFEOS[Math.floor(azar() * 8)]!, p(-w / 2 + (i + 0.5) * u, j * u + 0.13, 0.02), [0, giro, 0]); continue; } while (q < u / 2 - 0.07) { const g = 0.022 + azar() * 0.035, al = 0.17 + azar() * 0.11; l.caja(g, al, 0.24, TROFEOS[Math.floor(azar() * 8)]!, p(-w / 2 + (i + 0.5) * u + q, j * u + 0.02 + al / 2, 0), [0, giro, 0]); q += g + 0.006; } }
}
const texto = (c: Pincel, s: string, x: number, y: number, f: string, tinta: string, a: CanvasTextAlign = "center") => { c.font = f; c.fillStyle = tinta; c.textAlign = a; c.textBaseline = "middle"; c.fillText(s, x, y); };
const diploma = (n: number) => lienzo(160, 208, (c, W, H) => { c.fillStyle = NEGRO; c.fillRect(0, 0, W, H); c.fillStyle = "#FBFBF8"; c.fillRect(11, 11, W - 22, H - 22); c.fillStyle = n % 2 ? "#2C93B8" : "#7E8A90"; if (n % 3 === 0) c.fillRect(11, 11, W - 22, 24); else { c.beginPath(); c.arc(W / 2, 40, 12, 0, 7); c.fill(); } c.fillStyle = "#B7C0C4"; for (let i = 0; i < 8; i++) c.fillRect(30 + (i % 3) * 6, 70 + i * 13, W - 60 - (i % 3) * 12, 4); });
function letrasPared() { // El crucigrama de letras de madera, igual que en la recepción
  return lienzo(1440, 900, (c) => {
    const u = 80, X = 40, Y = 30, ficha = (ch: string, x: number, y: number, t = "#2A2724") => { c.fillStyle = "rgba(80,60,30,.22)"; redondo(c, X + x * u + 4, Y + y * u + 5, u - 6, u - 6, 7); c.fill(); c.fillStyle = "#EFE1C6"; redondo(c, X + x * u, Y + y * u, u - 6, u - 6, 7); c.fill(); texto(c, ch, X + x * u + u / 2 - 4, Y + y * u + u / 2 - 1, "600 46px Arial, sans-serif", t); texto(c, "1", X + x * u + u - 17, Y + y * u + u - 18, "600 13px Arial, sans-serif", "#6B6357"); };
    [..."NEURONA"].forEach((l, i) => ficha(l, 0, i)); [..."AMBLIOPIA"].forEach((l, i) => ficha(l, i, 6)); [..."TRAUMATISMO"].forEach((l, i) => ficha(l, 2 + i, 1)); [..."ENTRENAMIENTO"].forEach((l, i) => ficha(l, 3 + i, 4)); [..."ESTRABISMO"].forEach((l, i) => ficha(l, 1 + i, 8));
    [..."AUGEVISION"].forEach((l, i) => ficha(l, 7, 1 + i, "#9C6FA8")); [..."DIPLOPIA"].forEach((l, i) => ficha(l, 16, i)); [..."TERAPIA"].forEach((l, i) => ficha(l, 14, 3 + i));
  });
}
const optotipos = () => lienzo(640, 400, (c, W, H) => { c.fillStyle = "#EB4A2C"; c.fillRect(0, 0, W / 2, H); c.fillStyle = "#3FCF62"; c.fillRect(W / 2, 0, W / 2, H); [["ZK", "SN"], ["VS", "ZO"], ["HD", "CR"], ["CS", "HN"], ["SV", "DK"], ["NC", "OZ"]].forEach(([a, b], i) => { const t = 74 - i * 11, y = 52 + i * 58 - i * i * 2.4; texto(c, [...a!].join(" "), W / 2 - 22 - t * 0.9, y, `700 ${t}px Arial, sans-serif`, "#2A1210"); texto(c, [...b!].join(" "), W / 2 + 22 + t * 0.9, y, `700 ${t}px Arial, sans-serif`, "#0E2A14"); }); });
const pantallaMorada = (blanco: HTMLCanvasElement) => lienzo(640, 380, (c, W, H) => { const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#7A36C9"); g.addColorStop(1, "#5A1FA0"); c.fillStyle = g; c.fillRect(0, 0, W, H); for (let i = 0; i < 18; i++) { c.fillStyle = ["#fff", "#F5B7E6", "#9BD8F0"][i % 3]!; c.globalAlpha = 0.8; c.fillRect(22 + (i % 3) * 34, 28 + Math.floor(i / 3) * 54, 18, 18); } c.globalAlpha = 1; c.drawImage(blanco, 265, 95, 200, 123); texto(c, "AUGEVISIÓN", 365, 258, "700 40px " + FUENTE, "#fff"); });
const reticula = () => lienzo(300, 720, (c, W, H) => { c.fillStyle = "#FCFDFD"; c.fillRect(0, 0, W, H); c.strokeStyle = "#1C2024"; c.lineWidth = 4; for (let x = 0; x <= W; x += 50) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); } for (let y = 0; y <= H; y += 48) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); } c.strokeStyle = "#C2273A"; c.lineWidth = 9; c.beginPath(); c.moveTo(W / 2, 0); c.lineTo(W / 2, H); c.stroke(); });
const cartelVision = () => lienzo(240, 320, (c, W, H) => { c.fillStyle = "#2F6B50"; c.fillRect(0, 0, W, H); c.fillStyle = "#F6E8C8"; c.fillRect(14, 14, W - 28, H - 28); c.fillStyle = "#E88A3A"; c.beginPath(); c.arc(W / 2, H / 2, 40, 0, 7); c.fill(); for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? "#C8542E" : "#2F6B50"; c.beginPath(); c.arc(W / 2 + (i % 2 ? 68 : -68), 52 + i * 31, 14, 0, 7); c.fill(); } });
const pizarra = () => lienzo(480, 330, (c, W, H) => { c.fillStyle = MORADO; c.fillRect(0, 0, W, H); c.fillStyle = "#F4FAF7"; c.fillRect(10, 10, W - 20, H - 20); texto(c, "DESARROLLO POSTURAL Y MOTOR", W / 2, 36, "700 19px sans-serif", "#2F7D6B"); for (let i = 0; i < 40; i++) { c.fillStyle = ["#E9A79F", "#8FCFB6", "#D9C2E6"][i % 3]!; c.fillRect(34 + (i % 10) * 42, 62 + Math.floor(i / 10) * 60, 28, 30); } });
const letrero = (im: Imagenes) => lienzo(2048, 160, (c, W, H) => { c.fillStyle = MORADO; c.fillRect(0, 0, W, H); c.drawImage(im.blanco, 60, 24, 182, 112); texto(c, "AUGEVISIÓN", 270, 84, "800 104px " + FUENTE, "#fff", "left"); texto(c, "Optometría y Terapia Visual", 1010, 86, "700 66px " + FUENTE, "#fff", "left"); });
const banderola = (im: Imagenes) => lienzo(256, 900, (c, W) => { c.fillStyle = "#A5309A"; c.fillRect(0, 0, W, 900); c.drawImage(im.blanco, 78, 34, 100, 61); texto(c, "AUGEVISIÓN", W / 2, 122, "800 30px " + FUENTE, "#fff"); ["Optometría Pediátrica", "Terapia Visual", "Ambliopía y Estrabismo", "Percepción Visual", "Traumatismos", "Visión Deportiva", "Contactología Especial", "Ortoqueratología", "Control de Miopía"].forEach((s, i) => texto(c, s, W / 2, 200 + i * 66, "600 21px " + FUENTE, "#fff")); });
export const letraPelota = () => lienzo(512, 256, (c, W, H) => { c.fillStyle = "#FDFDFB"; c.fillRect(0, 0, W, H); [..."VYORATBINCHEXDSLUGKPZ"].forEach((l, i) => texto(c, l, 40 + (i % 7) * 72 + (Math.floor(i / 7) % 2) * 26, 62 + Math.floor(i / 7) * 64, "700 44px Arial, sans-serif", "#C2273A")); });

export function levantar(im: Imagenes): Clinica {
  const raiz = new THREE.Group(), alta = new THREE.Group(), suelo = new Suelo(), muros: Muro[] = [], l = new Lote(); alta.position.y = PISO; raiz.add(alta);
  /** Muro con huecos. Lo que se cuelgue en `cuelga` se hunde con él cuando tapa la vista. */
  const muro = (eje: "x" | "z", en: number, desde: number, hasta: number, o: { huecos?: [number, number, number?][]; ventanas?: [number, number, number, number][]; tinta?: string; alto?: number; planta?: Planta; mudo?: boolean; cuelga?: (g: THREE.Group, l: Lote) => void } = {}) => {
    const g = new THREE.Group(), m = new Lote(), planta = o.planta ?? 0, alto = o.alto ?? (planta ? ALTO : PISO - 0.06), t = 0.14, tinta = o.tinta ?? PARED;
    const pieza = (a: number, b: number, y0: number, y1: number) => { if (b - a < 0.01 || y1 - y0 < 0.01) return; const c = (a + b) / 2, w = b - a, h = y1 - y0, y = (y0 + y1) / 2; if (eje === "z") m.caja(w, h, t, tinta, [c, y, en]); else m.caja(t, h, w, tinta, [en, y, c]); };
    const zocalo = (a: number, b: number) => { const c = (a + b) / 2, w = b - a; if (w > 0.05) { if (eje === "z") m.caja(w, 0.09, t + 0.03, BLANCO, [c, 0.045, en]); else m.caja(t + 0.03, 0.09, w, BLANCO, [en, 0.045, c]); } };
    const cortes = [...(o.huecos ?? []).map(([a, b, h]) => ({ a, b, y0: 0, y1: h ?? 2.15, v: false })), ...(o.ventanas ?? []).map(([a, b, y0, y1]) => ({ a, b, y0, y1, v: true }))].sort((p, q) => p.a - q.a);
    let p = desde; for (const k of cortes) { pieza(p, k.a, 0, alto); zocalo(p, k.a); if (k.v) { pieza(k.a, k.b, 0, k.y0); zocalo(k.a, k.b); const v = new THREE.Mesh(new THREE.PlaneGeometry(k.b - k.a, k.y1 - k.y0), cristal); v.position.set(eje === "z" ? (k.a + k.b) / 2 : en, (k.y0 + k.y1) / 2, eje === "z" ? en : (k.a + k.b) / 2); if (eje === "x") v.rotation.y = Math.PI / 2; g.add(v); for (const y of [k.y0, k.y1]) if (eje === "z") m.caja(k.b - k.a, 0.05, t + 0.02, "#DDE2E3", [(k.a + k.b) / 2, y, en]); else m.caja(t + 0.02, 0.05, k.b - k.a, "#DDE2E3", [en, y, (k.a + k.b) / 2]); } else for (const e of [k.a, k.b]) if (eje === "z") m.caja(0.07, k.y1, t + 0.05, BLANCO, [e, k.y1 / 2, en]); else m.caja(t + 0.05, k.y1, 0.07, BLANCO, [en, k.y1 / 2, e]); pieza(k.a, k.b, k.y1, alto); p = k.b; }
    pieza(p, hasta, 0, alto); zocalo(p, hasta);
    if (eje === "z") m.caja(hasta - desde, 0.03, t + 0.02, "#D5DADB", [(desde + hasta) / 2, alto + 0.015, en]); else m.caja(t + 0.02, 0.03, hasta - desde, "#D5DADB", [en, alto + 0.015, (desde + hasta) / 2]);
    o.cuelga?.(g, m); const malla = m.malla(false); g.add(malla); (planta ? alta : raiz).add(g); muros.push({ grupo: g, eje, en, desde, hasta, alto, planta }); if (o.mudo) return;
    if (eje === "z") suelo.tapar((desde + hasta) / 2, en, hasta - desde, 0.24, 0, planta); else suelo.tapar(en, (desde + hasta) / 2, 0.24, hasta - desde, 0, planta);
    for (const [a, b] of o.huecos ?? []) if (eje === "z") suelo.tapar((a + b) / 2, en, b - a - 0.02, 0.5, 1, planta); else suelo.tapar(en, (a + b) / 2, 0.5, b - a - 0.02, 1, planta);
  };
  const cuadro = (g: THREE.Group, t: THREE.Texture, w: number, h: number, x: number, y: number, z: number, giro = 0, brilla = false) => { const o = lamina(w, h, t, brilla); o.position.set(x, y, z); o.rotation.y = giro; g.add(o); return o; };

  // Suelos -------------------------------------------------------------
  const parquet = lienzo(512, 512, (c, W, H) => { const f = 8; for (let i = 0; i < f; i++) { let x = -((i * 173) % 300); while (x < W) { const w = 220 + ((i * 97 + x * 13) % 120); const v = ["#D8C3A0", "#D2BB96", "#DDCAA9", "#CDB58F", "#D9C6A5"][Math.abs(Math.round(i * 3 + x / 60)) % 5]!; c.fillStyle = v; c.fillRect(x, (i * H) / f, w, H / f); c.strokeStyle = "rgba(120,90,50,.13)"; c.lineWidth = 2; for (let j = 0; j < 5; j++) { const y = (i + 0.12 + j * 0.19) * (H / f); c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + w * 0.3, y + 7, x + w * 0.6, y - 7, x + w, y + 2); c.stroke(); } c.strokeStyle = "rgba(90,65,35,.35)"; c.strokeRect(x, (i * H) / f, w, H / f); x += w; } } });
  parquet.wrapS = parquet.wrapT = THREE.RepeatWrapping; parquet.repeat.set(22 / 2.4, 15 / 2.4);
  const piso = lamina(22, 15, parquet); piso.rotation.x = -Math.PI / 2; piso.position.set(11, 0, -0.5); raiz.add(piso);
  const forjado = new Lote(); for (const [x0, x1, z0, z1] of [[11, 22, 0, 7], [8, 22, -8, 0], [5, 8, -2.5, 0]] as const) {
    const w = x1 - x0, d = z1 - z0, x = (x0 + x1) / 2, z = (z0 + z1) / 2, t = parquet.clone(); t.repeat.set(w / 2.4, d / 2.4); t.offset.set(x0 / 2.4, -z1 / 2.4); t.needsUpdate = true;
    const q = lamina(w, d, t); q.rotation.x = -Math.PI / 2; q.position.set(x, 0.004, z); alta.add(q); forjado.caja(w, 0.2, d, "#F1F3F2", [x, -0.102, z]); suelo.tapar(x, z, w, d, 1, 1);
  } alta.add(forjado.malla(false)); suelo.tapar(4.5, -0.75, 1.25, 1, 1, 1);
  const acera = lienzo(256, 256, (c, W) => { c.fillStyle = "#D9D5CD"; c.fillRect(0, 0, W, W); c.strokeStyle = "#C2BDB3"; c.lineWidth = 3; for (let i = 0; i <= 4; i++) { c.strokeRect(i * 64, 0, 64, 256); c.strokeRect(0, i * 64, 256, 64); } }); acera.wrapS = acera.wrapT = THREE.RepeatWrapping; acera.repeat.set(30, 24);
  const calle = lamina(60, 48, acera); calle.rotation.x = -Math.PI / 2; calle.position.set(11, -0.02, 2); raiz.add(calle);
  l.caja(60, 0.02, 7, "#6E7378", [11, -0.012, 15.6]); for (let i = 0; i < 12; i++) l.caja(1.5, 0.022, 0.12, "#F2F2EE", [-12 + i * 4, -0.008, 15.6]); l.caja(60, 0.1, 0.18, "#BDB9B0", [11, 0.02, 12.05]);
  for (const [x, t] of [[-1.5, "#C94F4F"], [4.2, "#EDEFF1"], [15.5, "#3B6E8F"]] as const) { l.suave(3.9, 0.62, 1.7, 0.2, t, [x, 0.55, 13.4]).suave(2.1, 0.55, 1.5, 0.2, "#2B343B", [x - 0.1, 1.05, 13.4]); for (const a of [-1.2, 1.2]) for (const b of [-0.8, 0.8]) l.tubo(0.32, 0.18, NEGRO, [x + a, 0.32, 13.4 + b], [Math.PI / 2, 0, 0], 0.32, 16); }
  for (const x of [-2.2, 13.2, 20.5]) { l.tubo(0.09, 2.2, "#7A5B3E", [x, 1.1, 11.2]); for (let i = 0; i < 6; i++) l.bola(0.62 - (i % 3) * 0.1, i % 2 ? "#5E9A55" : "#74AE64", [x + Math.sin(i * 2) * 0.45, 2.5 + (i % 3) * 0.32, 11.2 + Math.cos(i * 2) * 0.42], [1, 0.85, 1], 9); }

  // Fachada --------------------------------------------------------------
  muro("z", 7, 0, 22, { tinta: "#ECEEEE", huecos: [[6.6, 8.2, 2.3]], cuelga: (g, m) => {
    m.caja(22.3, 0.1, 0.34, "#DDE0E0", [11, PISO - 0.03, 7.06]); cuadro(g, banderola(im), 0.72, 2.6, 5.75, 1.46, 7.09, 0, true);
    for (const x of [6.55, 8.25]) m.caja(0.12, 2.36, 0.24, "#C9CED0", [x, 1.18, 7]); m.caja(1.8, 0.14, 0.3, "#C9CED0", [7.4, 2.37, 7]);
  } });
  // Arriba, la cristalera corrida y el rótulo
  muro("z", 7, 0, 22, { planta: 1, tinta: "#33474F", alto: 2.95, mudo: true, ventanas: [[0.05, 21.95, 0.12, 1.92]], cuelga: (g, m) => {
    for (let i = 0; i <= 14; i++) m.caja(0.06, 1.8, 0.16, "#8B979C", [0.03 + i * 1.567, 1.02, 7.02]); m.caja(22.5, 0.98, 0.3, MORADO, [11, 2.42, 7.1]); cuadro(g, letrero(im), 12.4, 0.97, 8.2, 2.42, 7.26, 0, true);
    const luna = new THREE.Mesh(new THREE.PlaneGeometry(21.9, 1.8), new THREE.MeshLambertMaterial({ color: "#5F9DBB", transparent: true, opacity: 0.36, depthWrite: false })); luna.position.set(11, 1.02, 7.06); g.add(luna);
  } });
  suelo.tapar(16.5, 7, 11, 0.24, 0, 1);
  // Edificio de ladrillo a los lados, como en la calle de la clínica
  const vecinos = new Lote(); for (const x of [-1.7, 23.7]) { vecinos.caja(3.2, 7.6, 14, "#B4694E", [x, 3.8, -0.2]); for (let i = 0; i < 6; i++) vecinos.caja(3.24, 0.05, 14.04, "#96533B", [x, 1.2 + i * 1.15, -0.2]); suelo.tapar(x, -0.2, 3.2, 14.4); } const lados = vecinos.malla(false); raiz.add(lados);
  suelo.tapar(11, 12.6, 40, 1.4); suelo.tapar(-3.4, 9, 1, 5); suelo.tapar(24.6, 9, 1, 5);
  for (const x of [5, 9]) { maceta(l, x, 7.75, 0, 0.42, "#8E2C86"); hojas(l, x, 0.4, 7.75, 12, 0.75); suelo.tapar(x, 7.75, 0.4, 0.4); }
  const puerta = new THREE.Group(); for (const s of [-1, 1]) { const h = new THREE.Group(), m = new Lote(); m.caja(0.045, 2.24, 0.05, METAL, [0.39 * s, 1.12, 0]).caja(0.045, 2.24, 0.05, METAL, [-0.37 * s, 1.12, 0]).caja(0.8, 0.05, 0.05, METAL, [0, 2.22, 0]).caja(0.8, 0.08, 0.05, METAL, [0, 0.05, 0]).barra([-0.28 * s, 0.85, 0.06], [-0.28 * s, 1.35, 0.06], 0.014, "#DDE1E4"); const v = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 2.2), cristal); v.position.y = 1.12; h.add(m.malla(false), v); h.position.x = 0.4 * s; puerta.add(h); } mover(puerta, 7.4, 0, 7); raiz.add(puerta);

  // Muros interiores ------------------------------------------------------
  // Planta baja. La recepción y el hueco de la escalera tienen doble altura.
  muro("x", 0, -2.5, 7, { alto: PISO + ALTO }); muro("x", 0, -8, -2.5, {});
  muro("z", -2.5, 0, 5, { alto: PISO + ALTO, cuelga: (g) => { for (let i = 0; i < 14; i++) cuadro(g, diploma(i), 0.32, 0.42, 1.5 + Math.floor(i / 2) * 0.5, 2.4 + Math.floor(i / 2) * 0.36 + (i % 2) * 0.52, -2.42); } });
  muro("x", 5, -2.5, 0.07, { alto: PISO - 0.2 }); muro("x", 7, -2.5, 0, { cuelga: (g) => { const orla = lienzo(320, 420, (c, W, H) => { c.fillStyle = NEGRO; c.fillRect(0, 0, W, H); c.fillStyle = "#FBFBF9"; c.fillRect(14, 14, W - 28, H - 28); texto(c, "OPTOMETRÍA", W / 2, 48, "700 22px serif", "#3A3F44"); for (let i = 0; i < 63; i++) { c.fillStyle = i % 2 ? "#9AA5AB" : "#7C878D"; c.beginPath(); c.arc(50 + (i % 9) * 27, 92 + Math.floor(i / 9) * 42, 8, 0, 7); c.fill(); } }); cuadro(g, orla, 0.95, 1.25, 6.92, 1.6, -1.3, -Math.PI / 2); } }); muro("x", 8, -8, -2.5, {});
  muro("z", 0, 7, 11, { cuelga: (g) => { const o = lamina(3.7, 2.31, letrasPared(), false, true); o.position.set(9.0, 1.68, 0.078); g.add(o); } });
  muro("x", 11, 0, 7, { cuelga: (g, m) => { for (let i = 0; i < 6; i++) cuadro(g, diploma(i + 3), 0.36, 0.46, 10.92, 1.72 - Math.floor(i / 3) * 0.54, 1.5 + (i % 3) * 0.5, -Math.PI / 2); m.suave(0.2, 0.27, 0.9, 0.05, "#FAFBFB", [10.83, 1.93, 3.75]); } });
  muro("z", -8, 0, 8, { cuelga: (g, m) => {
    m.caja(1.24, 0.8, 0.07, NEGRO, [3.4, 1.85, -7.89]); cuadro(g, optotipos(), 1.17, 0.73, 3.4, 1.85, -7.85, 0, true); aire(m, 5.2, 2.4, -7.93); m.caja(0.8, 0.62, 0.05, "#A9ADA6", [5.2, 1.65, -7.9]); cuadro(g, diploma(1), 0.62, 0.46, 5.2, 1.65, -7.87);
  } });
  muro("z", -2.5, 5, 8, { huecos: [[5.5, 6.6]] });
  const tejado = new Lote().caja(8, 0.16, 5.5, "#E6E8E7", [4, PISO - 0.06, -5.25]).suave(1, 0.7, 0.8, 0.04, "#CFD4D5", [2.2, PISO + 0.35, -6.2]).malla(false); raiz.add(tejado);
  // Planta de arriba: galería asomada a la recepción, sala amplia acristalada, terapia y postura
  muro("x", 22, -8, 7, { planta: 1, cuelga: (g, m) => { m.caja(0.06, 2.1, 0.95, BLANCO, [21.91, 1.05, 5.4]).tubo(0.025, 0.1, METAL, [21.85, 1.05, 5.08], [0, 0, Math.PI / 2]); m.caja(0.07, 0.62, 1.0, NEGRO, [21.89, 1.95, 3.6]); cuadro(g, pantallaMorada(im.blanco), 0.94, 0.56, 21.85, 1.95, 3.6, -Math.PI / 2, true); cuadro(g, pizarra(), 1.7, 1.15, 21.92, 1.6, -5.1, -Math.PI / 2); m.caja(0.1, 0.05, 1.7, METAL, [21.88, 0.98, -5.1]); } });
  muro("z", -2.5, 5, 12.4, { planta: 1, cuelga: (g) => { for (let i = 0; i < 6; i++) cuadro(g, diploma(i + 1), 0.4, 0.52, 6.2 + i * 0.75, 1.65, -2.42); } }); muro("x", 12.4, -2.5, 0, { planta: 1 });
  muro("x", 11, 0, 7, { planta: 1, ventanas: [[0.12, 6.9, 0.5, 2.45]], cuelga: (_, m) => { for (const z of [1.8, 3.5, 5.2]) m.caja(0.1, 1.95, 0.05, METAL, [11, 1.47, z]); } });
  muro("z", 0, 12.4, 22, { planta: 1, huecos: [[13.1, 14.3]], cuelga: (g, m) => { aire(m, 15.4, 2.35, 0.07); m.pon(new THREE.CylinderGeometry(0.19, 0.19, 0.05, 28), "#7CC4BC", [17.9, 1.95, 0.09], [Math.PI / 2, 0, 0]).pon(new THREE.CylinderGeometry(0.155, 0.155, 0.055, 28), "#A9DCD5", [17.9, 1.95, 0.092], [Math.PI / 2, 0, 0]).barra([17.9, 1.95, 0.125], [17.9, 2.06, 0.125], 0.008, NEGRO).barra([17.9, 1.95, 0.125], [17.98, 1.93, 0.125], 0.008, NEGRO);
    m.caja(0.75, 0.95, 0.03, "#B98A56", [18.9, 1.75, 0.09]); for (let i = 0; i < 6; i++) m.caja(0.24, 0.28, 0.01, ["#fff", "#FBE8EF", "#E6F2FA"][i % 3]!, [18.7 + (i % 2) * 0.33, 2.02 - Math.floor(i / 2) * 0.3, 0.11], [0, 0, (i % 3) * 0.06 - 0.05]);
    m.caja(0.62, 0.17, 0.03, MADERA, [17.9, 1.35, 0.09]); for (let i = 0; i < 3; i++) m.bola(0.055, ["#4F9C84", "#3C6E63", "#C0637F"][i]!, [17.7 + i * 0.2, 1.37, 0.14], [1, 0.8, 0.8], 8);
    cuadro(g, lienzo(96, 64, (c) => { c.fillStyle = "#C9A9C4"; c.fillRect(0, 0, 96, 64); for (let i = 0; i < 40; i++) { c.fillStyle = i % 2 ? "#5A4A58" : "#D8584E"; c.fillRect(6 + (i % 10) * 9, 7 + Math.floor(i / 10) * 14, 6, 9); } }), 0.36, 0.24, 16.25, 1.85, 0.08); } });
  muro("z", -8, 8, 22, { planta: 1, cuelga: (g, m) => {
    // Terapia: pantalla morada, aire, estantería de cuerdas
    m.caja(1.36, 0.84, 0.07, NEGRO, [10.1, 1.7, -7.78]).caja(0.1, 1.3, 0.1, NEGRO, [10.1, 0.65, -7.8]).caja(0.8, 0.05, 0.5, NEGRO, [10.1, 0.03, -7.7]); cuadro(g, pantallaMorada(im.blanco), 1.28, 0.76, 10.1, 1.7, -7.735, 0, true); aire(m, 12.1, 2.4, -7.93);
    m.caja(0.72, 0.95, 0.03, "#FAFAF7", [15.1, 1.9, -7.9]); for (let i = 0; i < 54; i++) m.caja(0.016, 0.016, 0.01, "#C2C8C6", [14.82 + (i % 9) * 0.07, 1.53 + Math.floor(i / 9) * 0.15, -7.88]); [["#E23D3D", 14.9, 2.2], ["#3FAE5A", 15.05, 2.24], ["#F08A2E", 15.25, 2.22], ["#2F8FC4", 15.36, 2.05]].forEach(([t, x, y]) => m.tubo(0.045, 0.1, t as string, [x as number, y as number, -7.83])); m.pon(new THREE.TorusGeometry(0.12, 0.022, 8, 24), "#C9A25E", [15.02, 1.02, -7.86]).pon(new THREE.TorusGeometry(0.12, 0.022, 8, 24), "#C9A25E", [15.02, 1.26, -7.86]); for (let i = 0; i < 4; i++) m.tubo(0.022, 1.5, ["#2B2E33", "#C2473B", "#2B2E33", "#6F5236"][i]!, [15.55 + i * 0.07, 0.78, -7.82]);
    // Postura: cartel y retícula
    cuadro(g, cartelVision(), 0.62, 0.84, 18.1, 1.65, -7.92); cuadro(g, reticula(), 1.05, 2.5, 19.9, 1.32, -7.92); aire(m, 17.2, 2.42, -7.93);
  } });
  muro("x", 8, -8, -2.5, { planta: 1, cuelga: (g) => { cuadro(g, lienzo(200, 140, (c) => { c.fillStyle = "#fff"; c.fillRect(0, 0, 200, 140); for (let i = 0; i < 24; i++) { c.fillStyle = TROFEOS[i % 8]!; c.fillRect(12 + (i % 6) * 30, 12 + Math.floor(i / 6) * 31, 24, 24); } }), 0.8, 0.56, 8.08, 1.7, -3, Math.PI / 2); } });
  // Medio tabique entre terapia y postura
  muro("x", 16.4, -8, -5.6, { planta: 1, cuelga: (_, m) => { m.caja(0.03, 1.6, 0.6, "#D4E2E4", [16.32, 1.2, -6.4]); } });
  { const b = new Lote(), g = new THREE.Group(); for (const [x0, z0, x1, z1] of [[5, 0, 11, 0], [5, -2.5, 5, -1.28]] as const) { const w = Math.hypot(x1 - x0, z1 - z0), v = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.95), cristal); v.position.set((x0 + x1) / 2, 0.52, (z0 + z1) / 2); if (x0 === x1) v.rotation.y = Math.PI / 2; g.add(v); b.barra([x0, 1.04, z0], [x1, 1.04, z1], 0.024, METAL); for (let i = 0; i <= Math.ceil(w / 1.5); i++) { const q = i / Math.ceil(w / 1.5); b.barra([x0 + (x1 - x0) * q, 0, z0 + (z1 - z0) * q], [x0 + (x1 - x0) * q, 1.04, z0 + (z1 - z0) * q], 0.018, METAL); } } g.add(b.malla(false)); alta.add(g); suelo.tapar(8, -0.12, 6, 0.24, 0, 1); suelo.tapar(5, -1.88, 0.24, 1.2, 0, 1); }
  // Recepción -------------------------------------------------------------
  l.suave(2.7, 1.12, 0.62, 0.02, BLANCO, [2.65, 0.56, 2.35]).suave(2.86, 0.05, 0.74, 0.02, "#FBFCFC", [2.65, 1.14, 2.35]).suave(0.6, 0.82, 1.3, 0.02, BLANCO, [1.35, 0.41, 1.5]).suave(0.66, 0.04, 1.36, 0.015, "#FBFCFC", [1.35, 0.84, 1.5]); suelo.tapar(2.65, 2.35, 2.8, 0.7); suelo.tapar(1.35, 1.5, 0.62, 1.3);
  const tl = new THREE.Texture(im.logo); tl.colorSpace = THREE.SRGBColorSpace; tl.needsUpdate = true; const marca = lamina(1.62, 1.62 * (im.logo.height / im.logo.width), tl); marca.position.set(2.75, 0.62, 2.664); raiz.add(marca);
  l.caja(0.5, 0.32, 0.03, NEGRO, [1.35, 1.08, 1.45], [0, Math.PI / 2, 0]).caja(0.05, 0.12, 0.05, NEGRO, [1.35, 0.9, 1.45]).caja(0.16, 0.02, 0.4, "#E9ECEE", [1.55, 0.87, 1.45]); l.suave(0.25, 0.02, 0.34, 0.008, "#C2473B", [3.0, 1.18, 2.3], [0, 0.3, 0]);
  // Orquídea y anturio del mostrador
  l.tubo(0.085, 0.17, "#F3F6F8", [1.75, 1.25, 2.35], undefined, 0.1); for (let i = 0; i < 6; i++) l.pon(new THREE.SphereGeometry(1, 8, 6).scale(0.055, 0.2, 0.014).translate(0, 0.17, 0).rotateX(1.15).rotateY(i * 1.05), HOJA2, [1.75, 1.33, 2.35]); l.barra([1.75, 1.32, 2.35], [1.7, 1.75, 2.36], 0.008, "#5A7A3A").barra([1.7, 1.75, 2.36], [1.95, 1.92, 2.36], 0.007, "#5A7A3A"); for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) { const a = (j / 5) * 6.28, x = 1.62 + i * 0.055, y = 1.78 + Math.sin(i * 0.6) * 0.1; l.bola(0.027, j % 2 ? "#D97BCB" : "#E9A3DE", [x + Math.cos(a) * 0.03, y + Math.sin(a) * 0.03, 2.38 + (i % 2) * 0.03], [1, 1, 0.4], 6); }
  l.tubo(0.085, 0.16, "#EBA9C5", [3.72, 1.25, 2.35], undefined, 0.1); hojas(l, 3.72, 1.32, 2.35, 13, 0.36, 0.075); for (let i = 0; i < 4; i++) { l.barra([3.72, 1.32, 2.35], [3.6 + i * 0.09, 1.72 + (i % 2) * 0.09, 2.38], 0.006, "#5A7A3A"); l.bola(0.055, "#D7263D", [3.6 + i * 0.09, 1.74 + (i % 2) * 0.09, 2.4], [1, 1.1, 0.35], 9).barra([3.6 + i * 0.09, 1.72 + (i % 2) * 0.09, 2.42], [3.61 + i * 0.09, 1.82 + (i % 2) * 0.09, 2.44], 0.009, "#F2D16B"); }
  // Balda con líquidos de lentillas junto a la escalera
  l.caja(1.1, 0.03, 0.22, BLANCO, [4.35, 1.3, 0.24]); for (let i = 0; i < 8; i++) l.caja(0.09, 0.2, 0.07, i % 2 ? "#3FA7A0" : "#EAF4F6", [3.92 + i * 0.12, 1.42, 0.24]);
  // Escalera blanca con barandilla de acero y plantas
  const N = 14, hu = (TRAMO.x1 - TRAMO.x0) / N, al = PISO / N, escalera = new Lote();
  for (let i = 0; i < N; i++) { const x = TRAMO.x0 + (i + 0.5) * hu, y = (i + 1) * al; escalera.caja(hu, y, 1.2, "#FBFCFC", [x, y / 2, -0.64]).caja(hu + 0.03, 0.03, 1.24, "#DDE3E5", [x - 0.01, y, -0.64]); if (i < N - 1) escalera.caja(hu, y + 0.22, 1.2, "#F4F6F6", [x, (y + 0.22) / 2, -1.86]); }
  const rampa = (x: number) => ((x - TRAMO.x0) / (TRAMO.x1 - TRAMO.x0)) * PISO; for (let i = 0; i <= 4; i++) { const x = TRAMO.x0 + 0.1 + i * 0.84; escalera.tubo(0.022, 1, METAL, [x, rampa(x) + 0.55, -0.02]); } for (const d of [1.05, 0.76, 0.48]) escalera.barra([TRAMO.x0, d + 0.02, -0.02], [TRAMO.x1, PISO + d + 0.02, -0.02], d > 1 ? 0.03 : 0.014, METAL);
  for (let i = 0; i < 6; i++) { const k = i * 2 + 1, x = TRAMO.x0 + (k + 0.5) * hu, y = (k + 1) * al + 0.22; maceta(escalera, x, -1.85, y, 0.22, i % 2 ? "#B5613E" : "#F4F4F0"); hojas(escalera, x, y + 0.2, -1.85, 13, 0.5 + (i % 3) * 0.12, 0.05, 1.2); }
  const peldanos = escalera.malla(); raiz.add(peldanos); suelo.tapar(3.15, -1.88, 3.7, 1.24); suelo.tapar(3.25, -0.12, 3.5, 0.24);
  // Sala de espera
  silla(l, 8.0, 0.55, 0); silla(l, 9.15, 0.55, 0); suelo.tapar(8, 0.5, 0.6, 0.6); suelo.tapar(9.15, 0.5, 0.6, 0.6);
  l.tubo(0.36, 0.035, "#E2C08F", [9.35, 0.46, 1.95], undefined, 0.36, 28); for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.78; l.caja(0.06, 0.45, 0.035, "#DDB983", [9.35 + Math.cos(a) * 0.28, 0.225, 1.95 + Math.sin(a) * 0.28], [0, -a, 0]); } l.caja(0.24, 0.012, 0.32, "#97468F", [9.3, 0.485, 1.95], [0, 0.4, 0]).caja(0.22, 0.012, 0.3, "#9BD8F0", [9.42, 0.495, 2.0], [0, -0.3, 0]); suelo.tapar(9.35, 1.95, 0.7, 0.7);
  maceta(l, 10.4, 0.5, 0, 0.36); hojas(l, 10.4, 0.36, 0.5, 20, 0.95, 0.045, 1.1); suelo.tapar(10.45, 0.5, 0.6, 0.6); maceta(l, 10.5, 4.35, 0, 0.36); hojas(l, 10.5, 0.36, 4.35, 18, 0.85, 0.045, 1.1); suelo.tapar(10.55, 4.35, 0.5, 0.4);
  const SOFA = "#7FB3BD", SOFA2 = "#8FC0C9"; l.suave(0.86, 0.24, 1.95, 0.1, SOFA, [10.38, 0.36, 2.45]).suave(0.7, 0.14, 0.84, 0.06, SOFA2, [10.3, 0.5, 2.03]).suave(0.7, 0.14, 0.84, 0.06, SOFA2, [10.3, 0.5, 2.88]).suave(0.22, 0.52, 1.95, 0.1, SOFA, [10.74, 0.72, 2.45], [0, 0, -0.12]).suave(0.74, 0.4, 0.17, 0.08, SOFA, [10.36, 0.55, 1.47]).suave(0.74, 0.4, 0.17, 0.08, SOFA, [10.36, 0.55, 3.43]); for (let i = 0; i < 8; i++) l.bola(0.015, "#5F929C", [10.61, 0.72 + (i % 2) * 0.13, 1.75 + i * 0.2], undefined, 6); for (const a of [1.6, 3.3]) for (const b of [10.08, 10.68]) l.tubo(0.02, 0.24, MADERA, [b, 0.12, a]); suelo.tapar(10.38, 2.45, 0.9, 2);
  l.suave(1.7, 0.012, 1.0, 0.005, "#97468F", [7.4, 0.008, 6.3]); // felpudo
  // Gabinete ---------------------------------------------------------------
  l.suave(1.55, 0.05, 0.78, 0.02, "#D8B380", [3.4, 0.75, -5.9]); for (const a of [-0.7, 0.7]) l.caja(0.05, 0.73, 0.7, "#F2F4F4", [3.4 + a, 0.365, -5.9]); suelo.tapar(3.4, -5.9, 1.55, 0.8); l.suave(0.36, 0.02, 0.26, 0.008, "#3A4046", [3.1, 0.785, -5.95]).suave(0.36, 0.24, 0.018, 0.008, "#3A4046", [3.1, 0.9, -6.1], [-0.25, 0, 0]).caja(0.22, 0.015, 0.3, BLANCO, [3.75, 0.783, -5.85], [0, 0.2, 0]);
  l.suave(0.52, 0.1, 0.5, 0.045, NEGRO, [3.4, 0.5, -6.75]).suave(0.5, 0.74, 0.1, 0.045, NEGRO, [3.4, 0.96, -6.98], [-0.1, 0, 0]).tubo(0.03, 0.42, "#3A3F45", [3.4, 0.24, -6.75]); for (let i = 0; i < 5; i++) l.barra([3.4, 0.08, -6.75], [3.4 + Math.cos(i * 1.257) * 0.28, 0.04, -6.75 + Math.sin(i * 1.257) * 0.28], 0.018, NEGRO); suelo.tapar(3.4, -6.8, 0.5, 0.5);
  for (const x of [2.95, 3.9]) { l.suave(0.46, 0.1, 0.46, 0.04, VERDE, [x, 0.46, -4.95]).suave(0.46, 0.66, 0.08, 0.035, VERDE, [x, 0.8, -4.73], [0.1, 0, 0]); for (const a of [-0.18, 0.18]) for (const b of [-0.18, 0.18]) l.tubo(0.014, 0.42, "#EEF1F2", [x + a, 0.21, -4.95 + b]); suelo.tapar(x, -4.9, 0.46, 0.5); }
  for (let i = 0; i < 5; i++) { l.caja(0.36, 0.025, 0.42, MADERA, [0.4, 0.2 + i * 0.42, -4.3]); for (let j = 0; j < 4; j++) l.caja(0.2, 0.15, 0.07, ["#4FB3C8", "#EAF4F6", "#7CC4BC", "#D9DEE2"][(i + j) % 4]!, [0.42, 0.29 + i * 0.42, -4.44 + j * 0.095]); } for (const a of [-0.2, 0.2]) for (const b of [0.23, 0.57]) l.caja(0.03, 2, 0.03, MADERA, [b, 1, -4.3 + a]); suelo.tapar(0.4, -4.3, 0.5, 0.5);
  l.suave(0.45, 0.7, 1.3, 0.02, "#FBFBF9", [0.35, 0.45, -5.6]).caja(0.47, 0.03, 1.33, MADERA, [0.35, 0.82, -5.6]); l.bola(0.09, "#F3EADB", [0.35, 0.95, -5.4]).bola(0.035, "#4A7BA5", [0.42, 0.96, -5.38]).tubo(0.05, 0.16, "#2F8FC4", [0.35, 0.92, -5.85]); suelo.tapar(0.35, -5.6, 0.5, 1.4); maceta(l, 4.75, -7.5, 0, 0.4); hojas(l, 4.75, 0.4, -7.5, 14, 0.75, 0.05); suelo.tapar(4.75, -7.5, 0.4, 0.4);
  // Unidad de refracción: sillón negro, columna, foróptero y lámpara de hendidura
  l.suave(0.6, 0.16, 0.6, 0.06, NEGRO, [6.9, 0.55, -6.6]).suave(0.16, 0.8, 0.56, 0.06, NEGRO, [7.24, 0.98, -6.6], [0, 0, -0.12]).suave(0.12, 0.24, 0.34, 0.05, NEGRO, [7.33, 1.5, -6.6]).tubo(0.09, 0.45, "#3A3F45", [6.95, 0.25, -6.6]).tubo(0.3, 0.05, "#3A3F45", [6.95, 0.03, -6.6], undefined, 0.28, 20); for (const a of [-0.32, 0.32]) l.suave(0.42, 0.06, 0.09, 0.025, "#2A2E33", [6.92, 0.8, -6.6 + a]); suelo.tapar(7.0, -6.6, 0.9, 0.8);
  l.tubo(0.07, 1.95, NEGRO, [7.6, 0.98, -7.5]).barra([7.6, 1.9, -7.5], [6.75, 1.95, -7.3], 0.03, "#E7EAEC").barra([6.75, 1.95, -7.3], [6.55, 1.78, -7.05], 0.022, METAL); for (const s of [-1, 1]) { l.pon(new THREE.CylinderGeometry(0.115, 0.115, 0.05, 24), "#F0F2F3", [6.5, 1.66, -7.0 + s * 0.13], [0, 0, Math.PI / 2]).pon(new THREE.TorusGeometry(0.075, 0.012, 8, 20), "#3A3F45", [6.47, 1.66, -7.0 + s * 0.13], [0, Math.PI / 2, 0]).pon(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 14), NEGRO, [6.47, 1.66, -7.0 + s * 0.13], [0, 0, Math.PI / 2]); } suelo.tapar(7.6, -7.5, 0.5, 0.5);
  l.suave(0.5, 0.045, 0.85, 0.02, "#F2F4F5", [5.95, 0.82, -6.6]).tubo(0.05, 0.8, "#D3D8DB", [5.95, 0.42, -6.6]).tubo(0.24, 0.04, "#C3C9CD", [5.95, 0.03, -6.6], undefined, 0.22, 20).caja(0.14, 0.06, 0.2, "#E9ECEE", [5.9, 0.88, -6.75]).tubo(0.035, 0.42, "#F4F6F7", [5.95, 1.1, -6.75]).suave(0.12, 0.24, 0.14, 0.03, BLANCO, [5.95, 1.32, -6.75]).tubo(0.03, 0.16, NEGRO, [5.84, 1.32, -6.72], [0, 0, Math.PI / 2]).tubo(0.03, 0.16, NEGRO, [5.84, 1.32, -6.79], [0, 0, Math.PI / 2]).barra([6.14, 0.86, -6.88], [6.14, 1.42, -6.88], 0.012, METAL).barra([6.14, 0.86, -6.62], [6.14, 1.42, -6.62], 0.012, METAL).barra([6.14, 1.42, -6.88], [6.14, 1.42, -6.62], 0.016, "#3A3F45"); suelo.tapar(5.95, -6.6, 0.55, 0.9);
  l.caja(0.03, 0.27, 0.4, "#23272C", [6.05, 1.0, -6.32], [0, 0, 0.18]).caja(0.28, 0.018, 0.4, "#2B3036", [5.9, 0.855, -6.32]); const ojoPantalla = lamina(0.36, 0.23, lienzo(320, 200, (c, W, H) => { c.fillStyle = "#C9D8E0"; c.fillRect(0, 0, W, H); c.fillStyle = "#F4E4DC"; c.beginPath(); c.ellipse(W / 2, H / 2, 140, 74, 0, 0, 7); c.fill(); c.fillStyle = "#6B4A34"; c.beginPath(); c.arc(W / 2, H / 2, 58, 0, 7); c.fill(); c.fillStyle = "#120B08"; c.beginPath(); c.arc(W / 2, H / 2, 24, 0, 7); c.fill(); }), true); ojoPantalla.position.set(6.03, 1.0, -6.32); ojoPantalla.rotation.set(0, -Math.PI / 2, 0); raiz.add(ojoPantalla);
  l.tubo(0.2, 0.06, "#F4F6F7", [5.1, 0.62, -6.7], undefined, 0.2, 20).tubo(0.025, 0.55, METAL, [5.1, 0.32, -6.7]).tubo(0.22, 0.03, METAL, [5.1, 0.03, -6.7], undefined, 0.2, 18);
  const luces: THREE.Mesh[] = [];
  arriba(new Lote(), alta, { tapar: (x, z, w, d) => suelo.tapar(x, z, w, d, 0, 1) });
  /** Los muebles de la planta de arriba, con el suelo a la altura 0. */
  function arriba(l: Lote, raiz: THREE.Group, suelo: { tapar: (x: number, z: number, w: number, d: number) => void }) {
  // Sala amplia -------------------------------------------------------------
  archivador(l, 14.95, 0.45, 4); l.caja(0.44, 0.28, 0.34, "#D8B77C", [14.95, 1.46, 0.42]).pon(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 16), "#E2622D", [14.86, 1.49, 0.6], [Math.PI / 2, 0, 0]).pon(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 16), NEGRO, [15.03, 1.49, 0.6], [Math.PI / 2, 0, 0]).caja(0.17, 0.02, 0.02, NEGRO, [14.96, 1.4, 0.6], [0, 0, 0.15]); suelo.tapar(14.95, 0.42, 0.5, 0.65);
  estanteria(l, 20.6, 0.32, 2, 6, 11); suelo.tapar(20.6, 0.32, 2.3, 0.45); for (let i = 0; i < 9; i++) l.caja(0.12, 0.1 + (i % 4) * 0.05, 0.16, TROFEOS[(i * 3) % 8]!, [19.7 + i * 0.22, 0.8 + (i % 4) * 0.025, 0.32]);
  for (const [i, t] of ["#C9D64A", "#E2622D", "#2F8FC4", "#D94B4B"].entries()) l.tubo(0.05, 0.12, t, [21.2 + i * 0.12, 0.83, 0.42]);
  for (const [x, y] of [[15.95, 1.35], [16.55, 1.32], [16.75, 1.75], [15.75, 1.75], [16.2, 2.1], [16.25, 1.02], [15.55, 1.12], [16.95, 1.1]] as const) { const o = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.078, 0.035, 26).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: "#FFFFFF", emissive: "#000000" })); o.position.set(x, y, 0.095); raiz.add(o); luces.push(o); }
  mesa(l, 19.6, 2.1, 1.5, 0.78, "#DCBF93"); sillaBlanca(l, 19.2, 1.45, 0); sillaBlanca(l, 20.0, 2.75, Math.PI); suelo.tapar(19.6, 2.1, 1.5, 0.85); suelo.tapar(19.2, 1.45, 0.42, 0.42); suelo.tapar(20, 2.8, 0.42, 0.42);
  mesa(l, 16.5, 3.6, 1.35, 0.75, "#FDFDFC"); sillaBlanca(l, 16.5, 2.95, 0); suelo.tapar(16.5, 3.6, 1.35, 0.8); suelo.tapar(16.5, 2.95, 0.42, 0.42);
  l.caja(0.5, 0.32, 0.02, "#FBFBF9", [16.75, 0.88, 3.6], [-0.9, 0.2, 0]); for (let i = 0; i < 18; i++) l.caja(0.03, 0.03, 0.01, ["#D94B4B", "#97468F", "#2F8FC4"][i % 3]!, [16.58 + (i % 6) * 0.065, 0.85 + Math.floor(i / 6) * 0.045, 3.68 - Math.floor(i / 6) * 0.07], [-0.9, 0.2, 0]);
  // Barra de equilibrio, piedras y plato
  l.caja(3.3, 0.05, 0.36, "#2C62B8", [13.6, 0.03, 5.75]).suave(3.1, 0.08, 0.16, 0.015, "#F0D591", [13.6, 0.09, 5.75]); for (let i = 0; i < 6; i++) l.tubo(0.012, 0.005, "#8C6B3B", [12.35 + i * 0.5, 0.132, 5.75]);
  [["#2F5C8F", 18.0], ["#8B7BC8", 18.55], ["#F07F35", 19.1], ["#2FA58B", 19.65]].forEach(([t, x], i) => l.bola(0.17 + i * 0.012, t as string, [x as number, 0.02, 5.6 + (i % 2) * 0.12], [1, 0.75, 1], 18)); l.pon(new THREE.CylinderGeometry(0.27, 0.13, 0.1, 28), "#9B8AD0", [12.7, 0.08, 3.75]).suave(0.5, 0.26, 0.36, 0.02, "#C9A03F", [21.5, 0.14, 4.6]); suelo.tapar(12.7, 3.75, 0.5, 0.5); suelo.tapar(21.5, 4.6, 0.5, 0.4);
  // Panel de cristal con pegatinas
  { const g = new THREE.Group(), m = new Lote(); m.barra([0, 0, -0.75], [0, 2.2, -0.75], 0.025, METAL).barra([0, 0, 0.75], [0, 2.2, 0.75], 0.025, METAL).barra([0, 2.2, -0.75], [0, 2.2, 0.75], 0.02, METAL).caja(0.4, 0.03, 0.08, METAL, [0, 0.02, -0.75]).caja(0.4, 0.03, 0.08, METAL, [0, 0.02, 0.75]); for (let i = 0; i < 18; i++) m.pon(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 12), i % 4 ? "#D0342C" : "#2F9E57", [0.01, 0.8 + ((i * 37) % 120) / 100, -0.6 + ((i * 53) % 120) / 100], [0, 0, Math.PI / 2]); const v = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.6), cristal); v.rotation.y = Math.PI / 2; v.position.y = 1.4; g.add(m.malla(false), v); mover(g, 11.7, 0, 2.9); raiz.add(g); suelo.tapar(11.7, 2.9, 0.3, 1.6); }
  maceta(l, 21.5, 6.45, 0, 0.36); hojas(l, 21.5, 0.36, 6.45, 18, 0.9, 0.045, 1.1); suelo.tapar(21.5, 6.45, 0.5, 0.5);
  // Terapia -----------------------------------------------------------------
  l.tubo(0.62, 0.035, "#17181B", [11.9, 0.3, -6.9], undefined, 0.62, 36).pon(new THREE.TorusGeometry(0.62, 0.028, 8, 40), "#2B2E33", [11.9, 0.3, -6.9], [Math.PI / 2, 0, 0]); for (let i = 0; i < 6; i++) l.tubo(0.018, 0.3, "#3A3F45", [11.9 + Math.cos(i * 1.047) * 0.56, 0.15, -6.9 + Math.sin(i * 1.047) * 0.56]); suelo.tapar(11.9, -6.9, 1.3, 1.3);
  estanteria(l, 14.05, -7.75, 5, 2, 5); suelo.tapar(14.05, -7.75, 0.8, 0.4); mesa(l, 13.7, -4.4, 1.5, 0.75, "#FBFBFA"); suelo.tapar(13.7, -4.4, 1.5, 0.8);
  const violeta = (x: number, z: number, giro: number) => { const s = Math.sin(giro), c = Math.cos(giro); l.suave(0.44, 0.08, 0.42, 0.04, "#5E2A5C", [x, 0.46, z], [0, giro, 0]).suave(0.42, 0.36, 0.05, 0.025, "#5E2A5C", [x - 0.2 * s, 0.68, z - 0.2 * c], [-0.15, giro, 0]); for (const [a, b] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]] as const) l.barra([x + a * 0.5, 0.42, z + b * 0.5], [x + a * 1.4, 0, z + b * 1.4], 0.014, MADERA); suelo.tapar(x, z, 0.4, 0.4); };
  violeta(13.7, -5.1, 0); violeta(9.3, -4.6, Math.PI / 2 * 3); mesa(l, 8.62, -4.6, 0.65, 1.5, BLANCO, NEGRO); suelo.tapar(8.6, -4.6, 0.7, 1.5); l.suave(0.36, 0.14, 0.5, 0.03, "#2B2F35", [8.6, 0.84, -4.9]).tubo(0.03, 0.4, "#2B2F35", [8.5, 1.05, -4.9]).suave(0.2, 0.1, 0.34, 0.03, "#2B2F35", [8.62, 1.28, -4.9]);
  // Cajas de figuras de colores (parquetry) sobre la mesa
  for (let i = 0; i < 9; i++) l.caja(0.075, 0.02, 0.075, TROFEOS[i % 5]!, [13.35 + (i % 3) * 0.1, 0.775, -4.5 + Math.floor(i / 3) * 0.1], [0, (i % 4) * 0.4, 0]); l.suave(0.42, 0.06, 0.28, 0.01, "#3E3A8C", [14.15, 0.79, -4.35]);
  l.caja(0.13, 0.08, 2.7, "#B9824C", [10.2, 0.05, -4.2], [0, 0.08, 0]).caja(0.13, 0.08, 2.7, "#C89058", [10.42, 0.05, -4.2], [0, 0.08, 0]);
  // Red de rebote y colchonetas
  for (let i = 0; i < 4; i++) l.suave(1.25, 0.09, 0.75, 0.02, i % 2 ? "#8BC83F" : "#2F7D4C", [15.5, 0.05 + i * 0.092, -1.35]); { const g = new Lote(); const a = 0.62; for (const s of [-1, 1]) g.barra([s * 0.55, 0, 0.42], [s * 0.55, a, -0.32], 0.028, "#2A9BD0").barra([s * 0.55, a, -0.32], [s * 0.55, 0, -0.5], 0.022, "#2A9BD0"); g.barra([-0.55, 0, 0.42], [0.55, 0, 0.42], 0.028, "#2A9BD0").barra([-0.55, a, -0.32], [0.55, a, -0.32], 0.028, "#2A9BD0"); for (let i = 1; i < 9; i++) g.barra([-0.55 + i * 0.122, 0.0, 0.42], [-0.55 + i * 0.122, a, -0.32], 0.004, i % 2 ? "#E8ECEE" : "#D94B4B"); for (let i = 1; i < 7; i++) g.barra([-0.55, a * i / 7, 0.42 - 0.74 * i / 7], [0.55, a * i / 7, 0.42 - 0.74 * i / 7], 0.004, "#E8ECEE"); const m = g.malla(); mover(m, 15.5, 0.4, -1.35, -0.35); raiz.add(m); } suelo.tapar(15.5, -1.35, 1.4, 0.95);
  l.bola(0.3, "#C6D94F", [8.5, 0.3, -3.0], undefined, 22).bola(0.26, "#C9CDD2", [9.12, 0.26, -2.85], undefined, 20); suelo.tapar(8.8, -2.95, 1.1, 0.7);
  // Postura -------------------------------------------------------------------
  l.suave(0.9, 2.05, 0.5, 0.02, "#FBFCFB", [17.05, 1.03, -7.65]); for (let i = 0; i < 7; i++) l.caja(0.17, 0.23, 0.01, ["#F7F0DD", "#E6F2FA", "#FBE8EF", "#EEF6EA"][i % 4]!, [16.82 + (i % 3) * 0.22, 1.75 - Math.floor(i / 3) * 0.32, -7.39], [0, 0, (i % 3) * 0.05 - 0.05]); suelo.tapar(17.05, -7.65, 0.95, 0.6); archivador(l, 21.6, -7.6, 4, -Math.PI / 2); suelo.tapar(21.6, -7.6, 0.6, 0.5);
  const diana = lamina(1.1, 1.1, lienzo(256, 256, (c, W) => { c.clearRect(0, 0, W, W); c.fillStyle = "#FDFDFD"; c.beginPath(); c.arc(128, 128, 124, 0, 7); c.fill(); c.strokeStyle = "#2B2E33"; c.lineWidth = 4; c.stroke(); for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.cos(i * 0.785) * 122, 128 + Math.sin(i * 0.785) * 122); c.stroke(); } }), false, true); diana.rotation.x = -Math.PI / 2; diana.position.set(18.3, 0.012, -6.5); raiz.add(diana);
  const base = lamina(1.05, 0.9, lienzo(256, 220, (c) => { c.fillStyle = "#FDFDFD"; c.fillRect(0, 0, 256, 220); c.strokeStyle = "#2B2E33"; c.lineWidth = 4; c.strokeRect(2, 2, 252, 216); c.beginPath(); c.moveTo(0, 190); c.lineTo(128, 40); c.lineTo(256, 190); c.moveTo(80, 110); c.lineTo(128, 60); c.lineTo(176, 110); c.lineTo(128, 160); c.closePath(); c.stroke(); c.strokeStyle = "#C2273A"; c.beginPath(); c.moveTo(128, 0); c.lineTo(128, 220); c.stroke(); })); base.rotation.x = -Math.PI / 2; base.position.set(19.9, 0.013, -7.4); raiz.add(base); l.caja(0.05, 0.008, 5, "#2FA58B", [19.9, 0.008, -4.4]);
  mesa(l, 18.3, -3.4, 1.7, 0.8, "#E6CFA6"); suelo.tapar(18.3, -3.4, 1.7, 0.85); l.suave(0.9, 0.05, 0.22, 0.02, "#EEF1F2", [18.2, 1.28, -3.4]).suave(0.7, 0.26, 0.28, 0.05, "#F4F6F6", [18.2, 1.0, -3.4], [0.35, 0, 0]).caja(0.16, 0.12, 0.02, "#9FC4FF", [18.2, 1.08, -3.24], [0.35, 0, 0]).suave(0.95, 0.06, 0.4, 0.02, "#C9CFD1", [18.2, 0.8, -3.4]); for (const s of [-0.42, 0.42]) l.barra([18.2 + s, 0.8, -3.4], [18.2 + s, 1.28, -3.4], 0.025, "#C9CFD1"); for (let i = 0; i < 4; i++) l.suave(0.13, 0.012, 0.05, 0.004, ["#3B49B8", "#B8551E", "#A32C8C", "#2F9E57"][i]!, [18.75 + (i % 2) * 0.16, 0.78, -3.55 + Math.floor(i / 2) * 0.12], [0, i * 0.4, 0]);
  violeta(18.3, -2.75, Math.PI); l.caja(0.08, 1.35, 1.0, NEGRO, [21.88, 1.35, -2.7]); for (let i = 0; i < 24; i++) l.caja(0.012, 0.3, 0.22, i % 5 ? "#F4F6F6" : "#A9D8CF", [21.8 - (i % 3) * 0.03, 0.85 + Math.floor(i / 4) * 0.2, -3.05 + (i % 4) * 0.24], [0, 0, 0.35]);
    raiz.add(l.malla());
  }
  raiz.add(l.malla());
  // Pelotas colgadas y cordón ------------------------------------------------
  const colgantes: THREE.Group[] = []; const colgar = (x: number, z: number, y: number, r: number, m: THREE.Material) => { const g = new THREE.Group(); g.position.set(x, 3.0, z); const h = new Lote(); h.barra([0, 0, 0], [0, y - 3 + r, 0], 0.005, "#E9EDEE").tubo(0.018, 0.03, "#E9EDEE", [0, y - 3 + r + 0.01, 0]); const b = new THREE.Mesh(new THREE.SphereGeometry(r, 26, 18), m); b.position.y = y - 3; b.castShadow = true; g.add(h.malla(false), b); alta.add(g); colgantes.push(g); return b; };
  const roja = new THREE.MeshLambertMaterial({ color: "#D8342F" }), letras = colgar(12.9, -2.7, 1.3, 0.1, new THREE.MeshLambertMaterial({ map: letraPelota() })); colgar(15.1, 4.9, 1.45, 0.055, roja); colgar(18.2, 1.7, 1.6, 0.05, roja); colgar(20.7, 4.0, 1.5, 0.05, roja); colgar(9.4, -6.3, 1.75, 0.05, roja);
  const cuentas = new THREE.Group(); cuentas.visible = false; alta.add(cuentas);

  const sala = (x: number, z: number, p: Planta): Sala => enEscalera(x, z) ? "escalera" : p ? (z > 0 ? "amplia" : z > -2.5 && x < 12.4 ? "galeria" : x < 16.4 ? "terapia" : "postura") : z > 7 ? "calle" : z > -0.05 || x < 5 && z > -2.5 ? "recepcion" : z > -2.5 ? "pasillo" : "gabinete";
  let abre = 0;
  return { raiz, alta, tejado, lados, escalera: peldanos, suelo, muros, sala, luces, colgantes, puerta, cuentas, letras, ojoPantalla,
    mover(dt, t) { colgantes.forEach((g, i) => { if (g.userData.libre) return; g.rotation.x = Math.sin(t * 1.1 + i) * 0.03; g.rotation.z = Math.cos(t * 0.9 + i * 2) * 0.03; }); abre += ((puerta.userData.abrir ? 1 : 0) - abre) * Math.min(1, dt * 5); puerta.children[0]!.position.x = -0.4 - abre * 0.72; puerta.children[1]!.position.x = 0.4 + abre * 0.72; } };
}
