// Genera vídeos de ejercicio de EJEMPLO, dibujados por ordenador, para probar la app sin grabaciones reales.
// Son explicativos: enseñan el movimiento; el paciente lo hace después, con el contador o el cronómetro de la app.
// Uso: node scripts/videos-ejemplo.mjs [carpeta]. Necesita ffmpeg y Playwright. No sustituyen a los de la clínica.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const SALIDA = process.argv[2] ?? ".salida/videos", FPS = 25, INTRO = 5, PASO = 3.6, FIN = 6;
const b64 = (f) => readFileSync(f).toString("base64"), letra = (p) => b64(`node_modules/@expo-google-fonts/${p}.ttf`);

export const VIDEOS = [
  { id: "cordon-de-brock", titulo: "Cordón de Brock", foto: "cordon-de-brock", categoria: "Vergencias", trabajo: 28, necesitas: "Un cordón con tres bolas de colores",
    pasos: ["Sujeta un extremo del cordón en la punta de la nariz", "Ata el otro extremo a la altura de tus ojos", "Mira una bola cada vez, sin mover la cabeza"],
    avisos: [[0, "Mira la bola más cercana"], [6, "Verás dos cuerdas que se cruzan en ella"], [12, "Ahora, la del medio"], [20, "Y la más lejana"], [28, "Vuelve a la del medio"], [36, "Y otra vez a la más cercana"]] },
  { id: "seguimiento-en-ocho", titulo: "Seguimiento en ocho", foto: "sala-de-terapia", categoria: "Motricidad ocular", trabajo: 24, necesitas: "Tu dedo pulgar",
    pasos: ["Siéntate con la espalda recta", "Estira el brazo y dibuja un ocho tumbado con el pulgar", "Sigue el pulgar solo con los ojos"],
    avisos: [[0, "Dibuja el ocho despacio"], [7, "Sigue el pulgar con los ojos"], [14, "La cabeza no se mueve"], [19, "Parpadea con normalidad"]] },
  { id: "saltos-entre-letras", titulo: "Saltos entre letras", foto: "letras", categoria: "Motricidad ocular", trabajo: 24, necesitas: "Una hoja con seis letras grandes",
    pasos: ["Pega la hoja en la pared, a la altura de tus ojos", "Salta con la mirada de una letra a otra", "Di cada letra en voz alta"],
    avisos: [[0, "Salta de una letra a otra"], [8, "Di la letra en voz alta"], [16, "Mueve solo los ojos"]] },
  { id: "acercamiento-del-lapiz", titulo: "Acercamiento del lápiz", foto: "cuaderno", categoria: "Vergencias", trabajo: 25, necesitas: "Un lápiz",
    pasos: ["Estira el brazo con el lápiz delante de ti", "Acércalo despacio hacia la nariz", "Si ves dos lápices, para y vuelve a empezar"],
    avisos: [[0, "Acerca el lápiz despacio"], [6, "Mantén una sola imagen"], [10, "Aléjalo otra vez"], [15, "De nuevo, hacia la nariz"], [25, "Aleja y descansa"], [30, "Otra vez"], [40, "La última"]] },
  { id: "cerca-y-lejos", titulo: "Cerca y lejos", foto: "gafas", categoria: "Acomodación", trabajo: 24, necesitas: "Una tarjeta con letras y una ventana",
    pasos: ["Sujeta la tarjeta a unos 30 cm", "Elige algo lejano, a más de tres metros", "Cambia la mirada de cerca a lejos, sin prisa"],
    avisos: [[0, "Mira la tarjeta"], [6, "Mira a lo lejos"], [12, "Cerca"], [18, "Lejos"], [24, "Cerca"], [30, "Lejos"], [36, "Cerca"], [42, "Lejos"]] },
  { id: "parpadeo-y-descanso", titulo: "Parpadeo y descanso", foto: "ojo", categoria: "Otros", trabajo: 24, necesitas: "Nada, solo un sitio tranquilo",
    pasos: ["Siéntate y relaja los hombros", "Cierra los ojos con suavidad, sin apretar", "Ábrelos despacio y respira"],
    avisos: [[0, "Abre los ojos y coge aire"], [4, "Cierra y suelta el aire"], [8, "Abre"], [12, "Cierra"], [16, "Abre"], [20, "Cierra"], [24, "Abre"], [28, "Cierra"], [32, "Abre"], [36, "Cierra"], [40, "Abre"], [44, "Y descansa"]] },
];

/** Se ejecuta dentro del navegador: dibuja el instante `t` del vídeo. */
function pintor({ v, FPS, INTRO, PASO, FIN, logo, foto }) {
  const W = 1280, H = 720, c = document.querySelector("canvas"), x = c.getContext("2d");
  const C = { noche: "#0F2733", azul: "#34657F", claro: "#A9D0E3", morado: "#72246C", rosa: "#D69BD0", cerca: "#C86FBE", cielo: "#8FD0EA", lejos: "#5B8FC9", blanco: "#fff", suave: "#C9DCE6" };
  const lim = (a, l = 0, h = 1) => Math.min(h, Math.max(l, a)), ease = (a) => { a = lim(a); return a * a * (3 - 2 * a); }, mix = (a, b, t) => a + (b - a) * t;
  const cargar = (s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = s; });
  const letra = (px, f = "Titulo") => { x.font = `${px}px ${f}`; };
  const texto = (s, px, py, tam, { f = "Titulo", col = C.blanco, al = "left", a = 1, max = 0, alto = 1.16 } = {}) => {
    letra(tam, f); x.textAlign = al; x.textBaseline = "alphabetic"; x.fillStyle = col; const g = x.globalAlpha; x.globalAlpha = g * a; let l = "", n = 0;
    for (const p of s.split(" ")) { const q = l ? `${l} ${p}` : p; if (max && l && x.measureText(q).width > max) { x.fillText(l, px, py + n++ * tam * alto); l = p; } else l = q; }
    x.fillText(l, px, py + n * tam * alto); x.globalAlpha = g; return n + 1;
  };
  const caja = (px, py, w, h, r, col) => { x.beginPath(); x.roundRect(px, py, w, h, r); x.fillStyle = col; x.fill(); };
  const circ = (px, py, r, col) => { x.beginPath(); x.arc(px, py, r, 0, 7); x.fillStyle = col; x.fill(); };
  const fondo = () => { const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, C.noche); g.addColorStop(0.55, "#17394A"); g.addColorStop(1, "#5A1D55"); x.fillStyle = g; x.fillRect(0, 0, W, H); };
  let semilla = 7; const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647), FIB = Array.from({ length: 190 }, () => [azar(), azar(), azar()]);
  const iris = (px, py, R, pupila, parte = 1, giro = 0, fase = 0) => FIB.forEach(([a, b, d], i) => {
    const t = (i + a * 0.6) / FIB.length, an = t * Math.PI * 2 - Math.PI / 2 + giro, r0 = R * (pupila + 0.02 + b * 0.1), r1 = R * (0.92 + d * 0.08), k = (1 - Math.cos(t * Math.PI * 2 - fase)) / 2;
    x.strokeStyle = t <= parte ? `rgb(${mix(169, 214, k)},${mix(208, 155, k)},${mix(227, 208, k)})` : "#456A7E"; x.lineWidth = Math.max(1.2, R / 90); x.lineCap = "round";
    x.beginPath(); x.moveTo(px + Math.cos(an) * r0, py + Math.sin(an) * r0); x.quadraticCurveTo(px + Math.cos(an + (a - 0.5) * 0.12) * ((r0 + r1) / 2), py + Math.sin(an + (a - 0.5) * 0.12) * ((r0 + r1) / 2), px + Math.cos(an) * r1, py + Math.sin(an) * r1); x.stroke();
  });
  // Ondas azules y moradas al pie, y un degradado que recorre las letras: la firma de la clínica en movimiento.
  const ondas = (t, a = 1) => [["52,101,127", 0.9, 640, 26, 0.0062], ["114,36,108", 0.85, 662, 22, 0.0078], ["151,70,143", 0.55, 684, 16, 0.0101]].forEach(([c, o, y, h, f], i) => { x.fillStyle = `rgba(${c},${o * a})`; x.beginPath(); x.moveTo(0, H); for (let q = 0; q <= W; q += 16) x.lineTo(q, y + Math.sin(q * f + t * (1.1 + i * 0.35) * (i % 2 ? -1 : 1)) * h); x.lineTo(W, H); x.fill(); });
  const tinta = (t, a, b) => { const g = x.createLinearGradient(a, 0, b, 0); for (let i = 0; i <= 6; i++) { const k = (1 - Math.cos((i / 6) * Math.PI * 2 - t * 1.6)) / 2; g.addColorStop(i / 6, `rgb(${mix(160, 236, k)},${mix(214, 168, k)},${mix(238, 226, k)})`); } return g; };
  const enCirculo = (im, px, py, R) => { x.save(); x.beginPath(); x.arc(px, py, R, 0, 7); x.clip(); const e = Math.max((2 * R) / im.width, (2 * R) / im.height); x.drawImage(im, px - (im.width * e) / 2, py - (im.height * e) / 2, im.width * e, im.height * e); x.restore(); };
  // Dos ojos que miran a (gx, gy), en -1…1. `conv` los junta y `cierre` baja los párpados.
  const ojos = (px, py, s, gx, gy, conv = 0, cierre = 0) => [-1, 1].forEach((l) => {
    const ox = px + l * 92 * s, w = 66 * s, h = 36 * s * (1 - cierre), p = new Path2D(); p.moveTo(ox - w, py); p.quadraticCurveTo(ox, py - h * 1.9, ox + w, py); p.quadraticCurveTo(ox, py + h * 1.9, ox - w, py);
    if (cierre < 0.96) { x.save(); x.fillStyle = "#F7FBFD"; x.fill(p); x.clip(p); const ix = ox + (gx * 24 - l * conv * 25) * s, iy = py + gy * 13 * s; circ(ix, iy, 27 * s, C.azul); x.strokeStyle = C.claro; x.lineWidth = 1.6 * s; for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283; x.beginPath(); x.moveTo(ix + Math.cos(a) * 13 * s, iy + Math.sin(a) * 13 * s); x.lineTo(ix + Math.cos(a) * 24 * s, iy + Math.sin(a) * 24 * s); x.stroke(); } circ(ix, iy, 12 * s, C.noche); circ(ix + 7 * s, iy - 8 * s, 5 * s, "#fff"); x.restore(); }
    x.strokeStyle = C.suave; x.lineWidth = 5 * s; x.lineCap = "round"; x.stroke(p);
    if (cierre > 0.6) for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(ox + i * 22 * s, py + 3 * s); x.lineTo(ox + i * 26 * s, py + (18 - Math.abs(i) * 3) * s * lim((cierre - 0.6) / 0.4)); x.stroke(); }
    x.beginPath(); x.moveTo(ox - 58 * s, py - 62 * s); x.quadraticCurveTo(ox, py - 88 * s, ox + 58 * s, py - 62 * s); x.lineWidth = 7 * s; x.stroke();
  });
  const bola = (px, py, r, col, a = 1) => { const g = x.globalAlpha; x.globalAlpha = g * a; const d = x.createRadialGradient(px - r * 0.35, py - r * 0.4, r * 0.1, px, py, r); d.addColorStop(0, "#fff"); d.addColorStop(0.25, col); d.addColorStop(1, col); circ(px, py, r, d); x.globalAlpha = g; };
  const tramo = (ts, t) => { let i = 0; while (i + 1 < ts.length && ts[i + 1][0] <= t) i++; return i; };

  const E = {
    "cordon-de-brock": (t) => {
      const B = [[540, 40, C.cerca], [380, 26, C.cielo], [262, 17, C.lejos]], Y = [[0, 0], [12, 1], [20, 2], [28, 1], [36, 0]], i = tramo(Y, t), yf = mix(B[Y[Math.max(0, i - 1)][1]][0], B[Y[i][1]][0], ease((t - Y[i][0]) / 1.4)), off = (y) => (y - yf) * 0.42, a = 210, z = 600;
      for (const l of [-1, 1]) { x.strokeStyle = "rgba(255,255,255,.85)"; x.lineWidth = 5; x.beginPath(); x.moveTo(640 + l * off(z), z); x.lineTo(640 + l * off(a), a); x.stroke(); }
      for (const [y, r, col] of [...B].reverse()) { const o = off(y); if (Math.abs(o) < 5) { x.strokeStyle = "rgba(255,255,255,.55)"; x.lineWidth = 3; x.beginPath(); x.arc(640, y, r + 13 + Math.sin(t * 4) * 3, 0, 7); x.stroke(); bola(640, y, r, col); } else for (const l of [-1, 1]) bola(640 + l * o, y, r, col, 0.55); }
      ojos(200, 380, 0.95, 0, mix(0.45, -0.25, (540 - yf) / 280), mix(0.75, 0.1, (540 - yf) / 280));
      [["Cerca", 540], ["Medio", 380], ["Lejos", 262]].forEach(([s, y]) => texto(s, 1010, y + 9, 27, { f: "Texto", col: Math.abs(yf - y) < 30 ? C.blanco : "#7E9FB0" }));
    },
    "seguimiento-en-ocho": (t) => {
      const fase = (q) => (q < 28 ? q * 0.62 : 28 * 0.62 + (q - 28) * 0.95), P = (q) => { const a = fase(q); return [640 + Math.sin(a) * 400, 285 + Math.sin(a * 2) * 135]; };
      x.strokeStyle = "rgba(169,208,227,.2)"; x.lineWidth = 3; x.beginPath(); for (let a = 0; a <= 6.3; a += 0.05) x.lineTo(640 + Math.sin(a) * 400, 285 + Math.sin(a * 2) * 135); x.stroke();
      for (let k = 22; k > 0; k--) { const [a, b] = P(Math.max(0, t - k * 0.035)); circ(a, b, 17 * (1 - k / 24), `rgba(143,208,234,${0.35 * (1 - k / 23)})`); }
      const [a, b] = P(t); bola(a, b, 22, C.cielo); ojos(640, 545, 0.72, (a - 640) / 400, (b - 285) / 135);
    },
    "saltos-entre-letras": (t) => {
      const L = [["A", 190, 190], ["R", 1090, 190], ["M", 640, 150], ["S", 190, 430], ["O", 1090, 430], ["E", 640, 420]], O = [0, 1, 3, 4, 2, 5, 1, 0, 4, 3, 5, 2], r = t < 24 ? 1.6 : 1.1, k = t < 24 ? Math.floor(t / 1.6) : 15 + Math.floor((t - 24) / 1.1), f = (t < 24 ? t : t - 24) % r, on = O[k % 12];
      L.forEach(([s, a, b], i) => { const si = i === on; if (si) { x.strokeStyle = `rgba(143,208,234,${1 - lim(f / 0.7)})`; x.lineWidth = 5; x.beginPath(); x.arc(a, b, 64 + f * 50, 0, 7); x.stroke(); } circ(a, b, 62, si ? C.cielo : "rgba(255,255,255,.1)"); texto(s, a, b + 25, 72, { al: "center", col: si ? C.noche : "#8FB0C0" }); });
      const [, a, b] = L[on], [, pa, pb] = L[O[(k + 11) % 12]], e = ease(f / 0.12); ojos(640, 570, 0.62, (mix(pa, a, e) - 640) / 450, (mix(pb, b, e) - 300) / 140);
    },
    "acercamiento-del-lapiz": (t) => {
      const K = [[0, 0], [9, 1], [10, 1], [15, 0], [24, 1], [25, 1], [30, 0], [39, 1], [40, 0.95], [41, 0], [49, 1], [50, 1]], i = Math.min(tramo(K, t), K.length - 2), z = mix(K[i][1], K[i + 1][1], ease((t - K[i][0]) / (K[i + 1][0] - K[i][0]))), s = mix(0.45, 1.25, z), py = mix(330, 400, z);
      ojos(640, 210, 1.45, 0, mix(0.1, 0.7, z), z * 0.95);
      x.save(); x.translate(640, py); x.scale(s, s); caja(-17, 48, 34, 170, 0, C.cielo); x.fillStyle = "#5FA9C9"; x.fillRect(6, 48, 11, 170); x.fillStyle = "#EBDDF0"; x.beginPath(); x.moveTo(-17, 48); x.lineTo(0, 0); x.lineTo(17, 48); x.fill(); x.fillStyle = C.noche; x.beginPath(); x.moveTo(-6, 17); x.lineTo(0, 0); x.lineTo(6, 17); x.fill(); x.restore();
      caja(960, 330, 210, 96, 26, "rgba(255,255,255,.1)"); texto(`${Math.round(mix(40, 8, z))} cm`, 1065, 394, 46, { al: "center" });
    },
    "cerca-y-lejos": (t) => {
      const i = Math.floor(t / 6), cerca = i % 2 === 0, e = ease((t % 6) / 0.8), k = i === 0 ? 1 : cerca ? e : 1 - e;
      x.save(); x.filter = `blur(${k * 9}px)`; x.save(); x.beginPath(); x.roundRect(560, 90, 560, 390, 26); x.clip(); const g = x.createLinearGradient(0, 90, 0, 480); g.addColorStop(0, "#8CC4E0"); g.addColorStop(1, "#E3CBE8"); x.fillStyle = g; x.fillRect(540, 70, 600, 430); circ(960, 215, 44, "#F6EEFB"); x.fillStyle = "#5E8CA3"; x.beginPath(); x.moveTo(540, 400); x.lineTo(720, 230); x.lineTo(850, 360); x.lineTo(960, 270); x.lineTo(1140, 420); x.lineTo(1140, 500); x.lineTo(540, 500); x.fill(); x.fillStyle = "#6D5BB5"; x.beginPath(); x.ellipse(840, 510, 380, 100, 0, 0, 7); x.fill(); x.fillStyle = "#4B2F63"; x.fillRect(764, 345, 13, 72); circ(770, 325, 40, "#97468F"); x.restore(); x.strokeStyle = "#fff"; x.lineWidth = 13; x.beginPath(); x.roundRect(560, 90, 560, 390, 26); x.stroke(); x.beginPath(); x.moveTo(840, 90); x.lineTo(840, 480); x.stroke(); x.restore();
      x.save(); x.filter = `blur(${(1 - k) * 9}px)`; x.translate(360, 330); x.rotate(-0.07); caja(-165, -205, 330, 410, 24, "#fff"); texto("A E O", 0, -92, 74, { al: "center", col: C.noche }); texto("T V H L", 0, 12, 56, { al: "center", col: C.noche }); texto("M R S D N", 0, 92, 40, { al: "center", col: C.noche }); texto("P C U A E L", 0, 156, 28, { al: "center", col: C.noche }); x.restore();
    },
    "parpadeo-y-descanso": (t) => {
      const i = Math.floor(t / 4), f = ease((t % 4) / 1.5), cierre = t < 1 ? 0 : i % 2 ? f : 1 - f, k = i === 0 ? 0 : cierre; const R = mix(215, 165, k);
      x.globalAlpha = 0.5; iris(640, 310, R * 1.25, 0.8, 1, t * 0.03); x.globalAlpha = 1; circ(640, 310, R, "rgba(255,255,255,.07)"); ojos(640, 325, 1.25, 0, 0, 0, k);
    },
  };
  const total = INTRO + v.pasos.length * PASO + v.trabajo + FIN; let L, F;
  window.preparar = async () => { [L, F] = await Promise.all([cargar(logo), cargar(foto)]); await Promise.all(["Titulo", "Texto", "Saludo"].map((f) => document.fonts.load(`40px ${f}`))); return total; };
  const barra = (t) => { x.fillStyle = "rgba(255,255,255,.14)"; x.fillRect(0, H - 9, W, 9); x.fillStyle = C.cielo; x.fillRect(0, H - 9, (W * t) / total, 9); };
  const etiqueta = () => { caja(W - 236, 30, 204, 42, 21, "rgba(255,255,255,.14)"); texto("Vídeo de ejemplo", W - 134, 58, 22, { f: "Texto", al: "center", col: C.suave }); };
  const pintar = (t) => {
    fondo(); const p0 = INTRO, p1 = p0 + v.pasos.length * PASO, p2 = p1 + v.trabajo;
    if (t < p0) {
      const e = ease(t / 1.1); ondas(t, e); x.save(); x.globalAlpha = e; iris(925, 325, 290, 0.72, e, (1 - e) * -0.5 + t * 0.05, t * 1.8); enCirculo(F, 925, 325, 199); x.restore();
      caja(70, 62, 232, 122, 20, "#fff"); x.drawImage(L, 88, 76, 196, (196 * L.height) / L.width);
      texto("Así se hace", 72, 292, 50, { f: "Saludo", col: C.cielo, a: e }); const n = texto(v.titulo, 70, 372, 71, { max: 510, a: e, alto: 1.02, col: tinta(t, 70, 580) }); texto(`Necesitas: ${v.necesitas.toLowerCase()}`, 72, 372 + n * 78, 30, { f: "Texto", col: C.suave, max: 470, a: ease((t - 0.8) / 0.8), alto: 1.3 });
    } else if (t < p1) {
      texto("Antes de empezar", 90, 140, 54, { f: "Saludo", col: C.cielo }); const k = Math.floor((t - p0) / PASO);
      v.pasos.forEach((s, i) => { const e = ease((t - p0 - i * PASO) / 0.6); if (e <= 0) return; x.save(); x.globalAlpha = e * (i === k ? 1 : 0.5); x.translate((1 - e) * 50, 0); const y = 250 + i * 135; circ(130, y - 12, 40, i === k ? C.cielo : "rgba(255,255,255,.16)"); texto(String(i + 1), 130, y + 5, 46, { al: "center", col: i === k ? C.noche : C.blanco }); texto(s, 205, y, 40, { f: "Texto", max: 960, alto: 1.2 }); x.restore(); });
    } else if (t < p2) {
      const q = t - p1; x.save(); x.globalAlpha = ease(q / 0.7); E[v.id](q); const av = v.avisos.filter(([a]) => a < v.trabajo - 2), i = tramo(av, q), e = ease((q - av[i][0]) / 0.4); letra(42); const w = x.measureText(av[i][1]).width + 76; caja(640 - w / 2, 622 + (1 - e) * 12, w, 68, 34, "rgba(255,255,255,.95)"); texto(av[i][1], 640, 670 + (1 - e) * 12, 42, { al: "center", col: C.noche, a: e }); x.restore();
      texto("Mira cómo se hace", 44, 72, 42, { f: "Saludo", col: C.cielo });
    } else {
      const e = ease((t - p2) / 2.4); ondas(t, ease((t - p2) / 1)); iris(640, 250, 195, 0.46, e, t * 0.05, t * 1.8); const h = ease((t - p2 - 1) / 0.6); if (h > 0) { x.fillStyle = C.blanco; x.strokeStyle = C.blanco; x.lineWidth = 12; x.lineJoin = "round"; x.beginPath(); x.moveTo(640 - 24 * h, 250 - 36 * h); x.lineTo(640 + 38 * h, 250); x.lineTo(640 - 24 * h, 250 + 36 * h); x.closePath(); x.fill(); x.stroke(); }
      texto("Ahora te toca a ti", 640, 534, 78, { al: "center", a: e, col: tinta(t, 300, 980) }); texto("Pulsa «Hacer el ejercicio» y la app lleva la cuenta", 640, 588, 32, { f: "Texto", al: "center", col: C.suave, a: e });
    }
    if (t >= p0) etiqueta(); barra(t);
  };
  window.lote = async (desde, cuantos) => { const r = []; for (let i = desde; i < desde + cuantos; i++) { pintar(i / FPS); const u = c.toDataURL("image/jpeg", 0.9); r.push(u.slice(23)); } return r; };
}

/** Campanas suaves en cada indicación y un fondo muy bajo, en WAV mono. */
function sonido(v, total) {
  const R = 44100, n = Math.ceil(total * R), s = new Float32Array(n), p1 = INTRO + v.pasos.length * PASO;
  const nota = (t, f, vol, dura) => { const a = Math.floor(t * R); for (let i = 0; i < dura * R && a + i < n; i++) { const q = i / R; s[a + i] += vol * Math.min(1, q * 200) * Math.exp(-q * 3.2) * (Math.sin(6.2832 * f * q) + 0.35 * Math.sin(6.2832 * f * 2.01 * q) * Math.exp(-q * 4)); } };
  const ACORDES = [[130.8, 196, 329.6], [110, 164.8, 261.6], [87.3, 174.6, 261.6], [98, 196, 293.7]];
  for (let i = 0; i < n; i++) { const t = i / R, k = Math.floor(t / 6), f = (t % 6) / 6, env = Math.sin(Math.PI * f) ** 0.6; let y = 0; for (const h of ACORDES[k % 4]) y += Math.sin(6.2832 * h * t); s[i] += y * 0.016 * env * Math.min(1, t, total - t); }
  nota(0.3, 523.3, 0.13, 2); nota(0.55, 784, 0.1, 2); v.pasos.forEach((_, i) => nota(INTRO + i * PASO, 659.3, 0.1, 1.6)); v.avisos.filter(([t]) => t < v.trabajo - 2).forEach(([t]) => { nota(p1 + t, 587.3, 0.13, 1.8); nota(p1 + t + 0.14, 880, 0.08, 1.8); });
  [523.3, 659.3, 784, 1046.5].forEach((f, i) => nota(p1 + v.trabajo + 0.3 + i * 0.17, f, 0.12, 2.4));
  const b = Buffer.alloc(44 + n * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(R, 24); b.writeUInt32LE(R * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-1, Math.min(1, s[i])) * 32000, 44 + i * 2); return b;
}

async function hacer(nav, v, muestra) {
  const p = await nav.newPage({ viewport: { width: 1280, height: 720 } });
  await p.setContent(`<style>@font-face{font-family:Titulo;src:url(data:font/ttf;base64,${letra("bricolage-grotesque/700Bold/BricolageGrotesque_700Bold")})}@font-face{font-family:Texto;src:url(data:font/ttf;base64,${letra("atkinson-hyperlegible-next/600SemiBold/AtkinsonHyperlegibleNext_600SemiBold")})}@font-face{font-family:Saludo;src:url(data:font/ttf;base64,${letra("dosis/700Bold/Dosis_700Bold")})}body{margin:0}</style><canvas width=1280 height=720></canvas>`);
  await p.evaluate(pintor, { v, FPS, INTRO, PASO, FIN, logo: `data:image/png;base64,${b64("packages/core/marca/logo.png")}`, foto: `data:image/webp;base64,${b64(`packages/core/fotos/${v.foto}.webp`)}` });
  const total = await p.evaluate(() => window.preparar()), cuadros = Math.round(total * FPS);
  if (muestra) { for (const [i, t] of [3, 12, INTRO + v.pasos.length * PASO + 9.5, total - 2].entries()) writeFileSync(`${SALIDA}/${v.id}-${i}.jpg`, Buffer.from((await p.evaluate((n) => window.lote(n, 1), Math.round(t * FPS)))[0], "base64")); await p.close(); return; }
  const wav = `${SALIDA}/${v.id}.wav`; writeFileSync(wav, sonido(v, total));
  const f = spawn("ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-r", String(FPS), "-i", "-", "-i", wav, "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-g", "50", "-c:a", "aac", "-b:a", "96k", "-shortest", "-movflags", "+faststart", `${SALIDA}/${v.id}.mp4`], { stdio: ["pipe", "inherit", "inherit"] });
  const fin = new Promise((ok, mal) => f.on("close", (k) => (k ? mal(new Error(`ffmpeg ${k}`)) : ok())));
  for (let i = 0; i < cuadros; i += 20) for (const j of await p.evaluate(([a, n]) => window.lote(a, n), [i, Math.min(20, cuadros - i)])) if (!f.stdin.write(Buffer.from(j, "base64"))) await new Promise((r) => f.stdin.once("drain", r));
  f.stdin.end(); await fin; rmSync(wav); await p.close(); console.log(`✓ ${v.titulo}, ${total.toFixed(0)} s`);
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  mkdirSync(SALIDA, { recursive: true }); const nav = await chromium.launch(), solo = process.argv.find((a) => a.startsWith("--solo="))?.slice(7), cola = VIDEOS.filter((v) => !solo || v.id === solo), muestra = process.argv.includes("--muestra");
  await Promise.all([0, 1, 2].map(async () => { for (let v; (v = cola.shift()); ) await hacer(nav, v, muestra); })); await nav.close();
}
