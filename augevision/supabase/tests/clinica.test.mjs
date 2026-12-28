// Contenidos, cuestionarios y citas: quién lee, quién escribe y qué se puede colar.
import { randomUUID } from "node:crypto";
import { beforeAll, expect, test } from "vitest";
import { nuevoPaciente, nuevoPersonal, sql } from "../../scripts/lib/local.mjs";

let ana, bruno, pro, otro, admin, borrador, signos;
const nuevo = (x = {}) => ({ seccion: "blog", slug: `prueba-${randomUUID().slice(0, 8)}`, titulo: "Artículo de prueba", cuerpo: "Texto", publicado: false, ...x });
beforeAll(async () => {
  [ana, bruno, pro, otro, admin] = await Promise.all([nuevoPaciente({ nombre: "Ana" }), nuevoPaciente({ nombre: "Bruno" }), nuevoPersonal(), nuevoPersonal(), nuevoPersonal("administrador")]);
  await pro.c.rpc("atender_paciente", { p_paciente: ana.ficha.id });
  borrador = (await admin.c.from("contenidos").insert(nuevo()).select("id").single()).data.id;
  signos = (await ana.c.from("contenidos").select("*").eq("seccion", "cuestionarios").eq("slug", "traumatismo").single()).data;
});

test("el paciente solo ve lo publicado y el equipo también los borradores", async () => {
  expect((await ana.c.from("contenidos").select("id").eq("publicado", false)).data).toEqual([]);
  expect((await ana.c.from("contenidos").select("id")).data.length).toBeGreaterThan(40);
  expect((await ana.c.from("contenidos").select("id").eq("id", borrador)).data).toEqual([]);
  expect((await pro.c.from("contenidos").select("id").eq("id", borrador)).data).toHaveLength(1);
});
test("solo administración crea, edita, publica o elimina contenidos", async () => {
  for (const q of [ana, pro]) {
    expect((await q.c.from("contenidos").insert(nuevo())).error?.code).toBe("42501");
    expect((await q.c.from("contenidos").update({ publicado: true }).eq("id", borrador).select()).data).toEqual([]);
    expect((await q.c.from("contenidos").delete().eq("id", borrador).select()).data).toEqual([]);
    expect((await q.c.from("clinica").update({ telefono: "900 000 000" }).eq("id", 1).select()).data).toEqual([]);
  }
  const { data, error } = await admin.c.from("contenidos").update({ titulo: "Cambiado" }).eq("id", borrador).select("titulo, actualizado_por").single();
  expect(error).toBeNull(); expect(data).toEqual({ titulo: "Cambiado", actualizado_por: admin.uid });
  // La autoría no se puede falsificar.
  expect((await admin.c.from("contenidos").update({ actualizado_por: pro.uid }).eq("id", borrador)).error?.code).toBe("42501");
  expect(await sql("select accion, detalle -> 'columnas' c from auditoria where entidad = 'contenidos' and entidad_id = $1 and accion = 'modificar'", [borrador])).toEqual([{ accion: "modificar", c: ["titulo"] }]);
});
test("la base de datos rechaza rutas, enlaces y formatos peligrosos", async () => {
  for (const x of [{ slug: "../x" }, { slug: "Con Espacios" }, { imagen: "../../secreto" }, { imagen: "https://malo.test/x.png" }, { titulo: "  " }, { cuerpo: "x".repeat(40001) }])
    expect((await admin.c.from("contenidos").insert(nuevo(x))).error?.code, JSON.stringify(x).slice(0, 40)).toBe("23514");
  expect((await admin.c.from("contenidos").insert(nuevo({ seccion: "inventada" }))).error).not.toBeNull();
  for (const x of [{ web: "javascript:alert(1)" }, { mapa: "http://sin-cifrar.test" }, { telefono: "no" }])
    expect((await admin.c.from("clinica").update(x).eq("id", 1)).error?.code).toBe("23514");
});

test("un cuestionario solo lo ven su titular y quien le atiende", async () => {
  const { data: id, error } = await ana.c.rpc("registrar_cuestionario", { p_contenido: signos.id, p_marcados: ["Mareos", "Visión doble"] });
  expect(error).toBeNull();
  const { data } = await ana.c.from("cuestionarios").select("*").eq("id", id).single();
  expect(data).toMatchObject({ paciente_id: ana.ficha.id, titulo: signos.titulo, marcados: ["Mareos", "Visión doble"], total: 12, origen: "paciente", creado_por: null });
  for (const [q, n] of [[pro, 1], [admin, 1], [otro, 0], [bruno, 0]]) expect((await q.c.from("cuestionarios").select("id").eq("id", id)).data).toHaveLength(n);
});
test("nadie rellena cuestionarios de quien no debe ni inserta por su cuenta", async () => {
  const p = { p_contenido: signos.id, p_marcados: ["Mareos"] };
  expect((await bruno.c.rpc("registrar_cuestionario", { ...p, p_paciente: ana.ficha.id })).error?.code).toBe("42501");
  expect((await otro.c.rpc("registrar_cuestionario", { ...p, p_paciente: ana.ficha.id })).error?.code).toBe("42501");
  expect((await pro.c.rpc("registrar_cuestionario", p)).error?.code).toBe("42501");
  expect((await ana.c.from("cuestionarios").insert({ paciente_id: ana.ficha.id, titulo: "x", marcados: [], total: 0, origen: "equipo" })).error?.code).toBe("42501");
  expect((await ana.c.from("cuestionarios").delete().eq("paciente_id", ana.ficha.id)).error?.code).toBe("42501");
  const { data } = await pro.c.rpc("registrar_cuestionario", { ...p, p_paciente: ana.ficha.id });
  expect((await ana.c.from("cuestionarios").select("origen, creado_por").eq("id", data).single()).data).toEqual({ origen: "equipo", creado_por: pro.uid });
});
test("solo se aceptan opciones del propio cuestionario, sin repetir", async () => {
  for (const m of [["<script>"], ["Mareos", "Mareos"], ["Mareos", null], null])
    expect((await ana.c.rpc("registrar_cuestionario", { p_contenido: signos.id, p_marcados: m })).error?.code).toBe("22023");
  expect((await ana.c.rpc("registrar_cuestionario", { p_contenido: borrador, p_marcados: [] })).error?.code).toBe("P0002");
});
test("el envío masivo de cuestionarios se corta también en paralelo", async () => {
  const r = await Promise.all(Array.from({ length: 16 }, () => bruno.c.rpc("registrar_cuestionario", { p_contenido: signos.id, p_marcados: [] })));
  expect(r.filter((x) => !x.error)).toHaveLength(12);
  expect(r.filter((x) => x.error?.code === "22023")).toHaveLength(4);
});

test("citas: se pide una a la vez, para uno mismo, y solo el equipo responde", async () => {
  const cita = { motivo: "examen", franja: "tarde", telefono: "600 000 000" };
  expect((await ana.c.from("solicitudes_cita").insert({ ...cita, paciente_id: bruno.ficha.id })).error?.code).toBe("42501");
  expect((await ana.c.from("solicitudes_cita").insert({ ...cita, paciente_id: ana.ficha.id, estado: "confirmada" })).error?.code).toBe("42501");
  expect((await ana.c.from("solicitudes_cita").insert({ ...cita, paciente_id: ana.ficha.id, motivo: "otro" })).error?.code).toBe("23514");
  const { data: [{ id }] } = await ana.c.from("solicitudes_cita").insert({ ...cita, paciente_id: ana.ficha.id }).select("id");
  expect((await ana.c.from("solicitudes_cita").insert({ ...cita, paciente_id: ana.ficha.id })).error?.code).toBe("23505");
  expect((await bruno.c.from("solicitudes_cita").select("id")).data).toEqual([]);
  expect((await bruno.c.rpc("anular_cita", { p_id: id })).error?.code).toBe("P0002");
  const manana = new Date(Date.now() + 864e5).toISOString();
  expect((await ana.c.rpc("responder_cita", { p_id: id, p_confirmar: true, p_cuando: manana })).error?.code).toBe("42501");
  expect((await otro.c.rpc("responder_cita", { p_id: id, p_confirmar: true })).error?.code).toBe("22023");
  expect((await otro.c.rpc("responder_cita", { p_id: id, p_confirmar: true, p_cuando: "2020-01-01T10:00:00Z" })).error?.code).toBe("22023");
  expect((await otro.c.rpc("responder_cita", { p_id: id, p_confirmar: true, p_cuando: manana, p_respuesta: "Te esperamos" })).error).toBeNull();
  expect((await ana.c.from("solicitudes_cita").select("estado, respuesta").eq("id", id).single()).data).toEqual({ estado: "confirmada", respuesta: "Te esperamos" });
  expect((await ana.c.rpc("anular_cita", { p_id: id })).error?.code).toBe("P0002");
  expect((await pro.c.from("solicitudes_cita").update({ estado: "anulada" }).eq("id", id)).error?.code).toBe("42501");
});
test("cerrar la cuenta conserva bloqueados los cuestionarios y anula la cita pendiente", async () => {
  const x = await nuevoPaciente();
  await x.c.rpc("registrar_cuestionario", { p_contenido: signos.id, p_marcados: ["Mareos"] });
  await x.c.from("solicitudes_cita").insert({ paciente_id: x.ficha.id, motivo: "examen", franja: "manana", telefono: "600 000 000" });
  expect((await admin.c.rpc("cerrar_cuenta_paciente", { p_paciente: x.ficha.id })).data).toBe("bloqueada");
  expect((await admin.c.from("solicitudes_cita").select("estado").eq("paciente_id", x.ficha.id).single()).data.estado).toBe("anulada");
  expect((await admin.c.from("cuestionarios").select("id").eq("paciente_id", x.ficha.id)).data).toHaveLength(1);
  expect((await pro.c.from("cuestionarios").select("id").eq("paciente_id", x.ficha.id)).data).toEqual([]);
  expect((await x.c.from("contenidos").select("id")).data ?? []).toEqual([]);
});
