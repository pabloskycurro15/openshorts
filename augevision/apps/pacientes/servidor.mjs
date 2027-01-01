// Sirve la versión web ya compilada (dist) con las mismas cabeceras y rutas que vercel.json.
import { createReadStream, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("dist", import.meta.url));
const { headers } = JSON.parse(readFileSync(new URL("vercel.json", import.meta.url), "utf8"));
// La app solo puede hablar con su propio Supabase: su dirección se saca de lo compilado y sustituye al comodín de vercel.json.
const codigo = readdirSync(raiz, { recursive: true }).filter((f) => f.endsWith(".js")).map((f) => readFileSync(join(raiz, f), "utf8")).join("\n");
const propio = [...new Set(codigo.match(/https:\/\/[a-z0-9]{20}\.supabase\.co\b/g))].join(" ");
if (!propio) throw new Error("La versión compilada no lleva la dirección de Supabase: revisa las variables al compilar");
const CABECERAS = Object.fromEntries(headers[0].headers.map((h) => [h.key, h.value.replaceAll("https://*.supabase.co", propio)]));
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".ttf": "font/ttf", ".woff2": "font/woff2", ".mp4": "video/mp4" };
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
  const pedido = ruta === "/" || ruta.includes("\0") ? null : archivo(ruta), fijo = /^\/(_expo|assets|ejemplos|iconos)\//.test(ruta);
  if (!pedido && (fijo || ruta === "/favicon.ico")) { poner(404); return res.end(); }
  const { f, n } = pedido ?? archivo("/index.html");
  const comun = { "Content-Type": TIPOS[extname(f)] ?? "application/octet-stream", // Los vídeos de muestra y los iconos conservan el nombre al cambiar: no pueden guardarse para siempre.
    "Cache-Control": !pedido || !fijo ? "no-cache" : /^\/(ejemplos|iconos)\//.test(ruta) ? "public, max-age=3600" : "public, max-age=31536000, immutable" };
  // Safari solo reproduce vídeo si el servidor lo entrega por tramos.
  const video = extname(f) === ".mp4", t = video && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  let desde = 0, hasta = n - 1;
  if (t && (t[1] || t[2])) {
    if (t[1]) { desde = Number(t[1]); if (t[2]) hasta = Math.min(hasta, Number(t[2])); } else desde = Math.max(0, n - Number(t[2]));
    if (desde > hasta) { poner(416, { "Content-Range": `bytes */${n}` }); return res.end(); }
    poner(206, { ...comun, "Accept-Ranges": "bytes", "Content-Range": `bytes ${desde}-${hasta}/${n}`, "Content-Length": hasta - desde + 1 });
  } else poner(200, { ...comun, "Content-Length": n, ...(video && { "Accept-Ranges": "bytes" }) });
  if (req.method === "HEAD") return res.end();
  createReadStream(f, { start: desde, end: hasta }).on("error", () => res.destroy()).pipe(res);
}).listen(Number(process.env.PORT) || 3000, "0.0.0.0");
