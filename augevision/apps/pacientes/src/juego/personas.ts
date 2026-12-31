// Las cuatro profesionales y los pacientes. Las profesionales se han dibujado mirando las fotografías del equipo
// que ya enseña la app; los pacientes son inventados y no se parecen a nadie.
import * as THREE from "three";
import { Lote, lienzo, mechon, type Pincel } from "./piezas";

export type Peinado = "ondas" | "coleta" | "media" | "lisa" | "corto" | "trenzas" | "canas" | "rizos";
export type Aspecto = {
  piel: string; pelo: string; reflejo: string; peinado: Peinado; ojos: string; ceja: string; cejaGrueso: number; cejaArco: number; labios: string; sonrisa: number;
  cara: { ancho: number; barbilla: number; largo: number }; gafas?: string; pendientes?: string; nariz?: boolean; pulsera?: string; reloj?: boolean; arrugas?: boolean; pestañas: number;
  ropa?: { arriba: string; abajo: string; zapatos: string; dibujo?: "rayas" | "numero" | "estrella" }; alto?: number; nino?: boolean; insignias?: number; volumen?: number;
};
export type Gesto = "quieta" | "saludar" | "tableta" | "senalar" | "sujetar" | "trabajar" | "equilibrio" | "celebrar" | "botar" | "sentada";
const UNIFORME = "#A02A96", UNIFORME_SOMBRA = "#862080";
const mezcla = (a: string, b: string, t: number) => "#" + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();

/** Cara dibujada: se proyecta de frente sobre la cabeza. */
function cara(c: Pincel, a: Aspecto, cerrados: boolean) {
  const M = 256, px = (x: number) => M + x * M, py = (y: number) => M - y * M;
  c.fillStyle = a.piel; c.fillRect(0, 0, 512, 512);
  const mancha = (x: number, y: number, r: number, tinta: string, f: number) => { const g = c.createRadialGradient(px(x), py(y), 0, px(x), py(y), r * M); g.addColorStop(0, tinta); g.addColorStop(1, tinta.slice(0, 7) + "00"); c.globalAlpha = f; c.fillStyle = g; c.fillRect(0, 0, 512, 512); c.globalAlpha = 1; };
  const rubor = mezcla(a.piel, "#D8453E", 0.55), sombra = mezcla(a.piel, "#7A3A22", 0.6);
  mancha(-0.46, -0.2, 0.26, rubor, 0.34); mancha(0.46, -0.2, 0.26, rubor, 0.34);
  mancha(-0.33, 0.13, 0.2, sombra, 0.3); mancha(0.33, 0.13, 0.2, sombra, 0.3); mancha(0, -0.82, 0.32, sombra, 0.22);
  for (const s of [-1, 1]) {
    c.save(); c.translate(px(0.35 * s), py(0.05)); c.scale(s, 1);
    const w = a.nino ? 50 : 47, h = a.nino ? 33 : 25;
    if (cerrados) { c.strokeStyle = "#2A1712"; c.lineWidth = 6; c.lineCap = "round"; c.beginPath(); c.moveTo(-w, 0); c.quadraticCurveTo(0, h * 0.9, w, -2); c.stroke(); }
    else {
      const forma = () => { c.beginPath(); c.moveTo(-w, 5); c.quadraticCurveTo(-w * 0.35, -h * 1.5, w, -5); c.quadraticCurveTo(w * 0.25, h * 1.25, -w, 5); };
      forma(); c.fillStyle = "#FFFDFB"; c.fill(); c.save(); c.clip();
      const r = a.nino ? 27 : 23, g = c.createRadialGradient(0, 3, 2, 0, 0, r); g.addColorStop(0, mezcla(a.ojos, "#FFFFFF", 0.22)); g.addColorStop(0.7, a.ojos); g.addColorStop(1, mezcla(a.ojos, "#000000", 0.6));
      c.fillStyle = g; c.beginPath(); c.arc(0, -1, r, 0, 7); c.fill(); c.fillStyle = "#120906"; c.beginPath(); c.arc(0, -1, r * 0.48, 0, 7); c.fill();
      c.fillStyle = "rgba(60,20,20,.22)"; c.fillRect(-w, -h * 1.2, w * 2, h * 0.75); c.fillStyle = "#fff"; c.beginPath(); c.arc(s * -6, -8, 5.2, 0, 7); c.arc(s * 6, 6, 2.4, 0, 7); c.fill(); c.restore();
      c.strokeStyle = "#1D100D"; c.lineCap = "round"; c.lineWidth = 3.4 + a.pestañas * 1.7; c.beginPath(); c.moveTo(-w, 5); c.quadraticCurveTo(-w * 0.35, -h * 1.5, w, -5); if (a.pestañas) c.lineTo(w + 5 * a.pestañas, -8 - 2 * a.pestañas); c.stroke();
      c.strokeStyle = sombra; c.globalAlpha = 0.55; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-w * 0.85, -h * 0.75); c.quadraticCurveTo(-w * 0.2, -h * 2.05, w * 1.02, -h * 0.85); c.stroke();
      c.lineWidth = 2; c.beginPath(); c.moveTo(-w * 0.7, h * 0.85); c.quadraticCurveTo(0, h * 1.3, w * 0.8, h * 0.4); c.stroke(); c.globalAlpha = 1;
    }
    // Ceja
    c.fillStyle = a.ceja; c.beginPath(); const y = -h - 25, g2 = a.cejaGrueso, arco = a.cejaArco; c.moveTo(-w * 1.02, y + 7); c.quadraticCurveTo(-w * 0.1, y - arco - g2, w * 1.25, y + 5); c.quadraticCurveTo(0, y - arco + g2 * 1.0, -w * 1.02, y + 7 + g2); c.fill();
    c.restore();
  }
  // Nariz: solo la sombra, el volumen lo da la cabeza
  c.strokeStyle = sombra; c.globalAlpha = 0.5; c.lineWidth = 3.5; c.lineCap = "round"; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(px(0.045 * s), py(-0.232)); c.quadraticCurveTo(px(0.085 * s), py(-0.262), px(0.1 * s), py(-0.215)); c.stroke(); } c.globalAlpha = 1;
  if (a.nariz) { c.fillStyle = "#F4F7FA"; c.beginPath(); c.arc(px(-0.108), py(-0.185), 4, 0, 7); c.fill(); }
  // Boca
  const m = 0.18 + a.sonrisa * 0.11, yb = -0.45, x0 = px(-m), x1 = px(m), y0 = py(yb), sube = 5 + a.sonrisa * 13, abre = 16 + a.sonrisa * 30;
  if (a.sonrisa > 0.45) {
    c.beginPath(); c.moveTo(x0, y0 - sube); c.quadraticCurveTo(256, y0 + 5, x1, y0 - sube); c.quadraticCurveTo(256, y0 + abre * 1.7, x0, y0 - sube); c.fillStyle = "#6E1F28"; c.fill();
    c.save(); c.clip(); c.fillStyle = "#FFFEFC"; c.beginPath(); c.moveTo(x0, y0 - sube); c.quadraticCurveTo(256, y0 + 3, x1, y0 - sube); c.quadraticCurveTo(256, y0 + abre * 1.2, x0, y0 - sube); c.fill(); c.strokeStyle = "rgba(150,120,120,.28)"; c.lineWidth = 1.2; for (let i = -3; i <= 3; i++) { c.beginPath(); c.moveTo(256 + i * 11, y0 - 14); c.lineTo(256 + i * 10, y0 + 26); c.stroke(); } c.restore();
    c.lineJoin = "round"; c.strokeStyle = a.labios; c.lineWidth = 6.5; c.beginPath(); c.moveTo(x0, y0 - sube); c.quadraticCurveTo(256 - 26, y0 - 7, 256, y0 - 2); c.quadraticCurveTo(256 + 26, y0 - 7, x1, y0 - sube); c.stroke();
    c.lineWidth = 8.5; c.beginPath(); c.moveTo(x0, y0 - sube); c.quadraticCurveTo(256, y0 + abre * 1.75, x1, y0 - sube); c.stroke();
  } else {
    c.fillStyle = a.labios; c.beginPath(); c.moveTo(x0, y0 - sube); c.quadraticCurveTo(256 - 22, y0 - 15, 256, y0 - 8); c.quadraticCurveTo(256 + 22, y0 - 15, x1, y0 - sube); c.quadraticCurveTo(256, y0 + 24, x0, y0 - sube); c.fill();
    c.strokeStyle = mezcla(a.labios, "#3A0A12", 0.55); c.lineWidth = 2.6; c.beginPath(); c.moveTo(x0 - 3, y0 - sube - 1); c.quadraticCurveTo(256, y0 + 6, x1 + 3, y0 - sube - 1); c.stroke();
  }
  c.strokeStyle = sombra; c.globalAlpha = 0.32; c.lineWidth = 3; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(px(0.17 * s), py(-0.24)); c.quadraticCurveTo(px((m + 0.09) * s), py(-0.33), px((m + 0.065) * s), py(-0.47)); c.stroke(); }
  if (a.arrugas) for (const s of [-1, 1]) for (const d of [0, 0.05]) { c.beginPath(); c.moveTo(px(0.56 * s), py(0.06 - d)); c.lineTo(px(0.66 * s), py(0.1 - d * 2.4)); c.stroke(); }
  c.globalAlpha = 1;
}
/** Casaca morada de la clínica: cuello cruzado, broches plateados, el símbolo bordado y las chapas. */
function casaca(a: Aspecto, bordado?: CanvasImageSource) {
  return lienzo(1024, 512, (c, W, H) => {
    const cx = W / 2; c.fillStyle = UNIFORME; c.fillRect(0, 0, W, H);
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "rgba(255,255,255,.07)"); g.addColorStop(1, "rgba(60,0,60,.18)"); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.strokeStyle = UNIFORME_SOMBRA; c.lineWidth = 4; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(cx + s * 128, 120); c.quadraticCurveTo(cx + s * 78, 250, cx + s * 100, 512); c.stroke(); c.strokeRect(cx + s * 128 - 42, 372, 84, 96); }
    c.fillStyle = a.piel; c.beginPath(); c.moveTo(cx - 82, 0); c.lineTo(cx + 82, 0); c.lineTo(cx + 14, 152); c.quadraticCurveTo(cx, 164, cx - 10, 150); c.fill();
    c.strokeStyle = UNIFORME_SOMBRA; c.lineWidth = 6; c.beginPath(); c.moveTo(cx - 84, 0); c.lineTo(cx + 46, 190); c.quadraticCurveTo(cx + 56, 330, cx + 34, 512); c.moveTo(cx + 84, 0); c.lineTo(cx + 12, 146); c.stroke();
    c.fillStyle = "#D9DEE2"; for (const y of [168, 222]) { c.save(); c.translate(cx + 58, y); c.rotate(0.12); c.fillRect(-14, -7, 28, 14); c.fillStyle = "#8E979E"; c.fillRect(-1, -7, 2, 14); c.fillStyle = "#D9DEE2"; c.restore(); }
    if (bordado) c.drawImage(bordado, cx - 138, 168, 68, 42);
    c.fillStyle = "#F7EAF6"; c.font = "700 14px sans-serif"; c.textAlign = "center"; c.fillText("AUGEVISIÓN", cx - 104, 226);
    const chapas = [[-52, 150, 21, "#EAF6FB", "#2C93B8"], [-24, 184, 18, "#FFFFFF", "#B24AA8"], [-62, 192, 19, "#F4F1E8", "#4A8F83"]] as const;
    for (const [x, y, r, f, t] of chapas.slice(0, a.insignias ?? 1)) { c.fillStyle = f; c.beginPath(); c.arc(cx + x - 8, y, r, 0, 7); c.fill(); c.strokeStyle = t; c.lineWidth = 3; c.beginPath(); c.arc(cx + x - 8, y, r - 4, 0, 7); c.stroke(); c.fillStyle = t; c.beginPath(); c.arc(cx + x - 8, y, r * 0.35, 0, 7); c.fill(); }
  });
}
function camiseta(a: Aspecto) {
  const r = a.ropa!;
  return lienzo(512, 256, (c, W, H) => {
    c.fillStyle = r.arriba; c.fillRect(0, 0, W, H);
    if (r.dibujo === "rayas") { c.fillStyle = "rgba(255,255,255,.75)"; for (let y = 60; y < H; y += 44) c.fillRect(0, y, W, 17); }
    if (r.dibujo === "numero") { c.fillStyle = "#fff"; c.font = "800 96px sans-serif"; c.textAlign = "center"; c.fillText("7", W / 2, 165); }
    if (r.dibujo === "estrella") { c.fillStyle = "#fff"; c.beginPath(); for (let i = 0; i < 10; i++) { const q = i % 2 ? 15 : 34, t = (i / 10) * Math.PI * 2 - Math.PI / 2; c.lineTo(W / 2 + Math.cos(t) * q, 120 + Math.sin(t) * q); } c.fill(); }
    c.fillStyle = a.piel; c.beginPath(); c.ellipse(W / 2, 0, 44, 34, 0, 0, 7); c.fill();
  });
}
const R = 0.168;
/** Cabeza esculpida: pómulos, barbilla y nariz salen de deformar una esfera. */
function cabeza(a: Aspecto) {
  const g = new THREE.SphereGeometry(R, 40, 32), p = g.attributes.position!, uv = g.attributes.uv!, k = a.cara;
  for (let i = 0; i < p.count; i++) {
    const x0 = p.getX(i) / R, y0 = p.getY(i) / R, z0 = p.getZ(i) / R, abajo = Math.max(0, -y0), frente = Math.max(0, z0);
    let x = x0 * k.ancho * (1 - abajo ** 1.6 * k.barbilla), y = y0 * (y0 < 0 ? k.largo : 1.02), z = z0 * (y0 < 0 ? 1 - abajo ** 2 * 0.2 : 1) * (z0 < 0 ? 1.04 : 0.94);
    z += frente * 0.05 * Math.exp(-((y0 + 0.78) ** 2) / 0.03 - x0 ** 2 / 0.05); // barbilla
    const naso = Math.exp(-(x0 ** 2) / (a.nino ? 0.012 : 0.0085)); z += frente * naso * ((a.nino ? 0.09 : 0.135) * Math.exp(-((y0 + 0.19) ** 2) / 0.012) + 0.06 * Math.exp(-((y0 + 0.02) ** 2) / 0.03));
    z -= frente * 0.035 * Math.exp(-((Math.abs(x0) - 0.34) ** 2) / 0.02 - (y0 - 0.06) ** 2 / 0.012); // cuencas
    p.setXYZ(i, x * R, y * R, z * R);
    if (z0 > 0.02) uv.setXY(i, 0.5 + x0 * 0.5, 0.5 + y0 * 0.5); else uv.setXY(i, 0.01, 0.99);
  }
  g.computeVertexNormals(); return g;
}
/** Casquete de pelo pegado al cráneo, abierto por delante según el nacimiento del pelo. */
function casquete(k: Aspecto["cara"], grosor: number, borde: (x: number, z: number) => number) {
  const g = new THREE.SphereGeometry(R * grosor, 80, 60).toNonIndexed(), p = g.attributes.position!, pos: number[] = [], S = R * grosor;
  for (let i = 0; i < p.count; i += 3) {
    let x = 0, y = 0, z = 0; for (let j = 0; j < 3; j++) { x += p.getX(i + j) / 3 / S; y += p.getY(i + j) / 3 / S; z += p.getZ(i + j) / 3 / S; }
    if (y > borde(x, z)) for (let j = 0; j < 3; j++) pos.push(p.getX(i + j) * k.ancho * 1.01, p.getY(i + j) * 1.03, p.getZ(i + j) * 1.03);
  }
  const s = new THREE.BufferGeometry(); s.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const n = pos.map((_, i) => { const j = i - (i % 3), l = Math.hypot(pos[j]!, pos[j + 1]!, pos[j + 2]!); return pos[i]! / l; }); s.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
  return s;
}
type P3 = [number, number, number];
/** Punto sobre el cráneo: `a` da la vuelta (0 = frente, 90 = derecha de la imagen) y `h` es la altura de -1 a 1. */
const sobre = (a: number, h: number, sale = 1.07): P3 => { const t = (a * Math.PI) / 180, r = Math.sqrt(Math.max(0, 1 - h * h)); return [Math.sin(t) * r * R * sale, h * R * sale, Math.cos(t) * r * R * sale]; };
function pelo(a: Aspecto) {
  const l = new Lote(true), k = a.cara, tono = (i: number) => mezcla(a.pelo, a.reflejo, [0.06, 0.45, 0.2, 0.7, 0.1, 0.32][i % 6]! * (a.peinado === "lisa" ? 0.62 : 1)), v = a.volumen ?? 1;
  const nace = (frente: number, sien: number) => (x: number, z: number) => (z > 0.05 ? frente - (frente - sien) * Math.min(1, Math.abs(x) / 0.86) ** 2.4 : z > -0.25 ? sien - 0.25 : -0.72);
  /** Melena: cae desde la raya, rodea la cabeza y baja hasta `fin`. */
  const melena = (o: { desde: number; fin: number; ancho: number; onda: number; abre: number; n: number; raya: number; delante: number; dentro?: number }) => {
    for (let i = 0; i < o.n; i++) for (const s of [-1, 1]) {
      const t = i / (o.n - 1), ang = o.desde + (180 - o.desde) * t, caida = o.fin + Math.sin(i * 2.7 + s) * 0.014 + (1 - t) * 0.015, sep = (1.05 + 0.035 * Math.sin(i * 1.9) + (o.raya ? 0.05 : 0)) * v, onda = (y: number, q: number) => Math.sin(y * 32 + i * 0.9 + s) * o.onda * q;
      const eleva = ((45 + 89 * t) * Math.PI) / 180, [xs, , zs] = sobre(ang, 0, sep), alto = sobre(ang * 0.9, 0.62, sep * 1.03);
      const pts: P3[] = [[s * 0.004, Math.sin(eleva) * R * 1.09, Math.cos(eleva) * R * 1.07], [s * alto[0], alto[1], alto[2]], [s * xs * k.ancho * 1.06, 0, zs]];
      for (let j = 1; j <= 5; j++) { const q = j / 5, y = -0.02 + (caida + 0.02) * q, cierra = 1 - (o.dentro ?? 0) * q * q, zz = t < 0.2 && o.delante ? zs + (0.128 - zs) * Math.min(1, q * 1.4) : zs - (zs < 0 ? 0.004 : 0.03) * q; pts.push([s * (Math.abs(xs) * (k.ancho * 1.06 + o.abre * q) * cierra) + onda(y, q), y, zz * cierra + onda(y + 0.1, q) * 0.7]); }
      l.pon(mechon(pts, o.ancho * (1 - 0.25 * (1 - t)), o.ancho * 0.3, 0.45, 0.35), tono(i + (s > 0 ? 3 : 0)));
    }
  };
  /** Fondo liso detrás de los mechones, para que no se vean huecos. */
  const cortina = (desde: number, fin: number, abre: number, sale = 1.03) => l.pon(new THREE.CylinderGeometry(R * sale * v, R * sale * v + abre, 0.07 - fin, 30, 4, true, (desde * Math.PI) / 180, ((360 - desde * 2) * Math.PI) / 180).translate(0, (0.07 + fin) / 2, 0).scale(k.ancho * 1.05, 1, 1), mezcla(a.pelo, a.reflejo, 0.14));
  if (a.peinado === "ondas") cortina(80, -0.36, 0.045); if (a.peinado === "lisa") cortina(72, -0.45, 0.012, 1.05); if (a.peinado === "media") cortina(72, -0.2, 0.012, 1.03);
  if (a.peinado === "ondas") { l.pon(casquete(k, 1.075, nace(0.66, 0.1)), a.pelo); melena({ desde: 52, fin: -0.43, ancho: 0.046, onda: 0.02, abre: 0.24, n: 12, raya: 0, delante: 1 }); melena({ desde: 66, fin: -0.35, ancho: 0.044, onda: 0.024, abre: 0.4, n: 10, raya: 1, delante: 0 }); }
  if (a.peinado === "lisa") { l.pon(casquete(k, 1.06, nace(0.7, 0.12)), a.pelo); melena({ desde: 54, fin: -0.48, ancho: 0.058, onda: 0.003, abre: 0.06, n: 13, raya: 0, delante: 1 }); melena({ desde: 74, fin: -0.44, ancho: 0.058, onda: 0.004, abre: 0.1, n: 10, raya: 1, delante: 0 }); }
  if (a.peinado === "media") { l.pon(casquete(k, 1.07, nace(0.7, 0.12)), mezcla(a.pelo, a.reflejo, 0.2)); melena({ desde: 56, fin: -0.225, ancho: 0.05, onda: 0.002, abre: 0.16, n: 13, raya: 0, delante: 0, dentro: 0.08 }); melena({ desde: 70, fin: -0.21, ancho: 0.05, onda: 0.003, abre: 0.12, n: 11, raya: 1, delante: 0, dentro: 0.12 }); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const g = ((52 + i * 13) * Math.PI) / 180, y = Math.sin(g), z = Math.cos(g); l.pon(mechon([[0, y * R * 1.105, z * R * 1.08], [s * 0.035, y * R * 1.08, z * R * 1.09], [s * 0.075, y * R * 0.98, z * R * 1.07]], 0.02, 0.006, 0.9, 0.2), mezcla(a.pelo, "#5A4A38", 0.28)); } }
  if (a.peinado === "coleta" || a.peinado === "trenzas") {
    l.pon(casquete(k, 1.065, nace(a.peinado === "coleta" ? 0.42 : 0.62, 0.05)), a.pelo);
    for (let i = 0; i < 12; i++) for (const s of [-1, 1]) { const g = 62 + i * 9.5; l.pon(mechon([[s * 0.01, R * 1.08, R * (0.4 - i * 0.06)], [s * sobre(g, 0.55, 1.08)[0], R * 0.6, sobre(g, 0.55, 1.08)[2]], [s * sobre(g + 14, 0.1, 1.08)[0], R * 0.1, sobre(g + 14, 0.1, 1.08)[2]], a.peinado === "coleta" ? [s * 0.03, -0.01, -R * 1.12] : [s * R * 0.9, -R * 0.55, -R * 0.5]], 0.024, 0.009, 0.5, 0.5), tono(i)); }
    if (a.peinado === "coleta") {
      l.bola(0.032, "#1A1216", [0, 0.0, -R * 1.2], [1, 1, 0.8]);
      for (let i = 0; i < 9; i++) { const g = (i / 9) * Math.PI * 2; l.pon(mechon([[0, 0.0, -R * 1.18], [Math.cos(g) * 0.03, -0.05, -R * 1.42 + Math.sin(g) * 0.022], [Math.cos(g) * 0.045 + 0.02, -0.2, -R * 1.36 + Math.sin(g) * 0.034], [Math.cos(g) * 0.03 + 0.045, -0.36 - (i % 3) * 0.02, -R * 1.18 + Math.sin(g) * 0.022]], 0.026, 0.018, 0.7, 0.2), tono(i)); }
      // Flequillo abierto y dos mechones junto a las orejas
      for (let i = 0; i < 11; i++) { const x = (i - 5) / 5, y = 0.34 + Math.abs(x) ** 2 * -0.16 + (i % 2) * 0.04; l.pon(mechon([[x * 0.05, R * 1.09, R * 0.42], [x * 0.095, R * 0.92, R * 0.8], [x * 0.128, R * 0.62, R * (1.03 - x * x * 0.3)], [x * 0.14 + 0.006, R * y, R * (1.075 - x * x * 0.42)]], 0.0205, 0.007, 0.8, 0.35), tono(i)); }
      for (const s of [-1, 1]) for (let i = 0; i < 2; i++) l.pon(mechon([[s * 0.11, R * 0.75, R * 0.62], [s * 0.158, R * 0.25, R * 0.52], [s * 0.166, -R * 0.35, R * (0.42 - i * 0.12)], [s * 0.15, -R * (0.95 + i * 0.12), R * 0.4]], 0.014, 0.007, 0.6, 0.1), tono(i + 1));
    } else for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) l.bola(0.034 - i * 0.003, tono(i), [s * (R * 0.98 + i * 0.006), -0.08 - i * 0.042, -0.05 + i * 0.012], [1, 0.85, 1]); l.bola(0.02, "#97468F", [s * (R * 0.98 + 0.036), -0.335, 0.02]); }
  }
  if (a.peinado === "corto" || a.peinado === "canas") {
    l.pon(casquete(k, 1.07, (x, z) => (z > 0.05 ? 0.56 - 0.5 * Math.min(1, Math.abs(x) / 0.9) ** 4 : z > -0.2 ? 0.0 : -0.45)), a.pelo);
    for (let i = 0; i < 34; i++) { const g = i * 137.5, h = 0.55 + ((i * 37) % 45) / 100, p = sobre(g, Math.min(0.98, h), 1.06); l.pon(mechon([p, [p[0] * 1.05 + 0.01, p[1] + 0.022, p[2] * 1.05 + 0.018], [p[0] * 1.04 + 0.024, p[1] + 0.022, p[2] * 1.04 + 0.046]], 0.02, 0.013, 0.9, 0.15), tono(i)); }
    if (a.peinado === "canas") for (let i = 0; i < 26; i++) { const g = 80 + i * 8, p = sobre(g, -0.05 - (i % 3) * 0.2, 1.1); l.bola(0.038, tono(i), p); }
  }
  if (a.peinado === "rizos") { l.pon(casquete(k, 1.08, nace(0.6, 0.05)), a.pelo); for (let i = 0; i < 95; i++) { const g = i * 137.5, h = 0.98 - (i / 95) * 1.35, s = Math.cos((g * Math.PI) / 180); if (h < 0.5 && s > 0.45) continue; l.bola(0.032 + (i % 3) * 0.005, tono(i), sobre(g, h, 1.13), [1, 1, 1], 8); } }
  return l;
}
type Brazo = { hombro: THREE.Group; codo: THREE.Group; mano: THREE.Group };
type Pierna = { cadera: THREE.Group; rodilla: THREE.Group };
/** Hombro adelante, hombro afuera, giro y codo de cada brazo (derecho e izquierdo de quien mira). */
const GESTOS: Record<Gesto, [P3 | [number, number, number, number], P3 | [number, number, number, number]]> = {
  quieta: [[0.02, 0.1, 0, 0.16], [0.02, 0.1, 0, 0.16]], saludar: [[-0.35, 2.35, 0, 0.55], [0.02, 0.1, 0, 0.16]], tableta: [[-0.55, 0.06, -0.35, 1.35], [-0.6, 0.06, -0.35, 1.25]], senalar: [[-1.45, 0.12, 0, 0.12], [-0.4, 0.1, -0.3, 1.2]],
  sujetar: [[-1.2, 0.02, -0.12, 0.35], [-1.15, 0.02, -0.12, 0.4]], trabajar: [[-0.75, 0.08, -0.2, 0.85], [-0.75, 0.08, -0.2, 0.85]], equilibrio: [[0, 1.42, 0, 0.08], [0, 1.42, 0, 0.08]], celebrar: [[-0.3, 2.65, 0, 0.35], [-0.3, 2.65, 0, 0.35]], botar: [[-0.5, 0.75, 0, 0.7], [-0.5, 0.75, 0, 0.7]], sentada: [[-0.55, 0.06, -0.15, 0.7], [-0.55, 0.06, -0.15, 0.7]],
};
export class Persona {
  readonly raiz = new THREE.Group(); private cuerpo = new THREE.Group(); private cab = new THREE.Group(); private brazos: Brazo[] = []; private piernas: Pierna[] = [];
  private cara: THREE.MeshLambertMaterial; private abiertos: THREE.Texture; private cerrados: THREE.Texture;
  gesto: Gesto = "quieta"; velocidad = 0; mirada = 0; private t = Math.random() * 9; private paso = 0; private parpadeo = 2 + Math.random() * 3; readonly escala: number; altura = 0; inclina = 0;
  constructor(readonly aspecto: Aspecto, bordado?: CanvasImageSource) {
    const a = aspecto, u = !a.ropa, L = (o: ConstructorParameters<typeof THREE.MeshLambertMaterial>[0]) => new THREE.MeshLambertMaterial(o), pant = u ? "#93268A" : a.ropa!.abajo, manga = u ? UNIFORME : a.ropa!.arriba;
    this.escala = a.alto ?? 1; this.raiz.scale.setScalar(this.escala); this.raiz.add(this.cuerpo);
    // Tronco
    const perfil: [number, number][] = u ? [[0.198, 0.72], [0.197, 0.8], [0.186, 0.88], [0.172, 0.96], [0.164, 1.03], [0.17, 1.1], [0.182, 1.17], [0.189, 1.23], [0.184, 1.285], [0.152, 1.34], [0.062, 1.385]] : [[0.168, 0.76], [0.17, 0.83], [0.166, 0.9], [0.162, 0.97], [0.162, 1.04], [0.166, 1.11], [0.174, 1.18], [0.176, 1.24], [0.166, 1.3], [0.13, 1.35], [0.06, 1.385]];
    const torso = new THREE.LatheGeometry(perfil.map(([r, y]) => new THREE.Vector2(r, y)), 36, Math.PI).scale(1.05, 1, 0.72), tp = torso.attributes.position!;
    if (u) for (let i = 0; i < tp.count; i++) { const x = tp.getX(i), y = tp.getY(i), z = tp.getZ(i); if (z > 0) tp.setZ(i, z + 0.034 * Math.exp(-((Math.abs(x) - 0.075) ** 2) / 0.0042 - (y - 1.17) ** 2 / 0.0042)); }
    torso.computeVertexNormals();
    this.malla(torso, L({ map: u ? casaca(a, bordado) : camiseta(a) }), this.cuerpo);
    const cierre = new Lote(); cierre.pon(new THREE.CylinderGeometry(0.16, 0.13, 0.09, 24).scale(1.05, 1, 0.72), pant, [0, 0.775, 0]); this.cuerpo.add(cierre.malla());
    // Piernas
    for (const s of [-1, 1]) {
      const cadera = new THREE.Group(), rodilla = new THREE.Group(), m = new Lote(), b = new Lote(); cadera.position.set(0.082 * s, 0.79, 0); rodilla.position.y = -0.37;
      m.pon(new THREE.CapsuleGeometry(0.076, 0.3, 5, 14), pant, [0, -0.16, 0]);
      b.pon(new THREE.CylinderGeometry(0.066, 0.072, 0.34, 14), pant, [0, -0.17, 0]).bola(0.068, pant, [0, 0, 0]);
      const z = u ? "#FBFBFD" : a.ropa!.zapatos; b.suave(0.096, 0.075, 0.22, 0.035, z, [0, -0.375, 0.04]).caja(0.1, 0.02, 0.225, u ? "#E3E6EA" : "#F4F4F4", [0, -0.408, 0.04]);
      cadera.add(m.malla(), rodilla); rodilla.add(b.malla()); this.cuerpo.add(cadera); this.piernas.push({ cadera, rodilla });
    }
    // Brazos
    for (const s of [-1, 1]) {
      const hombro = new THREE.Group(), codo = new THREE.Group(), mano = new THREE.Group(), h = new Lote(), c = new Lote(); hombro.position.set(0.172 * s, 1.278, 0); codo.position.y = -0.235; mano.position.y = -0.235;
      h.pon(new THREE.CapsuleGeometry(0.054, 0.08, 6, 16), manga, [0, -0.043, 0]).pon(new THREE.CylinderGeometry(0.0545, 0.064, 0.12, 18), manga, [0, -0.1, 0]).pon(new THREE.CylinderGeometry(0.044, 0.039, 0.16, 12), a.piel, [0, -0.17, 0]);
      c.bola(0.039, a.piel, [0, 0, 0]).pon(new THREE.CylinderGeometry(0.038, 0.028, 0.2, 12), a.piel, [0, -0.1, 0]).bola(0.036, a.piel, [0, -0.235, 0], [0.72, 1.2, 1]).bola(0.013, a.piel, [0, -0.222, 0.036], [0.9, 2, 1]);
      if (a.pulsera && s < 0) for (let i = 0; i < 3; i++) c.pon(new THREE.TorusGeometry(0.031, 0.0045, 6, 16), a.pulsera, [0, -0.175 - i * 0.009, 0], [Math.PI / 2, 0, 0]);
      if (a.reloj && s > 0) c.pon(new THREE.CylinderGeometry(0.032, 0.032, 0.022, 14), "#17181B", [0, -0.178, 0]).suave(0.012, 0.036, 0.034, 0.005, "#0B0C0E", [0.032, -0.178, 0]);
      hombro.add(h.malla(), codo); codo.add(c.malla(), mano); this.cuerpo.add(hombro); this.brazos.push({ hombro, codo, mano });
    }
    // Cabeza
    const cuello = new Lote(); cuello.pon(new THREE.CylinderGeometry(0.045, 0.054, 0.12, 14), mezcla(a.piel, "#8A4A30", 0.14), [0, 1.4, 0.002]); this.cuerpo.add(cuello.malla());
    this.cab.position.set(0, 1.44, 0.008); this.cuerpo.add(this.cab); const craneo = new THREE.Group(); craneo.position.y = 0.155; if (a.nino) craneo.scale.setScalar(1.12); this.cab.add(craneo);
    this.abiertos = lienzo(512, 512, (c) => cara(c, a, false)); this.cerrados = lienzo(512, 512, (c) => cara(c, a, true)); this.cara = L({ map: this.abiertos }); this.malla(cabeza(a), this.cara, craneo);
    const extra = new Lote(); for (const s of [-1, 1]) { extra.bola(0.03, mezcla(a.piel, "#D8604A", 0.12), [s * R * a.cara.ancho * 0.99, -0.012, -0.008], [0.4, 1.15, 0.75]); if (a.pendientes) extra.bola(0.0085, a.pendientes, [s * R * a.cara.ancho * 1.02, -0.045, 0.012], [1, 1, 1], 8); }
    if (a.gafas) { const x = 0.0565, z = R * 1.02; for (const s of [-1, 1]) extra.pon(new THREE.TorusGeometry(0.0455, 0.0034, 8, 32), a.gafas, [s * x, 0.004, z], [0, s * 0.16, 0]).barra([s * (x + 0.044), 0.012, z - 0.006], [s * R * 1.0, 0.012, -0.01], 0.003, a.gafas); extra.barra([-0.013, 0.012, z + 0.006], [0.013, 0.012, z + 0.006], 0.003, a.gafas); }
    craneo.add(extra.malla(false), pelo(a).malla());
    if (a.gafas) for (const s of [-1, 1]) { const v = new THREE.Mesh(new THREE.CircleGeometry(0.044, 24), new THREE.MeshLambertMaterial({ color: "#EAF6FF", transparent: true, opacity: 0.14, depthWrite: false })); v.position.set(s * 0.0565, 0.004, R * 1.02); v.rotation.y = s * 0.16; craneo.add(v); }
  }
  private malla(g: THREE.BufferGeometry, m: THREE.Material, en: THREE.Object3D) { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = false; en.add(o); return o; }
  /** Pone algo en la mano (0 = la que queda a la izquierda al mirarla de frente). */
  coger(o: THREE.Object3D, cual = 0) { this.brazos[cual]!.mano.add(o); return o; }
  soltar() { for (const b of this.brazos) b.mano.clear(); }
  mano(cual = 0, v = new THREE.Vector3()) { return this.brazos[cual]!.mano.getWorldPosition(v); }
  get x() { return this.raiz.position.x; } get z() { return this.raiz.position.z; }
  poner(x: number, z: number, giro = this.raiz.rotation.y) { this.raiz.position.set(x, this.raiz.position.y, z); this.raiz.rotation.y = giro; return this; }
  mirarA(x: number, z: number) { this.raiz.rotation.y = Math.atan2(x - this.x, z - this.z); return this; }
  girarHacia(ang: number, dt: number) { let d = ang - this.raiz.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); this.raiz.rotation.y += d * Math.min(1, dt * 11); }
  mover(dt: number) {
    this.t += dt; const anda = Math.min(1, this.velocidad / 1.2), k = Math.min(1, dt * 9), t = this.t; this.paso += dt * this.velocidad * 5.1 / this.escala;
    const s = Math.sin(this.paso), sentada = this.gesto === "sentada" ? 1 : 0, g = anda > 0.1 && this.gesto !== "tableta" ? GESTOS.quieta : GESTOS[this.gesto];
    this.piernas.forEach((p, i) => { const f = i ? -s : s, sube = Math.max(0, Math.cos(this.paso + (i ? Math.PI : 0))); p.cadera.rotation.x += (f * 0.55 * anda - sentada * 1.5 - p.cadera.rotation.x) * k * 1.6; p.rodilla.rotation.x += (sube * 0.85 * anda + sentada * 1.5 - p.rodilla.rotation.x) * k * 1.6; });
    this.brazos.forEach((b, i) => {
      const [ade, fue, gir, cod] = g[i] as [number, number, number, number], lado = i ? 1 : -1, f = i ? s : -s;
      let x = ade + f * 0.5 * anda, z = fue * lado, c = -(cod + anda * 0.25);
      if (this.gesto === "saludar" && !i && anda < 0.1) z += Math.sin(t * 8) * 0.22; if (this.gesto === "celebrar" && anda < 0.1) z += Math.sin(t * 9 + i) * 0.2 * lado; if (this.gesto === "trabajar" && anda < 0.1) { x += Math.sin(t * 5 + i * 2) * 0.09; c += Math.sin(t * 6 + i) * 0.1; } if (this.gesto === "equilibrio") z += (this.inclina * 0.8 + Math.sin(t * 3) * 0.05) ;
      b.hombro.rotation.x += (x - b.hombro.rotation.x) * k; b.hombro.rotation.z += (z - b.hombro.rotation.z) * k; b.hombro.rotation.y += (-gir * lado - b.hombro.rotation.y) * k; b.codo.rotation.x += (c - b.codo.rotation.x) * k;
    });
    const salto = this.gesto === "celebrar" ? Math.abs(Math.sin(t * 5)) * 0.07 : 0;
    this.cuerpo.position.y = Math.abs(Math.cos(this.paso)) * 0.018 * anda + Math.sin(t * 1.9) * 0.0025 + this.altura + salto - sentada * 0.31; this.cuerpo.rotation.z += (this.inclina - this.cuerpo.rotation.z) * k; this.cuerpo.rotation.x += (anda * 0.05 - this.cuerpo.rotation.x) * k;
    this.cab.rotation.y += (this.mirada + Math.sin(t * 0.6) * 0.07 - this.cab.rotation.y) * k * 0.6; this.cab.rotation.z = Math.sin(t * 0.8) * 0.022; this.cab.rotation.x += ((this.gesto === "trabajar" || this.gesto === "tableta" ? 0.24 : 0) - this.cab.rotation.x) * k;
    this.parpadeo -= dt; if (this.parpadeo < 0) { const cerrar = this.cara.map === this.abiertos; this.cara.map = cerrar ? this.cerrados : this.abiertos; this.parpadeo = cerrar ? 0.12 : 2 + Math.random() * 3.5; }
  }
  liberar() { this.abiertos.dispose(); this.cerrados.dispose(); }
}
const MUJER = { cejaGrueso: 7, cejaArco: 11, pestañas: 1.3 };
export const EQUIPO = {
  sagrario: { ...MUJER, piel: "#EBC3A6", pelo: "#2A1A17", reflejo: "#5A3529", peinado: "ondas", ojos: "#4A2A18", ceja: "#33201B", labios: "#C93A4C", sonrisa: 0.85, cara: { ancho: 0.88, barbilla: 0.4, largo: 1.14 }, gafas: "#C9CDD2", pendientes: "#E8E4DC", insignias: 3, volumen: 1.05, cejaGrueso: 6, cejaArco: 9 },
  trinidad: { ...MUJER, piel: "#EBC1A2", pelo: "#17120F", reflejo: "#3A2A25", peinado: "coleta", ojos: "#4C2C17", ceja: "#1F1613", labios: "#C4566A", sonrisa: 1, cara: { ancho: 0.86, barbilla: 0.4, largo: 1.17 }, pendientes: "#F6F2EA", insignias: 3, cejaArco: 10 },
  esther: { ...MUJER, piel: "#F0CDB8", pelo: "#A08D6E", reflejo: "#DCCBA6", peinado: "media", ojos: "#5F6F62", ceja: "#7B6248", labios: "#CB6A70", sonrisa: 0.42, cara: { ancho: 0.95, barbilla: 0.35, largo: 1.08 }, nariz: true, reloj: true, insignias: 2, cejaGrueso: 5, cejaArco: 9, alto: 0.985 },
  sonia: { ...MUJER, piel: "#DDA884", pelo: "#1E1412", reflejo: "#4A2D22", peinado: "lisa", ojos: "#3D2415", ceja: "#170F0D", labios: "#B65A5C", sonrisa: 0.75, cara: { ancho: 0.92, barbilla: 0.34, largo: 1.1 }, pulsera: "#17120F", insignias: 1, cejaGrueso: 10, cejaArco: 12, alto: 1.015, pestañas: 1.8 },
} satisfies Record<string, Aspecto>;
export type Quien = keyof typeof EQUIPO;
