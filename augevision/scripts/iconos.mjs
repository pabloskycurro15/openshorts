// Genera los iconos PROVISIONALES a partir del iris. Sustituir por el icono oficial de la clínica.
import sharp from "sharp";
import { iris } from "../packages/core/src/iris.ts";
const svg = (fondo, escala = 0.8) => { const l = 1024, m = (l * (1 - escala)) / 2; return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${l} ${l}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#17394A"/><stop offset=".5" stop-color="#34657F"/><stop offset="1" stop-color="#72246C"/></linearGradient></defs>${fondo ? `<rect width="${l}" height="${l}" fill="url(#g)"/>` : ""}<g transform="translate(${m} ${m})">${iris({ lado: l * escala, fibras: 96, pupila: 0.36, claro: "#CDE9F6", oscuro: "#EBC2E7" }).map((t) => `<path d="${t.d}" stroke="${t.color}" stroke-width="11" stroke-linecap="round" fill="none"/>`).join("")}</g></svg>`); };
const png = (b, t, f, opaco) => { const s = sharp(b).resize(t, t); return (opaco ? s.flatten({ background: "#34657F" }) : s).png({ compressionLevel: 9 }).toFile(f); };
const pro = "apps/profesionales/public/iconos/", pac = "apps/pacientes/assets/";
await Promise.all([png(svg(true), 192, `${pro}icono-192.png`), png(svg(true), 512, `${pro}icono-512.png`), png(svg(true), 180, `${pro}apple-180.png`, true),
  png(svg(true), 1024, `${pac}icono.png`, true), png(svg(false, 0.56), 1024, `${pac}icono-android.png`), png(svg(false, 1), 512, `${pac}arranque.png`), png(svg(false, 0.9), 96, `${pac}aviso.png`)]);
