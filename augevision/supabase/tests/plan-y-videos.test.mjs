// Ciclo completo: tratamiento, realizaciones, avisos y vídeos privados.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { beforeAll, expect, test } from "vitest";
import { ejercicio, estado, nuevoPaciente, nuevoPersonal, sql, tratamiento } from "../../scripts/lib/local.mjs";

let pro, ana, bruno;
beforeAll(async () => {
  [pro, ana, bruno] = await Promise.all([nuevoPersonal(), nuevoPaciente(), nuevoPaciente()]);
  for (const p of [ana, bruno]) await pro.c.rpc("atender_paciente", { p_paciente: p.ficha.id });
});
const guardar = async (p) => { const r = await pro.c.rpc("guardar_tratamiento", { p }); if (r.error) throw r.error; return r.data; };
const avisos = (p) => sql("select tipo, enviado_en is not null enviado from privado.avisos where paciente_id = $1 order by id", [p.ficha.id]);

test("el borrador es invisible para el paciente hasta que se asigna", async () => {
  const p = await nuevoPaciente();
  await pro.c.rpc("atender_paciente", { p_paciente: p.ficha.id });
  const id = await guardar(tratamiento(p.ficha.id, { asignar: false }));
  expect((await p.c.from("tratamientos").select("id")).data).toEqual([]);
  expect((await p.c.from("ejercicios").select("id")).data).toEqual([]);
  expect(await avisos(p)).toEqual([]);
  await pro.c.from("tratamientos").update({ estado: "activo" }).eq("id", id);
  expect((await p.c.from("ejercicios").select("id")).data).toHaveLength(1);
  expect(await avisos(p)).toEqual([{ tipo: "tratamiento_nuevo", enviado: false }]);
});

test("completar un ejercicio es idempotente y respeta el límite diario", async () => {
  const t = await guardar(tratamiento(ana.ficha.id, { ejercicios: [ejercicio({ veces_dia: 2 })] }));
  const e = (await ana.c.from("ejercicios").select("id").eq("tratamiento_id", t).single()).data.id;
  const id = randomUUID();
  const hacer = (p_id) => ana.c.rpc("registrar_realizacion", { p_ejercicio: e, p_id });
  expect((await hacer(id)).data.id).toBe(id);
  expect((await hacer(id)).data.id).toBe(id);
  // Cuatro envíos simultáneos: solo cabe uno más.
  const r = await Promise.all([1, 2, 3, 4].map(() => hacer(randomUUID())));
  expect(r.filter((x) => !x.error)).toHaveLength(1);
  expect((await pro.c.from("realizaciones").select("id").eq("ejercicio_id", e)).data).toHaveLength(2);
  await pro.c.from("tratamientos").update({ estado: "pausado" }).eq("id", t);
  expect((await hacer(randomUUID())).error).not.toBeNull();
});

test("quitar un ejercicio conserva su historial, y un tratamiento finalizado no cambia", async () => {
  const t = await guardar(tratamiento(ana.ficha.id, { ejercicios: [ejercicio({ titulo: "A" }), ejercicio({ titulo: "B" })] }));
  const ej = (await pro.c.from("ejercicios").select("*").eq("tratamiento_id", t).order("orden")).data;
  await ana.c.rpc("registrar_realizacion", { p_ejercicio: ej[1].id, p_id: randomUUID() });
  await guardar(tratamiento(ana.ficha.id, { id: t, ejercicios: [ej[0]] }));
  expect((await pro.c.from("realizaciones").select("id").eq("ejercicio_id", ej[1].id)).data).toHaveLength(1);
  expect((await pro.c.from("ejercicios").select("titulo").eq("tratamiento_id", t).is("retirado_en", null)).data).toEqual([{ titulo: "A" }]);
  await pro.c.from("tratamientos").update({ estado: "finalizado" }).eq("id", t);
  expect((await pro.c.from("tratamientos").update({ estado: "activo" }).eq("id", t)).error).not.toBeNull();
  await expect(guardar(tratamiento(ana.ficha.id, { id: t, ejercicios: [ej[0]] }))).rejects.toBeTruthy();
});

test("los avisos push se agrupan, no llevan datos clínicos y limpian móviles dados de baja", async () => {
  const p = await nuevoPaciente();
  await pro.c.rpc("atender_paciente", { p_paciente: p.ficha.id });
  await sql("update privado.avisos set enviado_en = now() where enviado_en is null");
  const bueno = `ExponentPushToken[${randomUUID().replaceAll("-", "")}]`, baja = `ExponentPushToken[${randomUUID().replaceAll("-", "")}]`;
  for (const p_token of [bueno, baja]) expect((await p.c.rpc("registrar_dispositivo", { p_token, p_plataforma: "ios" })).error).toBeNull();
  expect((await p.c.rpc("registrar_dispositivo", { p_token: "https://malo.test", p_plataforma: "ios" })).error).not.toBeNull();
  const t = await guardar(tratamiento(p.ficha.id, { titulo: "AMBLIOPÍA SECRETA" }));
  await pro.c.from("tratamientos").update({ indicaciones: "uno" }).eq("id", t);
  expect(await avisos(p)).toEqual([{ tipo: "tratamiento_nuevo", enviado: false }]);

  const recibidos = [];
  const expo = createServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)).on("end", () => {
    const m = JSON.parse(b); recibidos.push(...m);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ data: m.map((x) => x.to === baja ? { status: "error", details: { error: "DeviceNotRegistered" } } : { status: "ok" }) }));
  }); }).listen(54999, "0.0.0.0");
  const secreto = readFileSync(new URL("../functions/.env", import.meta.url), "utf8").match(/AVISOS_SECRETO=(\w+)/)[1];
  const llamar = (s) => fetch(`${estado.FUNCTIONS_URL}/enviar-avisos`, { method: "POST", headers: { "x-avisos-secreto": s } });
  expect((await llamar("incorrecto")).status).toBe(401);
  const r = await llamar(secreto);
  expect(r.status).toBe(200);
  expo.close();
  expect(recibidos.map((m) => m.to).sort()).toEqual([bueno, baja].sort());
  expect(JSON.stringify(recibidos)).not.toMatch(/AMBLIOP|convergencia/i);
  expect(await avisos(p)).toEqual([{ tipo: "tratamiento_nuevo", enviado: true }]);
  expect((await p.c.from("dispositivos").select("token")).data).toEqual([{ token: bueno }]);
  await pro.c.from("tratamientos").update({ indicaciones: "dos" }).eq("id", t);
  await pro.c.from("tratamientos").update({ indicaciones: "tres" }).eq("id", t);
  expect((await avisos(p)).at(-1)).toEqual({ tipo: "tratamiento_modificado", enviado: false });
  expect(await avisos(p)).toHaveLength(2);
});

const mp4 = (n = 5000) => { const b = Buffer.alloc(n); b.writeUInt32BE(24, 0); b.write("ftypisom", 4); return b; };
async function subir(contenido, datos = {}) {
  const id = randomUUID(), ruta = `${id}.mp4`;
  const { error } = await pro.c.from("videos").insert({ id, titulo: "Vídeo", ruta, tipo_mime: "video/mp4", tamano_bytes: contenido.length, ...datos });
  if (error) throw error;
  const { data, error: e } = await pro.c.storage.from("videos").createSignedUploadUrl(ruta);
  if (e) throw e;
  const r = await pro.c.storage.from("videos").uploadToSignedUrl(ruta, data.token, contenido, { contentType: "video/mp4" });
  if (r.error) throw r.error;
  return { id, ruta };
}
const validar = (quien, id) => quien.c.functions.invoke("validar-video", { body: { id } });
const estadoVideo = async (id) => (await sql("select estado from videos where id = $1", [id]))[0]?.estado;

test("un ejecutable disfrazado de vídeo se rechaza y se borra", async () => {
  const v = await subir(Buffer.concat([Buffer.from("MZ<script>alert(1)</script>"), Buffer.alloc(4000)]));
  expect((await validar(pro, v.id)).error).not.toBeNull();
  expect(await estadoVideo(v.id)).toBe("rechazado");
  expect(await sql("select 1 from storage.objects where name = $1", [v.ruta])).toEqual([]);
});

test("el estado del vídeo no se puede forzar desde la API", async () => {
  const v = await subir(mp4());
  expect((await pro.c.from("videos").update({ estado: "listo" }).eq("id", v.id)).error).not.toBeNull();
  expect((await validar(ana, v.id)).error).not.toBeNull();
  await expect(guardar(tratamiento(ana.ficha.id, { ejercicios: [ejercicio({ video_id: v.id })] }))).rejects.toBeTruthy();
});

test("solo accede al vídeo quien lo tiene en un plan activo", async () => {
  const v = await subir(mp4());
  expect((await validar(pro, v.id)).data).toEqual({ estado: "listo" });
  const t = await guardar(tratamiento(ana.ficha.id, { ejercicios: [ejercicio({ video_id: v.id })] }));
  const firmar = (q) => q.c.storage.from("videos").createSignedUrl(v.ruta, 60);
  const url = (await firmar(ana)).data.signedUrl;
  expect((await fetch(url)).status).toBe(200);
  expect((await fetch(url.replace(/token=.*/, "token=falso"))).ok).toBe(false);
  expect((await fetch(`${estado.API_URL}/storage/v1/object/public/videos/${v.ruta}`)).ok).toBe(false);
  expect((await firmar(bruno)).error).not.toBeNull();
  expect((await bruno.c.storage.from("videos").list()).data).toEqual([]);
  expect((await bruno.c.from("videos").select("*")).data).toEqual([]);
  expect((await ana.c.storage.from("videos").upload(`${randomUUID()}.mp4`, mp4(), { contentType: "video/mp4" })).error).not.toBeNull();
  expect((await pro.c.from("videos").delete().eq("id", v.id)).error).not.toBeNull(); // en uso
  await pro.c.from("tratamientos").update({ estado: "finalizado" }).eq("id", t);
  expect((await firmar(ana)).error).not.toBeNull();
});

test("sin Cloudflare configurado, los vídeos siguen en Supabase y nadie elige el almacén", async () => {
  const v = await subir(mp4());
  expect((await pro.c.from("videos").select("almacen").eq("id", v.id).single()).data).toEqual({ almacen: "supabase" });
  expect(await pro.c.rpc("enlace_video", { p_ruta: v.ruta })).toMatchObject({ data: null, error: null });
  expect(await pro.c.rpc("enlace_subir_video", { p_id: v.id })).toMatchObject({ data: null, error: null });
  expect(await pro.c.rpc("enlace_borrar_video", { p_ruta: v.ruta })).toMatchObject({ data: null, error: null });
  expect((await pro.c.from("videos").update({ almacen: "r2" }).eq("id", v.id)).error).not.toBeNull();
  const id = randomUUID();
  expect((await pro.c.from("videos").insert({ id, titulo: "x", ruta: `${id}.mp4`, tipo_mime: "video/mp4", tamano_bytes: 10, almacen: "r2" })).error).not.toBeNull();
});

test("no se aceptan otros tipos de archivo ni rutas ajenas", async () => {
  expect((await pro.c.from("videos").insert({ titulo: "x", ruta: "../otro.mp4", tipo_mime: "video/mp4", tamano_bytes: 10 })).error).not.toBeNull();
  expect((await pro.c.from("videos").insert({ titulo: "x", ruta: `${randomUUID()}.mp4`, tipo_mime: "text/html", tamano_bytes: 10 })).error).not.toBeNull();
  expect((await pro.c.storage.from("videos").upload(`${randomUUID()}.mp4`, mp4(), { contentType: "video/mp4" })).error).not.toBeNull();
});

test("las pausas quedan registradas y nadie las falsea", async () => {
  const t = await guardar(tratamiento(ana.ficha.id));
  const leer = async () => (await pro.c.from("tratamientos").select("pausas, fecha_fin").eq("id", t).single()).data;
  await pro.c.from("tratamientos").update({ pausas: [{ desde: "2020-01-01", hasta: null }] }).eq("id", t);
  expect((await leer()).pausas).toEqual([]);
  await pro.c.from("tratamientos").update({ estado: "pausado" }).eq("id", t);
  expect((await leer()).pausas).toMatchObject([{ hasta: null }]);
  await pro.c.from("tratamientos").update({ estado: "activo" }).eq("id", t);
  expect((await leer()).pausas[0].hasta).toMatch(/^\d{4}-/);
  await pro.c.from("tratamientos").update({ estado: "finalizado" }).eq("id", t);
  expect((await leer()).fecha_fin).not.toBeNull();
});
