// Recorrido de la app de pacientes (versión web, tamaño móvil) contra el Supabase local.
// Cubre la lógica y el diseño; lo nativo (Keychain, push, pantalla completa) requiere dispositivos reales.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { bd, CLAVE, codigoCorreo, correoNuevo, ejercicio, nuevoPersonal, sql, tratamiento } from "./lib/local.mjs";
import { servir } from "./servir-pacientes.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const URL = "http://localhost:8090", S = ".salida/capturas", demo = JSON.parse(readFileSync(".salida/demo.json", "utf8"));
mkdirSync(S, { recursive: true });
const servidor = await servir(), nav = await chromium.launch();
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "es-ES", timezoneId: "Europe/Madrid", reducedMotion: "reduce" });
const p = await ctx.newPage(), problemas = [];
p.setDefaultTimeout(10000);
p.on("console", (m) => m.type() === "error" && problemas.push(m.text())); p.on("pageerror", (e) => problemas.push(e.message));
const foto = async (n) => { await p.waitForTimeout(350); await p.screenshot({ path: `${S}/${n}.png` }); };
const paso = async (n, f) => { await f(); console.log("✓", n); };
const b = (n) => p.getByRole("button", { name: n }).filter({ visible: true }).last();
const campo = (n) => p.getByLabel(n, { exact: true }).filter({ visible: true }).last();
const ver = (t) => p.getByText(t).filter({ visible: true }).first().waitFor();
const pestana = (n) => p.getByRole("tab", { name: n }).click();
const correo = correoNuevo("app"), pro = await nuevoPersonal("profesional");
let ficha;

try {
  await paso("sin sesión se ve la bienvenida, también al abrir una ruta interna", async () => {
    await p.goto(URL); await ver("Tu terapia visual, en casa"); await foto("app-bienvenida");
    await p.goto(`${URL}/perfil`); await ver("Tu terapia visual, en casa");
  });
  await paso("el registro valida, exige consentimiento y verifica el correo", async () => {
    await b("Crear mi cuenta").click(); await b("Crear cuenta").click();
    await ver("Al menos 12 caracteres"); await foto("app-registro");
    assert.equal((await sql("select 1 from auth.users where email = $1", [correo])).length, 0);
    await campo("Nombre").fill("Irene"); await campo("Apellidos").fill("Ejemplo Prueba"); await campo("Correo electrónico").fill(correo); await campo("Contraseña").fill(CLAVE);
    await p.getByRole("radio", { name: "Es para mí" }).click(); await p.getByRole("checkbox").click(); await b("Crear cuenta").click();
    await campo("Código de 6 cifras").fill("000000"); await b("Verificar").click(); await ver("no es correcto");
    assert.equal((await sql("select 1 from pacientes where correo = $1", [correo])).length, 0);
    await campo("Código de 6 cifras").fill(await codigoCorreo(correo)); await b("Verificar").click();
    await ver("Tu plan está en camino"); await foto("app-sin-plan");
    [ficha] = await sql("select * from pacientes where correo = $1", [correo]);
    assert.match(ficha.numero, /^AV-\d{4}-\d{3}$/); await ver(new RegExp(ficha.numero));
  });
  await paso("la sesión no se guarda en el navegador", async () => {
    assert.equal(await p.evaluate(() => JSON.stringify(localStorage).includes("access_token") || document.cookie.length > 0), false);
  });
  await paso("el tratamiento que asigna la clínica llega a la app y los borradores no", async () => {
    const [{ id: video }] = await sql("select id from videos where titulo = 'Seguimiento circular'");
    const guardar = async (x) => { const { data, error } = await pro.c.rpc("guardar_tratamiento", { p: tratamiento(ficha.id, x) }); if (error) throw error; return data; };
    { const { error } = await pro.c.rpc("atender_paciente", { p_paciente: ficha.id }); if (error) throw error; }
    await guardar({ titulo: "Borrador interno", asignar: false });
    ficha.plan = await guardar({ titulo: "Convergencia, fase 1", indicaciones: "Con buena luz y sin prisa.", ejercicios: [
      ejercicio({ titulo: "Seguimiento circular", video_id: video, descripcion: "Acompaña el punto en círculos lentos.", instrucciones: "Siéntate con la espalda recta.\nMueve solo los ojos.\nSi te mareas, para y descansa.", indicaciones: "Empieza despacio." }),
      ejercicio({ titulo: "Lectura en voz alta", veces_dia: 2, repeticiones: 1 })] });
    await pestana("Ejercicios"); await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); 
    await ver("Lectura en voz alta"); await foto("app-ejercicios"); assert.equal(await p.getByText("Borrador interno").count(), 0);
  });
  await paso("el vídeo se reproduce con enlace temporal, se pausa y se reanuda", async () => {
    await b(/^Seguimiento circular/).click(); await p.waitForFunction(() => document.querySelector("video")?.readyState >= 2); await foto("app-ejercicio");
    const v = () => p.evaluate(() => { const x = document.querySelector("video"); return { t: x.currentTime, src: x.currentSrc, parado: x.paused }; });
    assert.match((await v()).src, /\/sign\/.*token=/);
    await p.evaluate(() => { const x = document.querySelector("video"); x.muted = true; return x.play(); }); await p.waitForFunction(() => document.querySelector("video").currentTime > 2.5);
    await p.evaluate(() => document.querySelector("video").pause()); assert.equal((await v()).parado, true);
    await p.goBack(); await b(/^Seguimiento circular/).click(); await p.waitForFunction(() => document.querySelector("video")?.currentTime > 1.5);
  });
  await paso("completar es idempotente aunque se pierda la respuesta", async () => {
    // La petición llega al servidor pero la respuesta se pierde: el reintento no puede contar dos veces.
    await p.route("**/rpc/registrar_realizacion", async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
    await b("Marcar como completado").click(); await ver("No se ha podido guardar"); await b("Marcar como completado").click(); await ver("Ejercicio completado"); await foto("app-completado");
    assert.equal((await sql("select count(*)::int n from realizaciones where paciente_id = $1", [ficha.id]))[0].n, 1);
    await b(/^Siguiente/).click(); await b("Completar sesión 1 de 2").click(); await ver("Ejercicio completado"); await b(/^Siguiente|Ir al inicio/).click();
  });
  await paso("el profesional ve lo realizado", async () => {
    const { data, error } = await pro.c.from("realizaciones").select("id").eq("paciente_id", ficha.id); assert.equal(error, null); assert.equal(data.length, 2);
  });
  await paso("progreso, perfil y avisos", async () => {
    await pestana("Progreso"); await ver("Historial"); await pestana("Perfil"); await ver(ficha.numero); await foto("app-perfil");
    await b("Editar mis datos").click(); await campo("Nombre").fill("Irene María"); await b("Guardar").click(); await ver("Irene María Ejemplo Prueba");
    await p.getByRole("switch").click(); await p.waitForTimeout(400); assert.equal((await sql("select notificaciones n from pacientes where id = $1", [ficha.id]))[0].n, false);
  });
  await paso("puede pedir la eliminación de sus datos desde la app", async () => {
    await b("Privacidad y eliminación de datos").click(); await p.getByRole("radio", { name: /Eliminar|Borrar|Supr/i }).click(); await foto("app-privacidad"); await b("Enviar solicitud").click(); await ver("Solicitud enviada");
    assert.equal((await sql("select tipo from solicitudes_privacidad where paciente_id = $1", [ficha.id]))[0].tipo, "supresion"); await p.goBack();
  });
  await paso("cambia la contraseña, cierra sesión y la recupera con un código", async () => {
    await b("Cambiar contraseña").click(); await campo("Contraseña actual").fill("no-es-esta-123"); await campo("Contraseña nueva").fill("otra-clave-larga-77"); await b("Cambiar contraseña").click(); await ver("No es correcta");
    await campo("Contraseña actual").fill(CLAVE); await b("Cambiar contraseña").click(); await ver("Contraseña cambiada"); await p.goBack();
    await b("Cerrar sesión").click(); await ver("Tu terapia visual, en casa"); await b("Ya tengo cuenta").click(); await foto("app-entrar");
    await campo("Correo electrónico").fill(correo); await campo("Contraseña").fill(CLAVE); await b("Entrar").click(); await ver("no son correctos");
    await b("He olvidado la contraseña").click(); await b("Enviar código").waitFor(); await campo("Correo electrónico").fill(correo); await b("Enviar código").click(); await campo("Código de 6 cifras").waitFor();
    await campo("Código de 6 cifras").fill(await codigoCorreo(correo, "contraseña")); await campo("Contraseña nueva").fill("tercera-clave-larga-88"); await b("Cambiar y entrar").click(); await ver("Hola, Irene María");
  });
  await paso("si la clínica pausa el plan, la app lo refleja", async () => {
    const { error } = await pro.c.from("tratamientos").update({ estado: "pausado" }).eq("id", ficha.plan); assert.equal(error, null);
    await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await ver("Tu plan está en pausa");
    await pestana("Perfil"); await b("Cerrar sesión").click();
  });
  await paso("una cuenta del equipo no entra en la app de pacientes", async () => {
    await b("Ya tengo cuenta").click(); await campo("Correo electrónico").fill(demo.diego.correo); await campo("Contraseña").fill(demo.clave); await b("Entrar").click(); await ver("área de profesionales");
  });
  await paso("paciente con historial", async () => {
    await campo("Correo electrónico").fill(demo.paciente); await campo("Contraseña").fill(demo.clave); await b("Entrar").click(); await ver("Hola, Lucía"); await foto("app-inicio");
    await pestana("Progreso"); await ver("Historial"); await foto("app-progreso");
    for (const w of [320, 768]) { await p.setViewportSize({ width: w, height: 700 }); for (const t of ["Inicio", "Ejercicios", "Progreso", "Perfil"]) { await pestana(t); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${t} ${w}`); } }
  });
  const graves = problemas.filter((x) => !/status of 4\d\d|ERR_FAILED/.test(x)); assert.deepEqual(graves, []); console.log("Sin errores de consola");
} catch (e) { await foto("fallo").catch(() => {}); console.error(p.url(), problemas.slice(-5)); throw e; } finally { await nav.close(); servidor.close(); await bd.end(); }
