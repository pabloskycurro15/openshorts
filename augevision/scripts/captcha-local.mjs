// Captcha de prueba: enciende Cloudflare Turnstile en el Supabase local con las claves públicas de prueba de Cloudflare, que siempre
// aceptan, ejecuta la orden y lo deja todo como estaba. No hace falta cuenta, pero sí internet: Auth pregunta a Cloudflare de verdad.
//   node scripts/captcha-local.mjs npm run test -w @augevision/pruebas-seguridad -- captcha
// Las claves de prueba no protegen nada: nunca en producción. https://developers.cloudflare.com/turnstile/troubleshooting/testing/
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";

const NOMBRE = "supabase_auth_augevision", APARTADO = `${NOMBRE}_apartado`, SECRETO = "1x0000000000000000000000000000000AA";
export const CLAVE_PRUEBA = "1x00000000000000000000AA";
const docker = (...a) => execFileSync("docker", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const { estado, bd } = await import("./lib/local.mjs");
const sana = async () => {
  for (let i = 0; i < 120; i++) {
    if (await fetch(`${estado.API_URL}/auth/v1/settings`, { headers: { apikey: estado.PUBLISHABLE_KEY } }).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Auth no arranca");
};
// Se aparta el Auth de siempre y ocupa su sitio uno idéntico con el captcha encendido.
const [c] = JSON.parse(docker("inspect", NOMBRE)), red = c.HostConfig.NetworkMode, ca = process.env.NODE_EXTRA_CA_CERTS;
const entorno = [...c.Config.Env.filter((e) => !e.startsWith("GOTRUE_SECURITY_CAPTCHA_")), "GOTRUE_SECURITY_CAPTCHA_ENABLED=true", "GOTRUE_SECURITY_CAPTCHA_PROVIDER=turnstile", `GOTRUE_SECURITY_CAPTCHA_SECRET=${SECRETO}`];
let salida = 1, apartado = false;
try {
  docker("stop", NOMBRE); docker("rename", NOMBRE, APARTADO); apartado = true;
  docker("run", "-d", "--name", NOMBRE, "--network", red, ...c.NetworkSettings.Networks[red].Aliases.flatMap((a) => ["--network-alias", a]), ...entorno.flatMap((e) => ["-e", e]), ...Object.entries(c.Config.Labels ?? {}).flatMap(([k, v]) => ["--label", `${k}=${v}`]),
    // En redes con un proxy propio, el certificado de ese proxy.
    ...(ca && existsSync(ca) ? ["-v", `${ca}:/etc/ssl/certs/ca-certificates.crt:ro`] : []), c.Config.Image, ...(c.Config.Cmd ?? []));
  await sana();
  const [orden, ...resto] = process.argv.slice(2);
  salida = await new Promise((r) => spawn(orden, resto, { stdio: "inherit", env: { ...process.env, CAPTCHA_LOCAL: "1", CLAVE_CAPTCHA: CLAVE_PRUEBA } }).on("exit", (x) => r(x ?? 1)));
} finally {
  if (apartado) { try { docker("rm", "-f", NOMBRE); } catch { /* no llegó a crearse */ } docker("rename", APARTADO, NOMBRE); }
  docker("start", NOMBRE); await sana(); await bd.end();
}
process.exit(salida);
