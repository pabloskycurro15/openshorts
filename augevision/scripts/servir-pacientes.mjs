// Sirve la versión web de la app de pacientes, solo para pruebas locales.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
const raiz = new URL("../apps/pacientes/dist/", import.meta.url).pathname, puerto = 8090;
const TIPO = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".ttf": "font/ttf", ".ico": "image/x-icon", ".css": "text/css", ".jpg": "image/jpeg", ".mp4": "video/mp4" };
export const servir = () => new Promise((ok) => {
  const s = createServer(async (q, r) => {
    const f = join(raiz, normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)));
    const [b, t] = extname(f) ? [await readFile(f).catch(() => null), TIPO[extname(f)]] : [await readFile(join(raiz, "index.html")), TIPO[".html"]];
    r.writeHead(b ? 200 : 404, { "content-type": t ?? "application/octet-stream" }).end(b ?? "");
  }).listen(puerto, "127.0.0.1", () => ok(s));
});
if (process.argv[1] === new URL(import.meta.url).pathname) { await servir(); console.log(`http://localhost:${puerto}`); }
