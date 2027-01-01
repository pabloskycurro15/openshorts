// Las cabeceras y los archivos que entrega el servidor de la app de pacientes.
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";

const app = new URL("../../apps/pacientes/", import.meta.url).pathname, dir = mkdtempSync(join(tmpdir(), "av-web-")), PUERTO = 8093;
let proceso;
/** Sin `fetch`, que arregla las rutas con `..` antes de mandarlas. */
const pedir = (path) => new Promise((ok, mal) => request({ port: PUERTO, path }, (r) => { let t = ""; r.on("data", (d) => (t += d)).on("end", () => ok({ estado: r.statusCode, cab: r.headers, t })); }).on("error", mal).end());
beforeAll(async () => {
  for (const f of ["servidor.mjs", "vercel.json"]) cpSync(join(app, f), join(dir, f));
  cpSync(join(app, "public"), join(dir, "dist"), { recursive: true, filter: (f) => !f.endsWith("ejemplos") }); mkdirSync(join(dir, "dist/_expo"), { recursive: true }); writeFileSync(join(dir, "dist/index.html"), "<p>inicio</p>"); writeFileSync(join(dir, ".env"), "SECRETO=1");
  writeFileSync(join(dir, "dist/_expo/a.js"), 'const u="https://abcdefghijklmnopqrst.supabase.co";');
  proceso = spawn(process.execPath, [join(dir, "servidor.mjs")], { env: { PATH: process.env.PATH, PORT: String(PUERTO) } });
  for (let i = 0; i < 50; i++) { if (await pedir("/").catch(() => null)) return; await new Promise((s) => setTimeout(s, 100)); }
  throw new Error("El servidor no arranca");
});
afterAll(() => { proceso.kill(); rmSync(dir, { recursive: true }); });

test("la web solo puede hablar con su propio Supabase y no se deja meter en otras", async () => {
  const { cab } = await pedir("/"), csp = cab["content-security-policy"];
  expect(csp).toContain("connect-src 'self' https://abcdefghijklmnopqrst.supabase.co;"); expect(csp).not.toContain("*.supabase.co");
  expect(csp).toContain("default-src 'none'"); expect(csp).toContain("frame-ancestors 'none'"); expect(csp.match(/script-src[^;]*/)[0]).not.toMatch(/unsafe|\*/);
  expect(cab).toMatchObject({ "cross-origin-opener-policy": "same-origin", "x-frame-options": "DENY", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" });
  expect(cab["strict-transport-security"]).toBeTruthy();
});
test("no entrega archivos internos, ni con rutas torcidas", async () => {
  for (const p of ["/.env", "/../.env", "/%2e%2e/.env", "/..%2f.env", "/_expo/../../.env", "/_expo/%2e%2e%2f%2e%2e%2f.env", "/servidor.mjs", "/vercel.json", "/.git/config"]) {
    const r = await pedir(p); expect(r.t, p).not.toMatch(/SECRETO|createServer|headers/);
  }
});
test("las dos listas de cabeceras dicen lo mismo", () => {
  const toml = readFileSync(join(app, "netlify.toml"), "utf8");
  for (const { key, value } of JSON.parse(readFileSync(join(app, "vercel.json"), "utf8")).headers[0].headers) expect(toml).toContain(`${key} = "${value}"`);
});
test("el logotipo sale al guardar la app en la pantalla de inicio del móvil", async () => {
  const html = readFileSync(join(app, "public/index.html"), "utf8"), m = await pedir("/manifest.webmanifest"), datos = JSON.parse(m.t);
  expect(m.cab["content-type"]).toBe("application/manifest+json"); expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');
  const iconos = [...html.matchAll(/href="(\/iconos\/[^"]+)"/g)].map((x) => x[1]).concat(datos.icons.map((i) => i.src));
  expect(html).toContain('rel="apple-touch-icon"'); expect(datos.icons.some((i) => i.purpose === "maskable")).toBe(true);
  for (const i of iconos) { const r = await pedir(i); expect([i, r.estado, r.cab["content-type"]]).toEqual([i, 200, "image/png"]); }
  expect((await pedir("/iconos/no-esta.png")).estado).toBe(404);
});
