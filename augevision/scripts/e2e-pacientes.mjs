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
const servidor = await servir(), nav = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }); // WebGL sin tarjeta gráfica, para el juego
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "es-ES", timezoneId: "Europe/Madrid", reducedMotion: "reduce" });
const p = await ctx.newPage(), problemas = [];
p.setDefaultTimeout(10000);
p.on("console", (m) => m.type() === "error" && problemas.push(m.text())); p.on("pageerror", (e) => problemas.push(e.message));
const deLaClinica = []; p.on("request", (r) => { const t = r.url().match(/\/rest\/v1\/(clinica|contenidos)\b/); if (t && r.method() === "GET") deLaClinica.push(t[1]); });
const foto = async (n) => { await p.waitForTimeout(350); await p.screenshot({ path: `${S}/${n}.png` }); };
const paso = async (n, f) => { await f(); console.log("✓", n); };
const b = (n) => p.getByRole("button", { name: n }).and(p.locator(":not([inert] *)")).filter({ visible: true }).last();
const campo = (n) => p.getByLabel(n, { exact: true }).filter({ visible: true }).last();
const ver = (t) => p.getByText(t).filter({ visible: true }).first().waitFor();
// Las demás pestañas siguen montadas, pero inertes: esto cuenta solo lo que hay en la que se ve.
const enPantalla = (t) => p.getByText(t).and(p.locator(":not([inert] *)")), aLaVista = (t) => enPantalla(t).count();
// Volver a la app pasado un rato: antes de un minuto no se pide nada, porque lo cargado aún vale.
const volver = (s = 61) => p.evaluate((ms) => { const ahora = Date.now; Date.now = () => ahora() + ms; document.dispatchEvent(new Event("visibilitychange")); Date.now = ahora; }, s * 1000);
const pestana = (n) => p.getByRole("tab", { name: n }).click();
const correo = correoNuevo("app"), pro = await nuevoPersonal("profesional");
let ficha;

try {
  await paso("sin sesión se ve la bienvenida, también al abrir una ruta interna", async () => {
    await p.goto(URL); await ver(/Tu terapia visual,\s*en casa/); await foto("app-bienvenida");
    await p.goto(`${URL}/perfil`); await ver(/Tu terapia visual,\s*en casa/);
  });
  await paso("el registro valida, exige consentimiento y verifica el correo", async () => {
    await b("Crear mi cuenta").click(); await ver("Sobre ti"); await p.waitForTimeout(400); await b("Crear mi cuenta").click();
    await ver("Usa al menos 8 caracteres"); await ver("Necesitamos tu consentimiento para crear la cuenta"); await foto("app-registro");
    assert.equal((await sql("select 1 from auth.users where email = $1", [correo])).length, 0);
    await campo("Nombre").fill("Irene"); await campo("Apellidos").fill("Ejemplo Prueba"); await campo("Correo electrónico").fill(correo); await campo("Contraseña").fill(CLAVE);
    await p.getByRole("radio", { name: "Es para mí" }).click(); await p.getByRole("checkbox").click(); await b("Crear mi cuenta").click();
    await campo("Código de 6 cifras").fill("000000"); await b("Verificar").click(); await ver("no es correcto");
    assert.equal((await sql("select 1 from pacientes where correo = $1", [correo])).length, 0);
    await campo("Código de 6 cifras").fill(await codigoCorreo(correo)); await b("Verificar").click();
    await ver("Tu plan está en camino"); await foto("app-sin-plan");
    [ficha] = await sql("select * from pacientes where correo = $1", [correo]);
    assert.match(ficha.numero, /^AV-\d{4,}$/); await ver(new RegExp(ficha.numero));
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
    // En el inicio está Auge, no el avatar. El aviso lleva a los pendientes: los ejercicios no salen ahí.
    await volver(); await ver("Tu tratamiento"); await ver("Tienes ejercicios pendientes"); await foto("app-inicio");
    assert.equal(await aLaVista("Lectura en voz alta"), 0); assert.equal(await p.getByText("Mi avatar").count(), 0); await b(/cómo crece Auge/).waitFor(); await b(/^Tienes ejercicios pendientes/).click(); await ver("Mis ejercicios"); await enPantalla("Lectura en voz alta").first().waitFor(); await foto("app-ejercicios"); assert.equal(await p.getByText("Borrador interno").count(), 0);
  });
  await paso("el vídeo se reproduce con enlace temporal, se pausa y se reanuda", async () => {
    await b(/^Seguimiento circular/).click(); await p.waitForFunction(() => document.querySelector("video")?.readyState >= 2); await foto("app-ejercicio");
    const v = () => p.evaluate(() => { const x = document.querySelector("video"); return { t: x.currentTime, src: x.currentSrc, parado: x.paused }; });
    assert.match((await v()).src, process.env.R2_LOCAL ? /^http:\/\/127\.0\.0\.1:8787\/.*X-Amz-Signature=/ : /\/sign\/.*token=/);
    await p.evaluate(() => { const x = document.querySelector("video"); x.muted = true; return x.play(); }); await p.waitForFunction(() => document.querySelector("video").currentTime > 2.5);
    await p.evaluate(() => document.querySelector("video").pause()); assert.equal((await v()).parado, true);
    await p.goBack(); await b(/^Seguimiento circular/).click(); await p.waitForFunction(() => document.querySelector("video")?.currentTime > 1.5);
  });
  await paso("la práctica cuenta repeticiones y conserva lo contado al volver al vídeo", async () => {
    await b("Hacer el ejercicio").click(); await b(/^Sumar una repetición. Llevas 0 de 10/).click(); await b("Una más").click(); await b("Una más").click(); await b(/Llevas 3 de 10/).waitFor(); await b("Quitar una").click(); await b(/Llevas 2 de 10/).waitFor(); await foto("app-practica");
    await b("Ver el vídeo").click(); await b("Hacer el ejercicio").click(); await b(/Llevas 2 de 10/).waitFor(); assert.equal(await b("Guardar como hecho").count(), 0);
    await b("Ver el vídeo").click(); await b("Marcar como completado").waitFor();
  });
  await paso("completar es idempotente aunque se pierda la respuesta", async () => {
    // La petición llega al servidor pero la respuesta se pierde: el reintento no puede contar dos veces.
    await p.route("**/rpc/registrar_realizacion", async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
    await b("Marcar como completado").click(); await ver("No se ha podido guardar"); await b("Marcar como completado").click(); await ver("Ejercicio completado"); await foto("app-completado");
    assert.equal((await sql("select count(*)::int n from realizaciones where paciente_id = $1", [ficha.id]))[0].n, 1);
    await b(/^Siguiente/).click(); 
    // Por tiempo: el cronómetro para en pausa, llega a cero y entonces deja guardar.
    await b("Hacer el ejercicio").click(); await p.clock.install(); await b("Empezar").click(); await p.clock.runFor(60_000); await ver("4:00"); await b("Pausar").click(); await p.clock.runFor(30_000); await ver("4:00"); await foto("app-cronometro");
    await b("Seguir").click(); await p.clock.runFor(241_000); await ver("¡Conseguido!"); await b("Guardar como hecho").click(); await p.clock.runFor(2_000); await p.clock.resume(); await ver("Ejercicio completado"); await b(/^Siguiente|Ir al inicio/).click();
  });
  await paso("abrir pide todo de una vez, volver enseguida no pide nada y si está lleno lo reintenta sola", async () => {
    const pedidas = [], mira = (r) => { if (r.url().includes("/rest/v1/")) pedidas.push(new globalThis.URL(r.url()).pathname.split("/v1/")[1]); }; p.on("request", mira);
    await volver(5); await p.waitForTimeout(500); assert.deepEqual(pedidas, []);
    await volver(); await p.waitForTimeout(700); assert.deepEqual(pedidas, ["rpc/mi_inicio"]);
    const antes = problemas.length; await p.route("**/rpc/mi_inicio*", (r) => r.fulfill({ status: 503, contentType: "application/json", body: '{"message":"lleno"}' }), { times: 1 });
    pedidas.length = 0; await volver(); await p.waitForTimeout(2600); assert.deepEqual(pedidas, ["rpc/mi_inicio", "rpc/mi_inicio"]); assert.equal(await p.getByText("No hay conexión").count(), 0);
    problemas.splice(antes); p.off("request", mira);
  });
  await paso("el profesional ve lo realizado", async () => {
    const { data, error } = await pro.c.from("realizaciones").select("id").eq("paciente_id", ficha.id); assert.equal(error, null); assert.equal(data.length, 2);
  });
  await paso("la clínica: apartados, búsqueda, preguntas y contacto; los borradores no llegan", async () => {
    // Hasta aquí no ha hecho falta: se pide una vez, al entrar en su pestaña.
    assert.deepEqual(deLaClinica, []); await pestana("Clínica"); await ver("Tu clínica"); await p.getByText("Cuestionarios", { exact: true }).waitFor(); assert.deepEqual(deLaClinica.sort(), ["clinica", "contenidos"]); await foto("app-clinica");
    for (const [boton, titulo] of [["Optometría.", "Visión y vista"], ["Problemas y síntomas.", "Estrabismo"], ["Nuestros tratamientos.", "Fototerapia de luces"], ["Blog.", "Higiene visual"], ["Nuestro equipo.", "Sagrario Ortigosa"], ["Nuestras instalaciones.", "Sala acristalada"]]) {
      await p.getByRole("button", { name: boton }).filter({ visible: true }).click(); await ver(titulo); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, titulo);
      if (boton === "Nuestros tratamientos.") { await foto("app-tratamientos"); await b(/^Fototerapia de luces/).click(); await ver("Para qué se utiliza"); await foto("app-articulo"); await p.goBack(); }
      if (boton === "Blog.") assert.equal(await p.getByText("corrige tu visión mientras duermes").count(), 0);
      if (boton === "Nuestro equipo.") await foto("app-equipo");
      await p.goBack(); await ver("Tu clínica");
    }
    await b(/^Preguntas frecuentes/).click(); await b("¿Qué es la miopía?").click(); await foto("app-preguntas"); await p.goBack();
    await campo("Buscar").fill("ambliopia vago"); await ver(/resultados?$/); await b(/^Ambliopía/).waitFor(); await campo("Buscar").fill("");
    await b(/^Dónde estamos/).click(); await ver("citas@augevision.es"); await foto("app-contacto"); await p.goBack();
  });
  await paso("el juego se abre desde «La clínica» y no desde el inicio, se juega y no pide nada a internet", async () => {
    await pestana("Inicio"); await ver("Tu tratamiento"); await p.waitForTimeout(400); assert.equal(await aLaVista("Misión Visión"), 0); await pestana("Clínica"); await foto("app-clinica-juego"); const pedido = [], mira = (r) => { if (!/^(data|blob):/.test(r.url()) && !r.url().startsWith(URL)) pedido.push(r.url()); };
    await b(/^Jugar a Misión Visión/).click(); await p.getByRole("heading", { name: /MISIÓN\s*VISIÓN/ }).waitFor(); p.on("request", mira); await foto("app-juego-portada");
    await b("Jugar").last().click(); await b("Empezar el día").click(); await ver("Leo, 8 años"); await b("Vamos").click(); await b("Atender").click();
    const [, n] = (await p.locator(".mv-tarjeta h2").innerText()).match(/n\.º (\d+)/); await p.locator(".mv-carta", { hasText: `N.º ${n}` }).click(); await ver("¿Qué reloj marca su cita?");
    const hora = (await p.locator(".mv-tarjeta h2").innerText()).replace("Las ", ""); await p.getByRole("button", { name: `Reloj que marca las ${hora}` }).click(); await ver("¡Perfecto!"); await ver("¿Sabías que…?"); await b("Seguir").click(); await ver("Sonia"); await foto("app-juego");
    p.off("request", mira); assert.deepEqual(pedido, []); await b("Vamos").click(); await b("Salir").click(); await p.getByRole("heading", { name: /MISIÓN/ }).waitFor(); await b("Salir").click(); await ver("Tu clínica"); assert.equal(await p.locator("canvas.mv-3d").count(), 0); 
  });
  await paso("responde un cuestionario y la clínica lo recibe", async () => {
    await b(/^Cuestionarios de signos/).click(); await b(/^Después de un traumatismo/).click(); await p.getByRole("checkbox", { name: "Mareos" }).click(); await p.getByRole("checkbox", { name: "Visión doble" }).click(); await foto("app-cuestionario");
    await b("Enviar 2 signos").click(); await ver("Has marcado 2 de 12 signos."); await foto("app-cuestionario-enviado");
    const { data } = await pro.c.from("cuestionarios").select("marcados, origen").eq("paciente_id", ficha.id); assert.deepEqual(data, [{ marcados: ["Mareos", "Visión doble"], origen: "paciente" }]);
  });
  await paso("la app no deja pedir cita, pero enseña la que confirma la clínica", async () => {
    await p.goBack(); await p.goBack(); await ver("Tu clínica"); assert.equal(await p.getByText(/pedir cita|pide cita/i).count(), 0);
    const [{ id }] = await sql("insert into solicitudes_cita (paciente_id, motivo, franja, telefono, comentario) values ($1, 'examen', 'tarde', '600 000 000', '') returning id", [ficha.id]);
    await pestana("Inicio"); await volver(); await p.waitForTimeout(600); assert.equal(await p.getByText("Tu próxima cita").count(), 0);
    const { error } = await pro.c.rpc("responder_cita", { p_id: id, p_confirmar: true, p_cuando: new Date(Date.now() + 2 * 864e5).toISOString(), p_respuesta: "Trae tus gafas" }); assert.equal(error, null);
    await volver(); await ver("Tu próxima cita"); await ver("Trae tus gafas"); await foto("app-cita");
  });
  await paso("la mascota crece con los días completos y baja una etapa si se salta uno", async () => {
    await ver("Tu tratamiento"); assert.equal(await p.getByText(/^Pendiente|te ha asignado/).count(), 0); await pestana("Progreso"); await ver(/y Auge se despierta/);
    // Doce días hechos, uno sin hacer y dos más hechos: de «Con capa» baja a «En forma» y suma dos.
    const es = await sql("select id, veces_dia from ejercicios where paciente_id = $1 and tratamiento_id = $2", [ficha.id, ficha.plan]);
    await sql("update tratamientos set fecha_inicio = (now() at time zone 'Europe/Madrid')::date - 15 where id = $1", [ficha.plan]); await sql("update ejercicios set desde = (now() at time zone 'Europe/Madrid')::date - 15, dias_semana = '{1,2,3,4,5,6,7}' where tratamiento_id = $1", [ficha.plan]);
    for (const e of es) await sql("insert into realizaciones (id, ejercicio_id, paciente_id, fecha, completado_en) select gen_random_uuid(), $1, $2, (now() at time zone 'Europe/Madrid')::date - d, now() - make_interval(days => d) from generate_series(1, 15) d, generate_series(1, $3) where d <> 3", [e.id, ficha.id, e.veces_dia]);
    await volver(); await ver("días seguidos"); await ver("Completa 3 días más y Auge estrena la capa"); await foto("app-mascota-progreso");
    await b(/cómo crece Auge/).click(); await ver("2 días seguidos"); await ver("Así va creciendo"); await p.getByRole("img", { name: "Auge, tu mascota: en forma" }).filter({ visible: true }).first().waitFor(); await foto("app-mascota"); await p.goBack();
    // Con lo de hoy terminado, desaparece el aviso del inicio.
    await pestana("Inicio"); await ver("Tienes ejercicios pendientes"); const doble = es.find((e) => e.veces_dia === 2);
    await sql("insert into realizaciones (id, ejercicio_id, paciente_id, fecha) values (gen_random_uuid(), $1, $2, (now() at time zone 'Europe/Madrid')::date)", [doble.id, ficha.id]);
    await volver(); await ver("Has terminado por hoy"); assert.equal(await p.getByText("Tienes ejercicios pendientes").count(), 0); await foto("app-inicio-hecho");
  });
  await paso("los premios ganados visten a Auge y los que faltan solo se prueban", async () => {
    const lleva = async () => (await sql("select auge_accesorio a, auge_color c from pacientes where id = $1", [ficha.id]))[0];
    await b(/cómo crece Auge/).click(); await ver("Tienes 6 de 12"); await b("Vestir a Auge").click(); await ver("15 días completos"); await ver("Con 1 día más ganas: auriculares"); await foto("app-premios");
    await b(/^Corona. Te faltan 25 días. Probar/).click(); await ver("Así te quedaría"); await foto("app-premio-prueba"); assert.deepEqual(await lleva(), { a: null, c: null });
    const premio = (n) => p.getByRole("radio", { name: n, exact: true }).filter({ visible: true }).last(), espera = async (x) => { for (let i = 0; i < 30 && JSON.stringify(await lleva()) !== JSON.stringify(x); i++) await p.waitForTimeout(100); assert.deepEqual(await lleva(), x); };
    await premio("Gorra").click(); await espera({ a: "gorra", c: null }); await premio("Color mar").click(); await espera({ a: "gorra", c: "mar" }); await premio("Gorro de fiesta").click(); await espera({ a: "fiesta", c: "mar" }); await premio("Sin nada").click(); await espera({ a: null, c: "mar" }); await premio("Gorra").click(); await espera({ a: "gorra", c: "mar" });
    await p.goBack(); await p.goBack(); await ver("Has terminado por hoy"); await p.getByRole("img", { name: /^Auge, tu mascota: .*gorra, color mar$/ }).filter({ visible: true }).first().waitFor(); await foto("app-inicio-vestida");
  });
  await paso("progreso, perfil y avisos", async () => {
    await pestana("Progreso"); await ver("Historial"); await pestana("Perfil"); await ver(ficha.numero); await foto("app-perfil");
    await b("Editar mis datos").click(); await campo("Nombre").fill("Irene María"); await b("Guardar").click(); await ver("Irene María Ejemplo Prueba");
    await p.getByRole("switch", { name: "Avisos" }).click(); await p.waitForTimeout(400); assert.equal((await sql("select notificaciones n from pacientes where id = $1", [ficha.id]))[0].n, false);
  });
  await paso("elige la hora del recordatorio y en la web se avisa de que sonará en el móvil", async () => {
    const hora = async () => (await sql("select recordatorio r from pacientes where id = $1", [ficha.id]))[0].r;
    await b("Recordatorio diario").click(); await ver("Sonará en el móvil"); assert.equal(await b("Guardar").isDisabled(), true); await p.getByRole("switch", { name: "Recordatorio diario" }).click();
    await b("Una hora más").click(); await b("Cinco minutos menos").click(); await b("Guardar").click(); await ver("Auge te avisará a las 19:55."); assert.equal(await hora(), "19:55:00"); await ver("Te estoy esperando"); await foto("app-recordatorio");
    await p.goBack(); await ver("A las 19:55"); await b("Recordatorio diario").click(); await p.getByRole("switch", { name: "Recordatorio diario" }).click(); await b("Guardar").click(); await ver("Auge no te avisará."); assert.equal(await hora(), null); await p.goBack();
  });
  await paso("puede pedir la eliminación de sus datos desde la app", async () => {
    await b("Privacidad y eliminación de datos").click(); await p.getByRole("radio", { name: /Eliminar|Borrar|Supr/i }).click(); await foto("app-privacidad"); await b("Enviar solicitud").click(); await ver("Solicitud enviada");
    assert.equal((await sql("select tipo from solicitudes_privacidad where paciente_id = $1", [ficha.id]))[0].tipo, "supresion"); await p.goBack();
  });
  await paso("añade a otra persona: cada una con sus ejercicios, su progreso y su Auge", async () => {
    await b("Añadir a otra persona").click(); await b(/^Añadir$/).click(); await ver("Solo puedes añadir a alguien que esté a tu cargo"); assert.equal((await sql("select count(*)::int n from pacientes where correo = $1", [correo]))[0].n, 1);
    await campo("Nombre").fill("Leo"); await campo("Apellidos").fill("Ejemplo Prueba"); for (const x of [/^Soy su madre/, /^Consiento/]) await p.getByRole("checkbox", { name: x }).filter({ visible: true }).click(); await foto("app-persona-nueva"); await b(/^Añadir$/).click();
    await ver("Hola, Leo"); await ver("Tu plan está en camino"); await p.getByRole("img", { name: "Auge, tu mascota: medio dormida" }).filter({ visible: true }).first().waitFor(); await foto("app-dos-personas");
    const [leo] = await sql("select * from pacientes where correo = $1 and nombre = 'Leo'", [correo]), [{ id: video }] = await sql("select id from videos where titulo = 'Seguimiento circular'"); assert.notEqual(leo.numero, ficha.numero);
    { const { error } = await pro.c.rpc("atender_paciente", { p_paciente: leo.id }); if (error) throw error; }
    { const { error } = await pro.c.rpc("guardar_tratamiento", { p: tratamiento(leo.id, { titulo: "Plan de Leo", fecha_inicio: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }), ejercicios: [ejercicio({ titulo: "Giros lentos", video_id: video })] }) }); if (error) throw error; }
    await volver(); await ver("Plan de Leo"); assert.equal(await aLaVista("Convergencia, fase 1"), 0);
    await b(/^Tienes ejercicios pendientes/).click(); assert.equal(await aLaVista("Lectura en voz alta"), 0); await b(/^Giros lentos/).click(); await b("Marcar como completado").click(); await ver("Has terminado por hoy"); await ver(/Auge ha crecido y se despierta/); await b("Ir al inicio").click();
    assert.deepEqual(await sql("select r.paciente_id p from realizaciones r join ejercicios e on e.id = r.ejercicio_id where e.titulo = 'Giros lentos' and e.paciente_id = $1", [leo.id]), [{ p: leo.id }]);
    // De vuelta a Irene: su plan y su Auge siguen como estaban.
    await p.getByRole("radio", { name: "Irene María" }).and(p.locator(":not([inert] *)")).filter({ visible: true }).click(); await ver("Hola, Irene María"); await enPantalla("Convergencia, fase 1").first().waitFor(); assert.equal(await aLaVista("Plan de Leo"), 0); await p.getByRole("img", { name: /^Auge, tu mascota: .*gorra, color mar$/ }).filter({ visible: true }).first().waitFor();
    await pestana("Perfil"); await b("Privacidad y eliminación de datos").click(); await ver("los datos de Irene María"); await p.goBack();
  });
  await paso("cambia la contraseña, cierra sesión y la recupera con un código", async () => {
    await b("Cambiar contraseña").click(); await campo("Contraseña actual").fill("no-es-esta-123"); await campo("Contraseña nueva").fill("otra-clave-larga-77"); await b("Cambiar contraseña").click(); await ver("No es correcta");
    await campo("Contraseña actual").fill(CLAVE); await b("Cambiar contraseña").click(); await ver("Contraseña cambiada"); await p.goBack();
    await b("Cerrar sesión").click(); await ver(/Tu terapia visual,\s*en casa/); await b("Iniciar sesión").click(); await foto("app-entrar"); await campo("Contraseña").fill("visible-123"); await b("Mostrar contraseña").click(); assert.notEqual(await campo("Contraseña").getAttribute("type"), "password"); await b("Ocultar contraseña").click(); assert.equal(await campo("Contraseña").getAttribute("type"), "password");
    await campo("Correo electrónico").fill(correo); await campo("Contraseña").fill(CLAVE); await b("Entrar").click(); await ver("no son correctos");
    await b("He olvidado la contraseña").click(); await b("Enviar código").waitFor(); await campo("Correo electrónico").fill(correo); await b("Enviar código").click(); await campo("Código de 6 cifras").waitFor();
    await campo("Código de 6 cifras").fill(await codigoCorreo(correo, "contraseña")); await campo("Contraseña nueva").fill("tercera-clave-larga-88"); await b("Cambiar y entrar").click(); await ver("Hola, Irene María");
  });
  await paso("si la clínica pausa el plan, la app lo refleja", async () => {
    const { error } = await pro.c.from("tratamientos").update({ estado: "pausado" }).eq("id", ficha.plan); assert.equal(error, null);
    await volver(); await ver("Tu plan está en pausa");
    await pestana("Perfil"); await b("Cerrar sesión").click();
  });
  await paso("una cuenta del equipo no entra en la app de pacientes", async () => {
    await b("Iniciar sesión").click(); await campo("Correo electrónico").fill(demo.diego.correo); await campo("Contraseña").fill(demo.clave); await b("Entrar").click(); await ver("área de profesionales");
  });
  await paso("paciente con historial", async () => {
    await campo("Correo electrónico").fill(demo.paciente); await campo("Contraseña").fill(demo.clave); await b("Entrar").click(); await ver("Hola, Lucía"); await foto("app-inicio");
    await pestana("Progreso"); await ver("Historial"); await foto("app-progreso");
    for (const w of [320, 768]) { await p.setViewportSize({ width: w, height: 700 }); for (const t of ["Inicio", "Ejercicios", "Progreso", "Clínica", "Perfil"]) { await pestana(t); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${t} ${w}`); } }
  });
  const graves = problemas.filter((x) => !/status of 4\d\d|ERR_FAILED/.test(x)); assert.deepEqual(graves, []); console.log("Sin errores de consola");
} catch (e) { await foto("fallo").catch(() => {}); console.error(p.url(), problemas.slice(-5)); throw e; } finally { await nav.close(); servidor.close(); await bd.end(); }
