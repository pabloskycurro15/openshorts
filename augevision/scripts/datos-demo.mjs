// Carga personas FICTICIAS en el Supabase local para ver las dos aplicaciones con contenido.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { bd, CLAVE, esperarCorreo, nuevoPaciente, nuevoPersonal, sql } from "./lib/local.mjs";

if ((await sql("select 1 from personal where correo = 'marta@ejemplo.test'")).length) { console.log("Los datos de demostración ya están cargados."); process.exit(0); }
await esperarCorreo();
mkdirSync(".salida", { recursive: true });
const marta = await nuevoPersonal("administrador", { nombre: "Marta", apellidos: "Olmedo Ríos" }, "marta@ejemplo.test");
const diego = await nuevoPersonal("profesional", { nombre: "Diego", apellidos: "Santacruz Peña" }, "diego@ejemplo.test");
const must = ({ data, error }) => { if (error) throw error; return data; };

const cat = new Map(must(await marta.c.from("categorias").select("id, nombre")).map((c) => [c.nombre, c.id]));
// Vídeos de muestra: un estímulo en movimiento sobre fondo liso.
const V = [["Seguimiento horizontal", "Motricidad ocular", "Sigue el punto con los ojos sin mover la cabeza.", "(W-w)/2+(W-w)/2.4*sin(t*1.6)", "(H-h)/2"],
  ["Seguimiento circular", "Motricidad ocular", "Acompaña el punto en círculos amplios y lentos.", "(W-w)/2+220*cos(t*1.3)", "(H-h)/2+220*sin(t*1.3)"],
  ["Cambio de enfoque cerca y lejos", "Acomodación", "Alterna la mirada entre un objeto cercano y otro lejano.", "(W-w)/2", "(H-h)/2+240*sin(t*0.9)"],
  ["Acercamiento de lápiz", "Vergencias", "Mantén una sola imagen mientras el lápiz se acerca a la nariz.", "(W-w)/2+60*sin(t*3)", "(H-h)/2"],
  ["Sacádicos entre dos puntos", "Motricidad ocular", "Salta con la mirada de un punto al otro al ritmo marcado.", "if(lt(mod(t,2),1),W*0.15,W*0.8)", "(H-h)/2"],
  ["Periferia con fijación central", "Visión periférica", "Mira al centro y nombra lo que aparece a los lados.", "W*0.1+W*0.75*mod(floor(t),2)", "H*0.2+H*0.5*mod(floor(t/2),2)"]];
const video = new Map();
for (const [titulo, categoria, descripcion, x, y] of V) {
  const f = `.salida/${randomUUID()}.mp4`, dur = 24;
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=0x17394A:s=1280x720:r=30:d=${dur}`, "-f", "lavfi", "-i", `color=c=0x000000@0:s=90x90:r=30:d=${dur},format=rgba,geq=r=240:g=205:b=236:a='if(lte(hypot(X-45,Y-45),44),255,0)'`,
    "-filter_complex", `[0][1]overlay=x='${x}':y='${y}'`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", f]);
  const b = readFileSync(f), id = randomUUID(), ruta = `${id}.mp4`;
  must(await marta.c.from("videos").insert({ id, titulo, descripcion, ruta, tipo_mime: "video/mp4", tamano_bytes: b.length, duracion_s: dur, categoria_id: cat.get(categoria) }));
  const { token } = must(await marta.c.storage.from("videos").createSignedUploadUrl(ruta));
  must(await marta.c.storage.from("videos").uploadToSignedUrl(ruta, token, b, { contentType: "video/mp4" }));
  must(await marta.c.functions.invoke("validar-video", { body: { id } }));
  video.set(titulo, id);
}
const ej = (titulo, x = {}) => ({ titulo, video_id: video.get(titulo) ?? null, descripcion: V.find((v) => v[0] === titulo)?.[2] ?? "", duracion_min: 5, repeticiones: 10, dias_semana: [1, 2, 3, 4, 5, 6, 7], veces_dia: 1,
  instrucciones: "Siéntate con la espalda recta y la pantalla a la altura de los ojos.\nMantén la cabeza quieta y mueve solo los ojos.\nSi ves doble o te mareas, para y descansa un minuto.", indicaciones: "", ...x });
const PLANES = [
  ["Convergencia, fase 1", [ej("Acercamiento de lápiz", { indicaciones: "Empieza a 40 cm. Si se desdobla la imagen, aleja el lápiz un poco." }), ej("Cambio de enfoque cerca y lejos", { duracion_min: 4 }), ej("Seguimiento horizontal", { duracion_min: 3, veces_dia: 2, repeticiones: 1 })]],
  ["Motricidad ocular", [ej("Seguimiento circular"), ej("Sacádicos entre dos puntos", { repeticiones: 20 })]],
  ["Atención periférica", [ej("Periferia con fijación central"), ej("Seguimiento horizontal", { dias_semana: [1, 3, 5] })]]];
const GENTE = [["Lucía", "Ferrán Oteiza", 0, 0.93, marta], ["Hugo", "Palacín Mora", 1, 0.82, marta], ["Carmen", "Duarte Vidal", 2, 0.34, marta], ["Iván", "Robledo Sanz", 0, 0.7, marta],
  ["Noa", "Quiroga Leal", 1, 0, marta], ["Tomás", "Arce Benítez", 2, 0.96, marta], ["Elena", "Zubiri Cano", 0, 0.52, diego], ["Martín", "Losada Rey", null, 0, null], ["Aitana", "Berrocal Díaz", null, 0, null]];
let azar = 11; const r = () => (azar = (azar * 16807) % 2147483647) / 2147483647;
const personas = await Promise.all(GENTE.map(([nombre, apellidos], i) => nuevoPaciente({ nombre, apellidos, titular: i === 4 ? "representante" : "adulto" }, `${nombre.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()}@ejemplo.test`)));
for (const [i, [, , plan, constancia, pro]] of GENTE.entries()) {
  const p = personas[i].ficha;
  if (plan === null) continue;
  must(await pro.c.rpc("atender_paciente", { p_paciente: p.id }));
  const inicio = new Date(Date.now() - 24 * 864e5).toISOString().slice(0, 10);
  const t = must(await pro.c.rpc("guardar_tratamiento", { p: { paciente_id: p.id, titulo: PLANES[plan][0], ejercicios: PLANES[plan][1], fecha_inicio: inicio, asignar: true,
    indicaciones: "Haz los ejercicios con buena luz y sin prisa. Es mejor poco cada día que mucho un solo día.", observaciones: "Dato ficticio: revisar en la próxima visita." } }));
  // El historial de la demo se fecha hacia atrás directamente en la base de datos local.
  await sql("update pacientes set nombre = nombre where id = $1", [p.id]);
  await sql("update ejercicios set desde = $2 where tratamiento_id = $1", [t, inicio]);
  for (const e of await sql("select id, dias_semana, veces_dia from ejercicios where tratamiento_id = $1", [t])) for (let d = 24; d >= (i === 0 ? 1 : 0); d--) {
    const f = new Date(Date.now() - d * 864e5), dia = ((f.getUTCDay() + 6) % 7) + 1;
    if (!e.dias_semana.includes(dia)) continue;
    for (let v = 0; v < e.veces_dia; v++) if (r() < constancia) {
      f.setUTCHours(d ? 16 : Math.max(0, new Date().getUTCHours() - 1), Math.floor(r() * 60));
      await sql("insert into realizaciones (id, ejercicio_id, paciente_id, fecha, completado_en) values ($1,$2,$3,($4::timestamptz at time zone 'Europe/Madrid')::date,$4)", [randomUUID(), e.id, p.id, f.toISOString()]);
    }
  }
}
// Cuestionarios y citas ficticios
const TEST = async (p, slug, n) => { const [{ id, cuerpo }] = await sql("select id, cuerpo from contenidos where seccion = 'cuestionarios' and slug = $1", [slug]); const o = cuerpo.split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2)); must(await p.c.rpc("registrar_cuestionario", { p_contenido: id, p_marcados: o.filter((_, i) => i % 2 === 0).slice(0, n) })); };
await Promise.all([TEST(personas[0], "signos-visuales", 5), TEST(personas[1], "postura", 3), TEST(personas[7], "traumatismo", 4)]);
const CITA = async (p, motivo, franja, comentario = "") => must(await p.c.from("solicitudes_cita").insert({ paciente_id: p.ficha.id, motivo, franja, telefono: "600 000 000", comentario }).select("id").single()).id;
await CITA(personas[7], "examen", "tarde", "Me cuesta enfocar al leer en el ordenador."); await CITA(personas[8], "procesamiento", "manana");
{ const id = await CITA(personas[0], "revision", "tarde"), d = new Date(Date.now() + 6 * 864e5); d.setUTCDate(d.getUTCDate() + (d.getUTCDay() === 0 ? 1 : d.getUTCDay() === 6 ? 2 : 0)); d.setUTCHours(16, 30, 0, 0);
  must(await marta.c.rpc("responder_cita", { p_id: id, p_confirmar: true, p_cuando: d.toISOString(), p_respuesta: "Trae tus gafas de cerca." })); }
must(await personas[5].c.from("solicitudes_privacidad").insert({ paciente_id: personas[5].ficha.id, tipo: "portabilidad", detalle: "Me gustaría recibir mi historial de ejercicios." }));
await sql("update privado.avisos set enviado_en = now() where enviado_en is null");
writeFileSync(".salida/demo.json", JSON.stringify({ clave: CLAVE, marta: { correo: marta.correo, secreto: marta.secreto }, diego: { correo: diego.correo, secreto: diego.secreto }, paciente: "lucia@ejemplo.test" }, null, 2));
await bd.end();
console.log("Datos ficticios cargados. Cuentas y secretos TOTP locales en .salida/demo.json");
