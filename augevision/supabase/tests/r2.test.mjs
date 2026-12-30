// Vídeos en Cloudflare R2, contra el simulador oficial. Se lanza con `npm run test:r2`.
import { randomUUID } from "node:crypto";
import { beforeAll, expect, test } from "vitest";
import { cliente, ejercicio, nuevoPaciente, nuevoPersonal, sql, tratamiento } from "../../scripts/lib/local.mjs";

let pro, otro, ana, bruno;
beforeAll(async () => {
  [pro, otro, ana, bruno] = await Promise.all([nuevoPersonal(), nuevoPersonal(), nuevoPaciente(), nuevoPaciente()]);
  await pro.c.rpc("atender_paciente", { p_paciente: ana.ficha.id });
});
const mp4 = (n = 5000) => { const b = Buffer.alloc(n); b.writeUInt32BE(24, 0); b.write("ftypisom", 4); return b; };
const poner = (url, cuerpo, h = {}) => fetch(url, { method: "PUT", body: cuerpo, headers: { "content-type": "video/mp4", "if-none-match": "*", ...h } });
const rpc = async (quien, f, p) => (await quien.c.rpc(f, p)).data;
const firmar = (metodo, ruta, s = 60) => sql("select privado.firmar_r2($1, $2, $3) u", [metodo, ruta, s]).then((r) => r[0].u);
const existe = async (ruta) => (await fetch(await firmar("GET", ruta))).status === 200;
async function reservar(tamano) {
  const id = randomUUID(), ruta = `${id}.mp4`;
  const { data, error } = await pro.c.from("videos").insert({ id, titulo: "Vídeo", ruta, tipo_mime: "video/mp4", tamano_bytes: tamano }).select("almacen").single();
  if (error) throw error;
  expect(data.almacen).toBe("r2");
  return { id, ruta, url: await rpc(pro, "enlace_subir_video", { p_id: id }) };
}
async function subir(contenido = mp4()) { const v = await reservar(contenido.length); expect((await poner(v.url, contenido)).status).toBe(200); return v; }
const validar = (quien, id) => quien.c.functions.invoke("validar-video", { body: { id } });

test("solo ve el vídeo quien lo tiene en un plan activo", async () => {
  const contenido = mp4(), v = await subir(contenido), ver = (q) => rpc(q, "enlace_video", { p_ruta: v.ruta });
  expect(await ver(ana)).toBeNull();
  expect((await validar(pro, v.id)).data).toEqual({ estado: "listo" });
  expect(await ver(ana)).toBeNull();
  const { data: t, error } = await pro.c.rpc("guardar_tratamiento", { p: tratamiento(ana.ficha.id, { ejercicios: [ejercicio({ video_id: v.id })] }) });
  expect(error).toBeNull();
  const r = await fetch(await ver(ana)); expect(r.status).toBe(200); expect(Buffer.from(await r.arrayBuffer()).equals(contenido)).toBe(true);
  const trozo = await fetch(await ver(ana), { headers: { range: "bytes=0-99" } }); expect(trozo.status).toBe(206); expect((await trozo.arrayBuffer()).byteLength).toBe(100);
  expect(await ver(bruno)).toBeNull();
  expect((await cliente().rpc("enlace_video", { p_ruta: v.ruta })).error).not.toBeNull();
  await pro.c.from("tratamientos").update({ estado: "finalizado" }).eq("id", t);
  expect(await ver(ana)).toBeNull();
});

test("un enlace no sirve para otro vídeo, otra operación, más tiempo ni la lista", async () => {
  const [a, b] = [await subir(), await subir()], url = await rpc(pro, "enlace_video", { p_ruta: a.ruta });
  expect((await fetch(url)).status).toBe(200);
  expect((await fetch(url.replace(a.ruta, b.ruta))).status).toBe(403);
  expect((await fetch(url.replace("X-Amz-Expires=1800", "X-Amz-Expires=604800"))).status).toBe(403);
  expect((await fetch(url, { method: "DELETE" })).status).toBe(403);
  expect((await poner(url, mp4())).status).toBe(403);
  expect((await fetch(url.replace(`/${a.ruta}`, ""))).status).toBe(403);
  const pelada = url.split("?")[0];
  expect((await fetch(pelada)).ok).toBe(false); expect((await fetch(pelada.replace(`/${a.ruta}`, ""))).ok).toBe(false);
});

test("el enlace caduca", async () => {
  const v = await subir(), url = await firmar("GET", v.ruta, 1);
  await new Promise((r) => setTimeout(r, 2500));
  expect((await fetch(url)).status).toBe(403);
});

test("un ejecutable disfrazado y un tamaño que no cuadra se rechazan y se borran", async () => {
  const falso = await subir(Buffer.concat([Buffer.from("MZ<script>alert(1)</script>"), Buffer.alloc(4000)]));
  const corto = await reservar(9000); expect((await poner(corto.url, mp4(5000))).status).toBe(200);
  for (const v of [falso, corto]) {
    expect(await existe(v.ruta)).toBe(true);
    expect((await validar(pro, v.id)).error).not.toBeNull();
    expect((await sql("select estado from videos where id = $1", [v.id]))[0].estado).toBe("rechazado");
    expect(await existe(v.ruta)).toBe(false);
  }
});

test("solo sube quien reservó, una vez y con el tipo declarado", async () => {
  const v = await reservar(5000);
  expect(await rpc(otro, "enlace_subir_video", { p_id: v.id })).toBeNull();
  expect((await ana.c.rpc("enlace_subir_video", { p_id: v.id })).error).not.toBeNull();
  expect((await poner(v.url, mp4(), { "content-type": "text/html" })).status).toBe(403);
  expect((await fetch(v.url, { method: "PUT", body: mp4(), headers: { "content-type": "video/mp4" } })).ok).toBe(false);
  expect((await poner(v.url, mp4())).status).toBe(200);
  expect((await poner(v.url, mp4())).status).toBe(412);
  expect((await validar(ana, v.id)).error).not.toBeNull();
  expect((await validar(pro, v.id)).data).toEqual({ estado: "listo" });
  expect(await rpc(pro, "enlace_subir_video", { p_id: v.id })).toBeNull();
  expect((await poner(v.url, Buffer.alloc(5000))).status).toBe(412);
});

test("solo se borra lo que ya no está en la biblioteca", async () => {
  const v = await subir(), borrar = (q) => q.c.rpc("enlace_borrar_video", { p_ruta: v.ruta });
  await validar(pro, v.id);
  expect((await borrar(pro)).data).toBeNull();
  expect((await borrar(ana)).error).not.toBeNull();
  expect((await pro.c.from("videos").delete().eq("id", v.id)).error).toBeNull();
  expect((await borrar(ana)).error).not.toBeNull();
  expect((await fetch((await borrar(pro)).data, { method: "DELETE" })).status).toBe(204);
  expect(await existe(v.ruta)).toBe(false);
  expect((await pro.c.rpc("enlace_borrar_video", { p_ruta: "../otro.mp4" })).data).toBeNull();
});

test("nadie lee las claves ni firma por su cuenta", async () => {
  for (const q of [pro, ana]) {
    expect((await q.c.schema("privado").rpc("r2")).error).not.toBeNull();
    expect((await q.c.schema("vault").from("decrypted_secrets").select("*")).error).not.toBeNull();
  }
  for (const f of ["privado.r2()", "privado.firmar_r2(text, text, int, jsonb)"]) for (const r of ["anon", "authenticated"])
    expect(await sql("select has_function_privilege($1, $2, 'execute') p", [r, f])).toEqual([{ p: false }]);
  const [{ clave }] = await sql("select decrypted_secret::jsonb ->> 'clave' clave from vault.decrypted_secrets where name = 'av_r2'");
  expect((await reservar(5000)).url).not.toContain(clave);
});

// El último: apaga el interruptor.
test("con el interruptor apagado, lo nuevo va a Supabase y lo de R2 se sigue viendo", async () => {
  const v = await subir(); await validar(pro, v.id);
  await sql("select vault.update_secret(id, (decrypted_secret::jsonb || '{\"activo\": false}')::text) from vault.decrypted_secrets where name = 'av_r2'");
  const id = randomUUID();
  expect((await pro.c.from("videos").insert({ id, titulo: "Vídeo", ruta: `${id}.mp4`, tipo_mime: "video/mp4", tamano_bytes: 10 }).select("almacen").single()).data).toEqual({ almacen: "supabase" });
  expect(await rpc(pro, "enlace_subir_video", { p_id: id })).toBeNull();
  expect((await fetch(await rpc(pro, "enlace_video", { p_ruta: v.ruta }))).status).toBe(200);
});
