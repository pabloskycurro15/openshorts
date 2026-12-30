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
  await x.getByLabel("Correo").fill(quien.correo); await x.getByLabel("Contraseña", { exact: true }).fill(demo.clave); await x.getByRole("button", { name: "Entrar" }).click();
  await x.waitForURL("**/segundo-factor"); await x.getByLabel("Código").fill(await codigo(quien.secreto)); await x.getByRole("button", { name: "Verificar" }).click();
  await x.waitForURL(`${URL_PRO}/`);
}
const sinDesbordar = async (n) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `desborda: ${n}`);

try {
  await paso("sin sesión, toda página lleva al acceso", async () => {
    await p.goto(URL_PRO); await p.waitForURL("**/bienvenida"); const logo = p.getByRole("img", { name: "Augevisión" }); await logo.waitFor();
    assert.ok(Math.abs(await logo.evaluate((i) => i.width / i.height - i.naturalWidth / i.naturalHeight)) < 0.02, "logotipo deformado"); await foto("pro-bienvenida", { fullPage: false });
    await p.getByRole("link", { name: "Iniciar sesión" }).click(); await p.waitForURL("**/acceso"); await p.getByLabel("Correo").waitFor();
    for (const r of ["/pacientes", "/registro", "/videos", "/citas", "/clinica", "/clinica/blog/higiene-visual"]) { await p.goto(URL_PRO + r); assert.match(p.url(), /\/acceso$/); }
    await foto("pro-acceso", { fullPage: false });
  });
  await paso("la contraseña se puede mostrar y ocultar", async () => {
    const k = p.getByLabel("Contraseña", { exact: true }); await k.fill("visible-123"); await p.getByRole("button", { name: "Mostrar contraseña" }).click(); assert.equal(await k.getAttribute("type"), "text"); assert.equal(await k.inputValue(), "visible-123");
    await p.getByRole("button", { name: "Ocultar contraseña" }).click(); assert.equal(await k.getAttribute("type"), "password");
  });
  await paso("la contraseña sola no abre el panel", async () => {
    await p.getByLabel("Correo").fill(demo.marta.correo); await p.getByLabel("Contraseña", { exact: true }).fill("incorrecta-123456"); await p.getByRole("button", { name: "Entrar" }).click();
    await p.getByText("no son correctos").waitFor();
    await p.getByLabel("Correo").fill(demo.marta.correo); await p.getByLabel("Contraseña", { exact: true }).fill(demo.clave); await p.getByRole("button", { name: "Entrar" }).click();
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
    await sql("update videos set descripcion = E'Necesitas: una pelota.\\n1. Síguela con los ojos.\\n2. No muevas la cabeza.' where titulo = 'Seguimiento circular'");
    await p.getByRole("link", { name: "Nuevo tratamiento" }).click(); await p.waitForURL("**/tratamientos/nuevo**");
    await p.getByRole("button", { name: "Asignar tratamiento" }).click(); await p.getByText("Añade al menos un ejercicio").waitFor();
    await p.getByLabel("Título").first().fill("Convergencia, fase 1"); await p.getByLabel("Indicaciones para el paciente").fill("Con buena luz.");
    await p.getByRole("button", { name: "Añadir ejercicio" }).click();
    await p.getByLabel("Vídeo").selectOption({ label: "Acercamiento de lápiz" }); await p.getByLabel("Domingo").uncheck({ force: true });
    await p.getByRole("button", { name: "Añadir ejercicio" }).click(); await p.getByLabel("Vídeo").nth(1).selectOption({ label: "Seguimiento circular" });
    assert.equal(await p.getByLabel("Descripción").nth(1).inputValue(), "Necesitas: una pelota."); assert.equal(await p.getByLabel("Instrucciones").nth(1).inputValue(), "Síguela con los ojos.\nNo muevas la cabeza.");
    const antes = p.viewportSize(); for (const w of [1180, 1100, 390]) { await p.setViewportSize({ width: w, height: 820 }); await sinDesbordar(`editor ${w}`); } await p.setViewportSize(antes);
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
    await p.getByRole("button", { name: "Eliminar vídeo" }).click(); await p.locator("dialog.confirmar").getByRole("button", { name: "Eliminar vídeo" }).click(); await p.waitForURL(/\/videos$/);
    assert.equal(await p.getByText("Vídeo editado").count(), 0);
    await p.getByRole("link", { name: /Acercamiento de lápiz/ }).click(); await p.getByRole("button", { name: "Eliminar vídeo" }).click(); await p.locator("dialog.confirmar").getByRole("button", { name: "Eliminar vídeo" }).click(); await p.getByText("Hay ejercicios que usan este vídeo").waitFor();
  });
  await paso("invitación completa: enlace, correo, autenticador y límites del rol", async () => {
    const correo = correoNuevo("nueva");
    await p.goto(`${URL_PRO}/equipo`); await p.getByLabel("Correo").fill(correo); await p.getByRole("button", { name: "Crear invitación" }).click();
    const enlace = await p.getByLabel("Enlace de invitación").inputValue(); await foto("pro-equipo");
    const c2 = await nav.newContext({ locale: "es-ES" }), q = await c2.newPage(); vigilar(q);
    await q.goto(enlace); await q.getByText("Únete al equipo").waitFor(); await q.waitForFunction(() => !location.hash); assert.doesNotMatch(q.url(), /t=/);
    await q.getByLabel("Nombre").fill("Olga"); await q.getByLabel("Apellidos").fill("Prueba"); await q.getByLabel("Correo").fill(correo); await q.getByLabel("Contraseña", { exact: true }).fill(CLAVE); await q.getByRole("button", { name: "Continuar" }).click();
    await q.getByLabel("Código de 6 cifras").fill(await codigoCorreo(correo)); await q.getByRole("button", { name: "Verificar" }).click();
    await q.getByText("No puedo escanearlo").click(); const secreto = await q.locator("code").innerText(); await q.screenshot({ path: `${S}/pro-invitacion.png` });
    await q.getByLabel("Código que muestra").fill(totp(secreto)); await q.getByRole("button", { name: "Activar y entrar" }).click(); await q.getByRole("heading", { name: /Olga/ }).waitFor();
    assert.equal(await q.locator('a[href="/equipo"]').count(), 0);
    assert.equal(await q.goto(`${URL_PRO}/clinica/blog`).then((r) => r.status()), 200); assert.equal(await q.getByRole("link", { name: "Añadir" }).count(), 0);
    for (const r of ["/equipo", "/registro", "/privacidad", "/clinica/blog/nuevo", "/clinica/blog/higiene-visual/editar"]) { await q.goto(URL_PRO + r); await q.getByText("No encontramos esta página").waitFor(); }
    await q.goto(`${URL_PRO}/pacientes?q=lucia`); await q.getByText("No lo atiendes").first().waitFor();
    await p.reload();
    await p.locator("li", { hasText: correo }).getByRole("button", { name: "Retirar acceso" }).click(); await p.locator("dialog.confirmar[open]").getByRole("button", { name: "Retirar acceso" }).click(); await p.locator("li", { hasText: correo }).getByText("sin acceso").waitFor();
    await q.goto(`${URL_PRO}/pacientes`); await q.waitForURL(/acceso|segundo-factor/); await c2.close();
  });
  await paso("la clínica: apartados, búsqueda sin acentos y páginas", async () => {
    await p.goto(`${URL_PRO}/clinica`); await foto("pro-clinica");
    for (const s of ["optometria", "problemas", "tratamientos", "cuestionarios", "preguntas", "blog", "equipo", "instalaciones", "contacto"]) { await p.goto(`${URL_PRO}/clinica`); await p.locator(`aside a[href="/clinica/${s}"]`).click(); await p.waitForURL(`**/clinica/${s}`); await p.getByRole("heading", { level: 1 }).waitFor(); await foto(`pro-clinica-${s}`); }
    await p.goto(`${URL_PRO}/clinica`); await p.getByLabel("Buscar en la clínica").fill("ambliopia vago"); await p.getByRole("button", { name: "Buscar" }).click(); await p.getByText(/resultados? para/).waitFor(); await foto("pro-clinica-busqueda");
    await p.getByRole("link", { name: /Problemas y síntomas\s*Ambliopía/ }).click(); await p.getByRole("heading", { name: "Ambliopía" }).waitFor(); await foto("pro-clinica-articulo");
    await p.goto(`${URL_PRO}/clinica/inventado`); await p.getByText("No encontramos esta página").waitFor();
  });
  await paso("administración crea, valida, publica, edita y elimina un contenido sin riesgo de inyección", async () => {
    await p.goto(`${URL_PRO}/clinica/blog`); await p.getByRole("link", { name: "Añadir" }).click(); await p.getByRole("button", { name: "Guardar borrador" }).click(); await p.getByText("Pon un título").waitFor();
    const t = `Prueba e2e ${Date.now()}`; await p.getByLabel("Título", { exact: true }).fill(t); await p.getByLabel("Texto").fill("<img src=x onerror=alert(1)>\nSegunda línea");
    await p.getByRole("button", { name: "Lista", exact: true }).click(); assert.match(await p.getByLabel("Texto").inputValue(), /\n- Segunda línea$/); await foto("pro-editor-contenido");
    await p.getByRole("button", { name: "Guardar borrador" }).click(); await p.getByText("Sigue en borrador").waitFor(); await p.locator(".cuerpo", { hasText: "<img src=x onerror=alert(1)>" }).waitFor(); assert.equal(await p.locator(".cuerpo img").count(), 0);
    await p.getByRole("link", { name: "Editar" }).click(); await p.getByRole("switch").check(); await p.getByRole("button", { name: "Guardar y publicar" }).click(); await p.getByText("Los pacientes ya lo ven").waitFor();
    assert.equal((await sql("select publicado from contenidos where titulo = $1", [t]))[0].publicado, true);
    await p.getByRole("button", { name: "Eliminar" }).click(); await p.locator("dialog.confirmar").getByRole("button", { name: "Cancelar" }).click(); assert.equal((await sql("select 1 from contenidos where titulo = $1", [t])).length, 1);
    await p.getByRole("button", { name: "Eliminar" }).click(); await p.locator("dialog.confirmar").getByRole("button", { name: "Eliminar" }).click(); await p.waitForURL(/\/clinica\/blog$/); assert.equal((await sql("select 1 from contenidos where titulo = $1", [t])).length, 0);
  });
  await paso("rellena un cuestionario desde la ficha y conserva lo marcado si falta el paciente", async () => {
    await p.goto(`${URL_PRO}/clinica/cuestionarios/traumatismo`); await p.getByLabel("Mareos").check(); await p.getByRole("button", { name: "Guardar en la ficha" }).click(); await p.getByText("Elige a quién corresponde").waitFor(); assert.equal(await p.getByLabel("Mareos").isChecked(), true);
    const [{ id }] = await sql("select id from pacientes where correo = 'lucia@ejemplo.test'"); await p.goto(`${URL_PRO}/pacientes/${id}`); await p.getByRole("link", { name: "Rellenar uno" }).click(); await p.getByRole("link", { name: /Después de un traumatismo/ }).click();
    await p.getByLabel("Visión doble").check(); await p.getByLabel("Mareos").check(); await p.getByText("2 de 12 signos").waitFor(); await foto("pro-cuestionario"); await p.getByRole("button", { name: "Guardar en la ficha" }).click();
    await p.waitForURL(/#cuestionarios$/); await p.getByText("Rellenado por Marta").first().click(); await p.locator(".signos", { hasText: "Visión doble" }).first().waitFor();
  });
  await paso("responde una petición de cita con la hora de la clínica", async () => {
    const x = await nuevoPaciente({ nombre: "Celia", apellidos: "Cita Prueba" }); const { error } = await x.c.from("solicitudes_cita").insert({ paciente_id: x.ficha.id, motivo: "eficacia", franja: "tarde", telefono: "600 111 222", comentario: "Mejor a partir de las cinco" }); assert.equal(error, null);
    await p.goto(URL_PRO); await p.getByText(/petici(ón|ones) de cita/).waitFor(); await p.getByRole("link", { name: "Ver peticiones" }).click(); const c = p.locator("article", { hasText: "Celia Cita Prueba" }); await c.waitFor(); await foto("pro-citas");
    await c.getByLabel("Mensaje").fill("Trae tus gafas"); await c.getByRole("button", { name: "Confirmar cita" }).click(); await c.getByText("Elige un día y una hora").waitFor(); assert.equal(await c.getByLabel("Mensaje").inputValue(), "Trae tus gafas");
    const a = new Date().getFullYear() + 1; await c.getByLabel("Día y hora").fill(`${a}-07-01T17:30`); await c.getByRole("button", { name: "Confirmar cita" }).click(); await p.locator("article", { hasText: "Celia Cita Prueba" }).waitFor({ state: "detached" });
    const [r] = await sql("select estado, cita_en, respuesta from solicitudes_cita where paciente_id = $1", [x.ficha.id]); assert.deepEqual({ ...r, cita_en: r.cita_en.toISOString() }, { estado: "confirmada", cita_en: `${a}-07-01T15:30:00.000Z`, respuesta: "Trae tus gafas" });
  });
  await paso("cambia los datos de contacto y rechaza enlaces peligrosos", async () => {
    await p.goto(`${URL_PRO}/clinica/contacto`); await p.getByText("Cambiar estos datos").click(); const w = p.getByLabel("Web", { exact: true }), antes = await w.inputValue(); await w.fill("javascript:alert(1)"); await p.getByRole("button", { name: "Guardar" }).click(); await p.getByText("Debe empezar por https://").waitFor(); await w.fill(antes); await p.getByRole("button", { name: "Guardar" }).click(); await p.getByText("ya ven los datos nuevos").waitFor();
  });
  await paso("la página sin conexión funciona y no guarda datos", async () => {
    await p.goto(URL_PRO); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await ctx.setOffline(true); await p.goto(`${URL_PRO}/pacientes`).catch(() => {}); await p.getByText("Sin conexión").first().waitFor(); await foto("pro-sin-conexion", { fullPage: false });
    const guardado = await p.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat()); assert.deepEqual(guardado.filter((u) => !/^\/(_next\/static|sin-conexion|iconos)/.test(u)), []); await ctx.setOffline(false); await p.goto(URL_PRO); await p.getByRole("heading", { level: 1 }).waitFor(); problemas.splice(0, problemas.length, ...problemas.filter((x) => !/ERR_INTERNET_DISCONNECTED/.test(x)));
  });
  await paso("registro, privacidad y cuenta", async () => {
    await p.goto(`${URL_PRO}/registro`); await foto("pro-registro", { fullPage: false });
    await p.goto(`${URL_PRO}/privacidad`); await p.getByRole("button", { name: "Marcar resuelta" }).first().click(); await p.getByText("Escribe la respuesta").waitFor(); await foto("pro-privacidad");
    await p.goto(`${URL_PRO}/cuenta`); await p.getByText("Sesiones", { exact: true }).waitFor();
  });
  await paso("móvil y tableta sin desbordes, con navegación inferior", async () => {
    await p.setViewportSize({ width: 390, height: 844 });
    const [{ id }] = await sql("select id from pacientes where correo = 'lucia@ejemplo.test'"), [{ id: t }] = await sql("select id from tratamientos where paciente_id = $1", [id]);
    for (const r of ["/", "/pacientes", `/pacientes/${id}`, "/tratamientos", `/tratamientos/${t}`, "/videos", "/equipo", "/registro", "/privacidad", "/cuenta", "/citas", "/clinica", "/clinica/problemas", "/clinica/problemas/estrabismo", "/clinica/cuestionarios/postura", "/clinica/preguntas", "/clinica/equipo", "/clinica/instalaciones", "/clinica/contacto", "/clinica/blog/nuevo"]) { await p.goto(URL_PRO + r); await sinDesbordar(r); if (r === "/" || r === `/pacientes/${id}`) await foto(`pro-movil${r === "/" ? "-panel" : "-ficha"}`); }
  });
  await paso("el menú «Más» lleva a todos los apartados en móvil y se cierra al navegar", async () => {
    await p.goto(URL_PRO); await p.getByRole("button", { name: "Más" }).click(); await foto("pro-movil-mas", { fullPage: false }); await p.locator("dialog.mas").getByRole("link", { name: "Instalaciones" }).click(); await p.waitForURL("**/clinica/instalaciones"); assert.equal(await p.locator("dialog.mas").isVisible(), false);
    for (const [w, h] of [[320, 640], [820, 1180], [1180, 820]]) { await p.setViewportSize({ width: w, height: h }); for (const r of ["/", "/clinica", "/clinica/tratamientos/terapia-visual", "/citas"]) { await p.goto(URL_PRO + r); await sinDesbordar(`${r} ${w}`); if (w === 820 && r === "/clinica") await foto("pro-tableta-clinica", { fullPage: false }); } }
    await p.setViewportSize({ width: 1440, height: 900 });
  });
  await paso("cerrar sesión la invalida", async () => {
    const viejas = await ctx.cookies(); await p.goto(URL_PRO); await p.getByRole("button", { name: "Cerrar sesión" }).click(); await p.waitForURL("**/acceso");
    await ctx.addCookies(viejas); await p.goto(`${URL_PRO}/pacientes`); await p.waitForURL(/acceso|segundo-factor/);
  });
  const graves = problemas.filter((x) => !/404/.test(x));
  assert.deepEqual(graves, []);
  console.log("Sin errores de consola ni bloqueos de CSP");
} catch (e) { await foto("fallo").catch(() => {}); console.error(p.url(), problemas.slice(-5)); throw e; } finally { await nav.close(); await bd.end(); }
