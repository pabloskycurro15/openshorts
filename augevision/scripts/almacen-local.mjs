// Almacén de mentira para probar los vídeos en Cloudflare R2 sin cuenta ni tarjeta: el simulador oficial de Cloudflare (wrangler),
// que comprueba las firmas igual que R2. Enciende el interruptor en el Supabase local, ejecuta la orden y lo deja todo como estaba.
//   node scripts/almacen-local.mjs npm run test -w @augevision/pruebas-seguridad -- r2
// Solo en Linux y como root: presta el almacén al contenedor de las funciones con `nsenter`.
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PUERTO = 8787, yo = fileURLToPath(import.meta.url);
const puente = (escucha, destino) => new Promise((listo) => {
  const s = createServer((a) => { const b = connect(PUERTO, destino); a.pipe(b).pipe(a); a.on("error", () => b.destroy()); b.on("error", () => a.destroy()); });
  s.listen(PUERTO, escucha, () => listo(s));
});
if (process.argv[2] === "--puente") await puente("127.0.0.1", process.argv[3]);
else {
  const { bd, sql } = await import("./lib/local.mjs");
  const carpeta = mkdtempSync(join(tmpdir(), "almacen-")), id = randomBytes(8).toString("hex"), clave = randomBytes(32).toString("hex"), hijos = [];
  const quitar = () => sql("delete from vault.secrets where name = 'av_r2'");
  let salida = 1;
  try {
    writeFileSync(join(carpeta, "w.js"), "export default { fetch: () => new Response('almacén local') };");
    writeFileSync(join(carpeta, "wrangler.json"), JSON.stringify({ name: "almacen", main: "w.js", compatibility_date: "2026-12-01",
      r2_buckets: [{ binding: "VIDEOS", bucket_name: "videos", local_dev: { experimental_s3_credentials: { accessKeyId: id, secretAccessKey: clave } } }] }));
    const w = spawn("npx", ["-y", "wrangler@4.177.0", "dev", "--port", String(PUERTO), "--ip", "127.0.0.1", "--show-interactive-dev-session=false"],
      { cwd: carpeta, detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" } });
    hijos.push(w); let registro = ""; for (const s of [w.stdout, w.stderr]) s.on("data", (d) => { registro += d; });
    for (let i = 0; ; i++) {
      if (await fetch(`http://127.0.0.1:${PUERTO}/`).then((r) => r.ok, () => false)) break;
      if (i > 240 || w.exitCode !== null) throw new Error(`El almacén no arranca:\n${registro.slice(-2000)}`);
      await new Promise((r) => setTimeout(r, 250));
    }
    // La función `validar-video` corre en su contenedor: allí también tiene que responder 127.0.0.1.
    const [pid, pasarela] = execFileSync("docker", ["inspect", "supabase_edge_runtime_augevision", "--format", "{{.State.Pid}} {{range .NetworkSettings.Networks}}{{.Gateway}}{{end}}"], { encoding: "utf8" }).trim().split(" ");
    const s = await puente(pasarela, "127.0.0.1"); s.unref();
    hijos.push(spawn("nsenter", ["-t", pid, "-n", process.execPath, yo, "--puente", pasarela], { detached: true, stdio: "inherit" }));
    await quitar();
    await sql("select vault.create_secret($1, 'av_r2')", [JSON.stringify({ url: `http://127.0.0.1:${PUERTO}/cdn-cgi/local/r2/s3/videos`, id, clave, activo: true })]);
    const [orden, ...resto] = process.argv.slice(2);
    salida = await new Promise((r) => spawn(orden, resto, { stdio: "inherit", env: { ...process.env, R2_LOCAL: "1", ORIGEN_VIDEOS: `http://127.0.0.1:${PUERTO}` } }).on("exit", (c) => r(c ?? 1)));
  } finally {
    await quitar(); await bd.end();
    for (const h of hijos) try { process.kill(-h.pid); } catch { /* ya había terminado */ }
    rmSync(carpeta, { recursive: true, force: true });
  }
  process.exit(salida);
}
