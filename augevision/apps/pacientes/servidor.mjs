// Sirve la versión web ya compilada (dist) con las mismas cabeceras y rutas que vercel.json.
import { createReadStream, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("dist", import.meta.url));
const { headers } = JSON.parse(readFileSync(new URL("vercel.json", import.meta.url), "utf8"));
const CABECERAS = Object.fromEntries(headers[0].headers.map((h) => [h.key, h.value]));
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".ttf": "font/ttf", ".woff2": "font/woff2" };
const archivo = (ruta) => {
  const f = join(raiz, normalize(ruta));
  if (!f.startsWith(raiz + sep)) return null;
  try { const s = statSync(f); return s.isFile() ? { f, n: s.size } : null; } catch { return null; }
};

createServer((req, res) => {
  const poner = (estado, extra) => res.writeHead(estado, { ...CABECERAS, "Strict-Transport-Security": "max-age=63072000", ...extra });
  if (req.method !== "GET" && req.method !== "HEAD") { poner(405, { Allow: "GET, HEAD" }); return res.end(); }
  let ruta;
  try { ruta = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { poner(400); return res.end(); }
  const pedido = ruta === "/" || ruta.includes("\0") ? null : archivo(ruta), fijo = /^\/(_expo|assets)\//.test(ruta);
  if (!pedido && (fijo || ruta === "/favicon.ico")) { poner(404); return res.end(); }
  const { f, n } = pedido ?? archivo("/index.html");
  poner(200, { "Content-Type": TIPOS[extname(f)] ?? "application/octet-stream", "Content-Length": n, "Cache-Control": pedido && fijo ? "public, max-age=31536000, immutable" : "no-cache" });
  if (req.method === "HEAD") return res.end();
  createReadStream(f).on("error", () => res.destroy()).pipe(res);
}).listen(Number(process.env.PORT) || 3000, "0.0.0.0");
