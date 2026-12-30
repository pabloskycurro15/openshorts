// Varias personas en una cuenta, premios de Auge y hora del recordatorio.
import { randomUUID } from "node:crypto";
import { beforeAll, expect, test } from "vitest";
import { LISTA_PREMIOS } from "../../packages/core/src/premios.ts";
import { fechaClinica, sumarDias } from "../../packages/core/src/calendario.ts";
import { bd, cliente, estado, nuevoPaciente, nuevoPersonal, sql, tratamiento } from "../../scripts/lib/local.mjs";

const anadir = async (q, nombre, x = {}) => q.c.rpc("anadir_persona", { p_nombre: nombre, p_apellidos: "Ficticia", p_version: "demo-1", ...x });
const hija = async (q, nombre) => { const r = await anadir(q, nombre); if (r.error) throw r.error; return r.data; };
const conPlan = async (paciente) => { await pro.c.rpc("atender_paciente", { p_paciente: paciente }); const r = await pro.c.rpc("guardar_tratamiento", { p: tratamiento(paciente) }); if (r.error) throw r.error; return (await sql("select id from ejercicios where tratamiento_id = $1", [r.data]))[0].id; };
/** Días completos en el pasado, sin disparadores y solo en esta conexión. */
async function completar(paciente, ejercicio_id, dias) {
  const con = await bd.connect();
  // El ejercicio se crea hoy: se adelanta para que esos días le tocaran.
  try { await con.query("set session_replication_role = replica"); await con.query("update public.ejercicios set desde = '2026-01-01' where id = $1", [ejercicio_id]); for (let i = 1; i <= dias; i++) await con.query("insert into public.realizaciones (id, ejercicio_id, paciente_id, fecha, completado_en) values ($1,$2,$3,$4,now())", [randomUUID(), ejercicio_id, paciente, sumarDias(fechaClinica(), -i)]); }
  finally { await con.query("reset session_replication_role"); con.release(); }
}
let ana, bruno, pro, admin, leo, ejAna, ejLeo;
beforeAll(async () => {
  [ana, bruno, pro, admin] = await Promise.all([nuevoPaciente({ nombre: "Ana", titular: "representante" }), nuevoPaciente({ nombre: "Bruno" }), nuevoPersonal(), nuevoPersonal("administrador")]);
  leo = await hija(ana, "  Leo ");
  ejAna = await conPlan(ana.ficha.id); ejLeo = await conPlan(leo);
});

test("cada persona añadida tiene su ficha, su número y sus consentimientos", async () => {
  const { data } = await ana.c.from("pacientes").select("*").order("creado_en");
  expect(data.map((p) => [p.nombre, p.correo])).toEqual([["Ana", ana.correo], ["Leo", ana.correo]]);
  expect(data[1].numero).toMatch(/^AV-\d{4,}$/); expect(data[1].numero).not.toBe(data[0].numero);
  expect((await ana.c.from("consentimientos").select("tipo, valor").eq("paciente_id", leo).order("id")).data).toEqual([
    { tipo: "privacidad", valor: null }, { tipo: "tratamiento_datos_salud", valor: null }, { tipo: "declaracion_titular", valor: "representante" }]);
  expect((await admin.c.from("auditoria").select("accion, actor").eq("entidad", "pacientes").eq("paciente_id", leo)).data).toContainEqual({ accion: "crear", actor: "paciente" });
});
test("una familia no ve ni toca nada de otra", async () => {
  const mio = await hija(bruno, "Bea");
  expect((await bruno.c.from("pacientes").select("id")).data.map((x) => x.id).sort()).toEqual([bruno.ficha.id, mio].sort());
  await ana.c.rpc("registrar_realizacion", { p_ejercicio: ejLeo, p_id: randomUUID() });
  for (const t of ["tratamientos", "ejercicios", "realizaciones", "consentimientos", "solicitudes_privacidad", "cuestionarios", "solicitudes_cita"])
    expect((await bruno.c.from(t).select("*").in("paciente_id", [leo, ana.ficha.id])).data, t).toEqual([]);
  expect((await bruno.c.rpc("registrar_realizacion", { p_ejercicio: ejLeo, p_id: randomUUID() })).error).not.toBeNull();
  for (const [f, x] of [["dias_completos", {}], ["elegir_premio", { p_tipo: "accesorio" }]]) expect((await bruno.c.rpc(f, { p_paciente: leo, ...x })).error?.code, f).toBe("42501");
  expect((await bruno.c.from("solicitudes_privacidad").insert({ paciente_id: leo, tipo: "supresion" })).error).not.toBeNull();
  await bruno.c.from("pacientes").update({ nombre: "Intruso", recordatorio: "03:00" }).eq("id", leo);
  expect(await sql("select nombre, recordatorio from pacientes where id = $1", [leo])).toEqual([{ nombre: "Leo", recordatorio: null }]);
});
test("lo que hace cada hermano se apunta en su ficha", async () => {
  const id = randomUUID(), r = await ana.c.rpc("registrar_realizacion", { p_ejercicio: ejAna, p_id: id });
  expect(r.data.paciente_id).toBe(ana.ficha.id);
  // El mismo identificador no sirve para apuntárselo a otra persona de la cuenta.
  expect((await ana.c.rpc("registrar_realizacion", { p_ejercicio: ejLeo, p_id: id })).error).not.toBeNull();
  expect((await ana.c.from("realizaciones").select("paciente_id").eq("ejercicio_id", ejLeo)).data).toEqual([{ paciente_id: leo }]);
  // La app pide el historial colgado de cada ejercicio: tampoco así se cuela nada de otra familia.
  const { data } = await ana.c.from("ejercicios").select("id, paciente_id, realizaciones(id)");
  expect(data.map((e) => e.id).sort()).toEqual([ejAna, ejLeo].sort());
});
test("un cuestionario dice siempre de quién es", async () => {
  const [{ id: q }] = await sql("select id from contenidos where seccion = 'cuestionarios' and publicado limit 1"), p = { p_contenido: q, p_marcados: [] };
  expect((await ana.c.rpc("registrar_cuestionario", p)).error?.code).toBe("22023");
  const { data: id } = await ana.c.rpc("registrar_cuestionario", { ...p, p_paciente: leo });
  expect(await sql("select paciente_id, origen, creado_por from cuestionarios where id = $1", [id])).toEqual([{ paciente_id: leo, origen: "paciente", creado_por: null }]);
  expect((await ana.c.rpc("registrar_cuestionario", { ...p, p_paciente: bruno.ficha.id })).error?.code).toBe("42501");
});
test("solo una cuenta de paciente añade personas, con sus datos, y hasta seis", async () => {
  const x = await nuevoPaciente();
  for (const malo of [{ p_nombre: " " }, { p_apellidos: "" }, { p_version: " " }, { p_nombre: "x".repeat(81) }]) expect((await anadir(x, "Eva", malo)).error, JSON.stringify(malo)).not.toBeNull();
  expect((await anadir(pro, "Eva")).error?.code).toBe("42501");
  expect((await cliente().rpc("anadir_persona", { p_nombre: "Eva", p_apellidos: "F", p_version: "v" })).error).not.toBeNull();
  // Nueve a la vez: el límite no se salta con peticiones simultáneas.
  const r = await Promise.all(Array.from({ length: 9 }, (_, i) => anadir(x, `Eva ${i}`)));
  expect(r.filter((y) => !y.error)).toHaveLength(5);
  expect((await x.c.from("pacientes").select("id")).data).toHaveLength(6);
});
test("cerrar la ficha de un hermano no deja fuera a los demás; cerrar la última borra la cuenta", async () => {
  const x = await nuevoPaciente(), dos = await hija(x, "Dos"), tres = await hija(x, "Tres"), cuenta = () => sql("select 1 from auth.users where id = $1", [x.uid]);
  await conPlan(dos);
  expect((await admin.c.rpc("cerrar_cuenta_paciente", { p_paciente: dos })).data).toBe("bloqueada");
  expect((await x.c.from("pacientes").select("id")).data.map((p) => p.id).sort()).toEqual([x.ficha.id, tres].sort());
  expect((await x.c.from("tratamientos").select("id")).data).toEqual([]);
  expect((await sql("select usuario_id from pacientes where id = $1", [dos]))[0].usuario_id).toBeNull();
  expect(await cuenta()).toHaveLength(1);
  // Las dos que quedan, a la vez: no puede sobrar una cuenta sin fichas.
  const r = await Promise.all([x.ficha.id, tres].map((p) => admin.c.rpc("cerrar_cuenta_paciente", { p_paciente: p })));
  expect(r.map((y) => y.data)).toEqual(["eliminada", "eliminada"]);
  expect(await cuenta()).toEqual([]);
});
test("los avisos de cada persona llegan al móvil de la cuenta y se apagan por separado", async () => {
  const x = await nuevoPaciente(), dos = await hija(x, "Dos"), token = `ExponentPushToken[${randomUUID()}]`;
  expect((await x.c.rpc("registrar_dispositivo", { p_token: token, p_plataforma: "ios" })).error).toBeNull();
  await x.c.from("pacientes").update({ notificaciones: false }).eq("id", dos);
  const de = (p) => sql("select coalesce(array_agg(d.token), '{}') t from pacientes p join dispositivos d on d.usuario_id = p.usuario_id where p.id = $1 and p.notificaciones", [p]);
  expect((await de(x.ficha.id))[0].t).toEqual([token]);
  expect((await de(dos))[0].t).toEqual([]);
});

test("la lista de premios es la misma en la base y en la app", async () => {
  expect(await sql("select id, tipo, dias from privado.premios order by dias")).toEqual(LISTA_PREMIOS.map(({ id, tipo, dias }) => ({ id, tipo, dias })));
});
test("un premio solo se pone si se ha ganado, y no se puede escribir a mano", async () => {
  const x = await nuevoPaciente(), id = x.ficha.id, e = await conPlan(id), poner = (p_tipo, p_premio) => x.c.rpc("elegir_premio", { p_paciente: id, p_tipo, p_premio });
  const lleva = async () => (await x.c.from("pacientes").select("auge_accesorio, auge_color").single()).data;
  for (const cambio of [{ auge_accesorio: "corona" }, { auge_color: "mar" }]) expect((await x.c.from("pacientes").update(cambio).eq("id", id)).error).not.toBeNull();
  expect((await poner("accesorio", "gorra")).error?.code).toBe("22023");
  await completar(id, e, 4);
  expect((await x.c.rpc("dias_completos", { p_paciente: id })).data).toBe(4);
  expect((await poner("accesorio", "pajarita")).error?.code).toBe("22023");
  for (const [t, p] of [["accesorio", "mar"], ["color", "otro"], ["numero", "gorra"], [null, null]]) expect((await poner(t, p)).error?.code, `${t} ${p}`).toBe("P0002");
  expect(await lleva()).toEqual({ auge_accesorio: null, auge_color: null });
  expect((await poner("accesorio", "gorra")).error).toBeNull();
  expect((await poner("color", "mar")).error).toBeNull();
  expect(await lleva()).toEqual({ auge_accesorio: "gorra", auge_color: "mar" });
  expect((await poner("accesorio", null)).error).toBeNull();
  expect(await lleva()).toEqual({ auge_accesorio: null, auge_color: "mar" });
});
test("el equipo no viste a Auge ni usa las funciones del paciente", async () => {
  expect((await pro.c.rpc("elegir_premio", { p_paciente: leo, p_tipo: "color" })).error?.code).toBe("42501");
  expect((await pro.c.rpc("dias_completos", { p_paciente: leo })).error?.code).toBe("42501");
});
test("la hora del recordatorio es de cada persona y solo admite horas", async () => {
  const poner = (recordatorio) => ana.c.from("pacientes").update({ recordatorio }).eq("id", leo);
  expect((await poner("18:30")).error).toBeNull();
  for (const malo of ["25:00", "tarde", "18:30:15"]) expect((await poner(malo)).error, malo).not.toBeNull();
  expect((await ana.c.from("pacientes").select("recordatorio").order("creado_en")).data).toEqual([{ recordatorio: null }, { recordatorio: "18:30:00" }]);
  expect((await poner(null)).error).toBeNull();
});

const inicio = async (q, p_desde = sumarDias(fechaClinica(), -62)) => { const { data, error } = await q.c.rpc("mi_inicio", { p_desde }, { get: true }); if (error) throw error; return data; };
const VACIO = { pacientes: [], tratamientos: [], ejercicios: [], videos: [], realizaciones: {}, cuestionarios: [], citas: [] };
test("el inicio en una petición trae lo mismo que las consultas sueltas, sin borradores", async () => {
  const x = await nuevoPaciente({ nombre: "Eva" }), hijo = await hija(x, "Nil"), e = await conPlan(x.ficha.id); await conPlan(hijo); await completar(x.ficha.id, e, 3);
  expect((await pro.c.rpc("guardar_tratamiento", { p: { ...tratamiento(hijo), titulo: "Borrador", asignar: false } })).error).toBeNull();
  const d = await inicio(x), suelto = async (tabla, campos, orden) => (await x.c.from(tabla).select(campos).order(orden)).data;
  expect(d.pacientes).toEqual(await suelto("pacientes", "*", "creado_en"));
  expect(d.pacientes.map((p) => p.nombre)).toEqual(["Eva", "Nil"]);
  const por = (l) => [...l].sort((a, b) => a.id.localeCompare(b.id));
  expect(por(d.ejercicios)).toEqual(por(await suelto("ejercicios", "*", "id")));
  expect(por(d.tratamientos)).toEqual(por(await suelto("tratamientos", "id, paciente_id, titulo, indicaciones, estado, fecha_inicio, fecha_fin, pausas", "id")));
  expect(d.tratamientos).toHaveLength(2); expect(d.tratamientos.some((t) => t.titulo === "Borrador")).toBe(false);
  expect(d.realizaciones[e]).toHaveLength(3);
  expect(d.realizaciones[e].map((r) => r.join()).sort()).toEqual((await suelto("realizaciones", "fecha, completado_en", "fecha")).map((r) => `${r.fecha},${r.completado_en}`).sort());
  expect((await inicio(x, sumarDias(fechaClinica(), -1))).realizaciones[e]).toHaveLength(1);
});
test("el inicio es de cada cuenta: ni otra familia, ni el equipo, ni sin sesión, ni tras cerrarla", async () => {
  const deBruno = await inicio(bruno), texto = JSON.stringify(deBruno);
  expect(deBruno.pacientes[0].id).toBe(bruno.ficha.id); expect(deBruno.pacientes.every((p) => p.usuario_id === bruno.uid)).toBe(true);
  for (const ajeno of [ana.ficha.id, leo, ejAna, ejLeo]) expect(texto).not.toContain(ajeno);
  // El equipo ve pacientes en su app, pero aquí solo sale lo que cuelga de la propia cuenta.
  expect(await inicio(pro)).toEqual(VACIO); expect(await inicio(admin)).toEqual(VACIO);
  expect((await cliente().rpc("mi_inicio", { p_desde: "2026-01-01" }, { get: true })).error?.code).toBe("42501");
  // La firma sigue siendo buena, pero la sesión ya no existe: PostgREST la recuerda y la base la rechaza.
  const x = await nuevoPaciente(), { access_token } = (await x.c.auth.getSession()).data.session; expect((await inicio(x)).pacientes).toHaveLength(1);
  await sql("delete from auth.sessions where user_id = $1", [x.uid]);
  const r = await fetch(`${estado.API_URL}/rest/v1/rpc/mi_inicio?p_desde=2026-01-01`, { headers: { apikey: estado.PUBLISHABLE_KEY, authorization: `Bearer ${access_token}` } });
  expect([r.status, await r.json()]).toEqual([200, VACIO]);
});
