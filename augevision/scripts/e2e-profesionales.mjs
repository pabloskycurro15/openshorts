// Recorrido completo de la PWA contra el build de producción y el Supabase local con datos de demostración.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { correoNuevo, codigoCorreo, estado, nuevoPaciente, sql, totp, bd, CLAVE } from "./lib/local.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const URL_PRO = "http://localhost:3000", demo = JSON.parse(readFileSync(".salida/demo.json", "utf8")), S = ".salida/capturas";
mkdirSync(S, { recursive: true });
const nav = await chromium.launch();
const ctx = await nav.newContext({ viewport: { width: 1440, height: 900 }, locale: "es-ES", timezoneId: "Europe/Madrid", reducedMotion: "reduce" });
const p = await ctx.newPage(), problemas = [];
const vigilar = (x) => { x.on("console", (m) => m.type() === "error" && problemas.push(`${x.url()} ${m.text()}`)); x.on("pageerror", (e) => problemas.push(e.message)); };
vigilar(p);
const foto = (n, o = {}) => p.screenshot({ path: `${S}/${n}.png`, fullPage: true, ...o });
const paso = async (n, f) => { await f(); console.log("✓", n); };
const usados = new Map();
// Un código TOTP solo sirve una vez: espera al siguiente si hace falta.
async function codigo(secreto) { for (;;) { const c = totp(secreto); if (usados.get(secreto) !== c) { usados.set(secreto, c); return c; } await new Promise((r) => setTimeout(r, 500)); } }
async function entrar(x, quien) {
  await x.goto(`${URL_PRO}/acceso`);
  await x.getByLabel("Correo").fill(quien.correo); await x.getByLabel("Contraseña").fill(demo.clave); await x.getByRole("button", { name: "Entrar" }).click();
  await x.waitForURL("**/segundo-factor"); await x.getByLabel("Código").fill(await codigo(quien.secreto)); await x.getByRole("button", { name: "Verificar" }).click();
  await x.waitForURL(`${URL_PRO}/`);
}
const sinDesbordar = async (n) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `desborda: ${n}`);

try {
  await paso("sin sesión, toda página lleva al acceso", async () => {
    for (const r of ["/", "/pacientes", "/registro", "/videos"]) { await p.goto(URL_PRO + r); assert.match(p.url(), /\/acceso$/); }
    await foto("pro-acceso", { fullPage: false });
  });
  await paso("la contraseña sola no abre el panel", async () => {
    await p.getByLabel("Correo").fill(demo.marta.correo); await p.getByLabel("Contraseña").fill("incorrecta-123456"); await p.getByRole("button", { name: "Entrar" }).click();
    await p.getByText("no son correctos").waitFor();
    await p.getByLabel("Correo").fill(demo.marta.correo); await p.getByLabel("Contraseña").fill(demo.clave); await p.getByRole("button", { name: "Entrar" }).click();
    await p.waitForURL("**/segundo-factor");
    await p.goto(`${URL_PRO}/pacientes`); await p.waitForURL("**/segundo-factor");
  });
  await paso("MFA correcto abre el panel; cookies inaccesibles y cabeceras de seguridad", async () => {
    await entrar(p, demo.marta);
    await p.getByRole("heading", { name: /Marta/ }).waitFor();
    assert.equal(await p.evaluate(() => document.cookie), "");
    const cs = (await ctx.cookies()).filter((c) => c.name.startsWith("av"));
    assert.ok(cs.length && cs.every((c) => c.httpOnly && c.sameSite === "Lax"));
    const h = (await p.request.get(URL_PRO)).headers();
    assert.match(h["content-security-policy"], /script-src 'self' 'nonce-/); assert.doesNotMatch(h["content-security-policy"], /unsafe/);
    assert.equal(h["x-frame-options"], "DENY"); assert.match(h["cache-control"], /no-store/);
    await foto("pro-panel");
  });
  await paso("un registro nuevo aparece solo en la PWA y se encuentra sin acentos", async () => {
    const x = await nuevoPaciente({ nombre: "Begoña", apellidos: "Ícaro Prueba" });
    await p.goto(`${URL_PRO}/pacientes`); await p.getByText(x.correo).waitFor(); await foto("pro-pacientes");
    await p.getByLabel("Buscar pacientes").fill("icaro begona"); await p.getByRole("button", { name: "Buscar" }).click();
    await p.waitForURL(/q=icaro/); await p.getByRole("link", { name: new RegExp(x.correo) }).click();
    await p.getByText(x.ficha.numero).waitFor();
    await p.getByRole("button", { name: "Atender a Begoña" }).click(); await p.getByRole("link", { name: "Nuevo tratamiento" }).waitFor();
  });
  await paso("crea y asigna un tratamiento; los errores se señalan", async () => {
    await p.getByRole("link", { name: "Nuevo tratamiento" }).click(); await p.waitForURL("**/tratamientos/nuevo**");
    await p.getByRole("button", { name: "Asignar tratamiento" }).click(); await p.getByText("Añade al menos un ejercicio").waitFor();
    await p.getByLabel("Título").first().fill("Convergencia, fase 1"); await p.getByLabel("Indicaciones para el paciente").fill("Con buena luz.");
    await p.getByRole("button", { name: "Añadir ejercicio" }).click();
    await p.getByLabel("Vídeo").selectOption({ label: "Acercamiento de lápiz" }); await p.getByLabel("Domingo").uncheck({ force: true });
    await p.getByRole("button", { name: "Añadir ejercicio" }).click(); await p.getByLabel("Vídeo").nth(1).selectOption({ label: "Seguimiento circular" });
    await foto("pro-editor"); await p.getByRole("button", { name: "Asignar tratamiento" }).click();
    await p.waitForURL("**/pacientes/**"); await p.getByRole("link", { name: "Convergencia, fase 1" }).waitFor();
    assert.equal((await sql("select count(*)::int n from privado.avisos where enviado_en is null and tipo = 'tratamiento_nuevo'"))[0].n >= 1, true);
    await p.getByRole("button", { name: "Pausar" }).click(); await p.getByRole("button", { name: "Reanudar" }).click(); await p.getByRole("button", { name: "Pausar" }).waitFor();
  });
  await paso("la ficha muestra el seguimiento y su consulta queda registrada", async () => {
    await p.goto(`${URL_PRO}/pacientes?q=lucia`); await p.getByRole("link", { name: /Lucía Ferrán/ }).click(); await p.getByText("Últimas 4 semanas").waitFor(); await foto("pro-ficha");
    assert.ok((await sql("select 1 from auditoria a join pacientes p on p.id = a.paciente_id where p.correo = 'lucia@ejemplo.test' and a.accion = 'consultar'")).length);
  });
  await paso("sube, valida, reproduce, edita y elimina un vídeo", async () => {
    await p.goto(`${URL_PRO}/videos`); await foto("pro-videos");
    const mp4 = readdirSync(".salida").find((f) => f.endsWith(".mp4"));
    await p.getByLabel("Archivo de vídeo").setInputFiles({ name: "falso.mp4", mimeType: "video/mp4", buffer: Buffer.from("<script>alert(1)</script>".repeat(400)) });
    await p.getByRole("button", { name: "Subir vídeo" }).click(); await p.getByText("no es un vídeo válido").waitFor();
    await p.getByLabel("Archivo de vídeo").setInputFiles(`.salida/${mp4}`);
    await p.getByLabel("Título", { exact: true }).fill("Vídeo de prueba e2e"); await p.getByRole("button", { name: "Subir vídeo" }).click(); await p.getByText("Vídeo añadido").waitFor();
    await p.getByRole("link", { name: /Vídeo de prueba e2e/ }).click();
    await p.waitForFunction(() => document.querySelector("dialog video")?.readyState >= 1); await foto("pro-video", { fullPage: false });
    await p.getByRole("dialog").getByLabel("Título").fill("Vídeo editado"); await p.getByRole("dialog").getByRole("button", { name: "Guardar" }).click(); await p.getByText("Guardado.").waitFor();
    p.once("dialog", (d) => d.accept()); await p.getByRole("button", { name: "Eliminar vídeo" }).click(); await p.waitForURL(/\/videos$/);
    assert.equal(await p.getByText("Vídeo editado").count(), 0);
    await p.getByRole("link", { name: /Acercamiento de lápiz/ }).click(); p.once("dialog", (d) => d.accept()); await p.getByRole("button", { name: "Eliminar vídeo" }).click(); await p.getByText("Hay ejercicios que usan este vídeo").waitFor();
  });
  await paso("invitación completa: enlace, correo, autenticador y límites del rol", async () => {
    const correo = correoNuevo("nueva");
    await p.goto(`${URL_PRO}/equipo`); await p.getByLabel("Correo").fill(correo); await p.getByRole("button", { name: "Crear invitación" }).click();
    const enlace = await p.getByLabel("Enlace de invitación").inputValue(); await foto("pro-equipo");
    const c2 = await nav.newContext({ locale: "es-ES" }), q = await c2.newPage(); vigilar(q);
    await q.goto(enlace); await q.getByText("Únete al equipo").waitFor(); await q.waitForFunction(() => !location.hash); assert.doesNotMatch(q.url(), /t=/);
    await q.getByLabel("Nombre").fill("Olga"); await q.getByLabel("Apellidos").fill("Prueba"); await q.getByLabel("Correo").fill(correo); await q.getByLabel("Contraseña").fill(CLAVE); await q.getByRole("button", { name: "Continuar" }).click();
    await q.getByLabel("Código de 6 cifras").fill(await codigoCorreo(correo)); await q.getByRole("button", { name: "Verificar" }).click();
    await q.getByText("No puedo escanearlo").click(); const secreto = await q.locator("code").innerText(); await q.screenshot({ path: `${S}/pro-invitacion.png` });
    await q.getByLabel("Código que muestra").fill(totp(secreto)); await q.getByRole("button", { name: "Activar y entrar" }).click(); await q.getByRole("heading", { name: /Olga/ }).waitFor();
    assert.equal(await q.getByRole("link", { name: "Equipo" }).count(), 0);
    for (const r of ["/equipo", "/registro", "/privacidad"]) { await q.goto(URL_PRO + r); await q.getByText("No encontramos esta página").waitFor(); }
    await q.goto(`${URL_PRO}/pacientes?q=lucia`); await q.getByText("No lo atiendes").first().waitFor();
    await p.reload(); p.once("dialog", (d) => d.accept());
    await p.locator("li", { hasText: correo }).getByRole("button", { name: "Retirar acceso" }).click(); await p.locator("li", { hasText: correo }).getByText("sin acceso").waitFor();
    await q.goto(`${URL_PRO}/pacientes`); await q.waitForURL(/acceso|segundo-factor/); await c2.close();
  });
  await paso("registro, privacidad y cuenta", async () => {
    await p.goto(`${URL_PRO}/registro`); await foto("pro-registro", { fullPage: false });
    await p.goto(`${URL_PRO}/privacidad`); await p.getByRole("button", { name: "Marcar resuelta" }).first().click(); await p.getByText("Escribe la respuesta").waitFor(); await foto("pro-privacidad");
    await p.goto(`${URL_PRO}/cuenta`); await p.getByText("Sesiones", { exact: true }).waitFor();
  });
  await paso("móvil sin desbordes", async () => {
    await p.setViewportSize({ width: 390, height: 844 });
    const [{ id }] = await sql("select id from pacientes where correo = 'lucia@ejemplo.test'"), [{ id: t }] = await sql("select id from tratamientos where paciente_id = $1", [id]);
    for (const r of ["/", "/pacientes", `/pacientes/${id}`, "/tratamientos", `/tratamientos/${t}`, "/videos", "/equipo", "/registro", "/privacidad", "/cuenta"]) { await p.goto(URL_PRO + r); await sinDesbordar(r); if (r === "/" || r === `/pacientes/${id}`) await foto(`pro-movil${r === "/" ? "-panel" : "-ficha"}`); }
  });
  await paso("cerrar sesión la invalida", async () => {
    const viejas = await ctx.cookies(); await p.goto(URL_PRO); await p.getByRole("button", { name: "Cerrar sesión" }).click(); await p.waitForURL("**/acceso");
    await ctx.addCookies(viejas); await p.goto(`${URL_PRO}/pacientes`); await p.waitForURL(/acceso|segundo-factor/);
  });
  const graves = problemas.filter((x) => !/404/.test(x));
  assert.deepEqual(graves, []);
  console.log("Sin errores de consola ni bloqueos de CSP");
} catch (e) { await foto("fallo").catch(() => {}); console.error(p.url(), problemas.slice(-5)); throw e; } finally { await nav.close(); await bd.end(); }
