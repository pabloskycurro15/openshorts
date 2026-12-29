// Aislamiento entre pacientes y control por rol, contra Auth, API y Storage reales.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import { cumplimiento, dias, fechaClinica, sumarDias } from "../../packages/core/src/calendario.ts";
import { diasCompletos } from "../../packages/core/src/premios.ts";
import { bd, cliente, ejercicio, estado, nuevoPaciente, nuevoPersonal, sql, tratamiento } from "../../scripts/lib/local.mjs";

const TABLAS = ["personal", "pacientes", "consentimientos", "equipo_paciente", "categorias", "videos", "tratamientos",
  "observaciones", "ejercicios", "realizaciones", "dispositivos", "solicitudes_privacidad", "auditoria", "resumen_pacientes",
  "contenidos", "clinica", "cuestionarios", "solicitudes_cita"];
let ana, bruno, pro, otro, admin, tA, ejA;

beforeAll(async () => {
  [ana, bruno, pro, otro, admin] = await Promise.all([nuevoPaciente({ nombre: "Ana" }), nuevoPaciente({ nombre: "Bruno" }),
    nuevoPersonal(), nuevoPersonal(), nuevoPersonal("administrador")]);
  await pro.c.rpc("atender_paciente", { p_paciente: ana.ficha.id });
  const r = await pro.c.rpc("guardar_tratamiento", { p: tratamiento(ana.ficha.id, { observaciones: "NOTA INTERNA" }) });
  expect(r.error).toBeNull();
  tA = r.data;
  ejA = (await pro.c.from("ejercicios").select("id").eq("tratamiento_id", tA).single()).data.id;
});

// Palabra propia de cada ejecución, para poder repetir las pruebas sin vaciar la base.
const marca = randomUUID().replace(/[^a-f]/g, "").padEnd(6, "x") + "q";
test("todas las tablas públicas tienen RLS y las vistas respetan a quien consulta", async () => {
  expect(await sql("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity")).toEqual([]);
  expect(await sql("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'v' and not coalesce(reloptions @> '{security_invoker=true}', false)")).toEqual([]);
  // Este listado obliga a revisar la suite cuando aparece una tabla nueva.
  const reales = await sql("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','v') order by 1");
  expect(reales.map((x) => x.relname)).toEqual([...TABLAS].sort());
});

test("toda función con privilegios fija search_path y ninguna es accesible sin sesión", async () => {
  expect(await sql(`select proname from pg_proc where pronamespace in ('public'::regnamespace,'privado'::regnamespace)
    and prosecdef and not coalesce(array_to_string(proconfig, ',') like '%search_path=%', false)`)).toEqual([]);
  expect(await sql(`select proname from pg_proc where pronamespace in ('public'::regnamespace,'privado'::regnamespace)
    and has_function_privilege('anon', oid, 'execute')`)).toEqual([]);
});

test.each(TABLAS)("sin sesión no se lee ni se escribe: %s", async (t) => {
  const c = cliente();
  expect((await c.from(t).select("*")).error).not.toBeNull();
  expect((await c.from(t).insert({ id: randomUUID() })).error).not.toBeNull();
});

describe("paciente", () => {
  test("ve su plan, pero no la observación interna, el equipo ni la auditoría", async () => {
    expect((await ana.c.from("tratamientos").select("id")).data).toEqual([{ id: tA }]);
    expect((await ana.c.from("ejercicios").select("id")).data).toEqual([{ id: ejA }]);
    for (const t of ["observaciones", "personal", "equipo_paciente", "auditoria", "categorias"])
      expect((await ana.c.from(t).select("*")).data, t).toEqual([]);
  });
  test("otro paciente no ve nada de Ana, ni pidiéndolo por su identificador", async () => {
    const id = ana.ficha.id;
    expect((await bruno.c.from("pacientes").select("id")).data).toEqual([{ id: bruno.ficha.id }]);
    expect((await bruno.c.from("resumen_pacientes").select("id")).data).toEqual([{ id: bruno.ficha.id }]);
    for (const t of ["tratamientos", "ejercicios", "realizaciones", "consentimientos", "solicitudes_privacidad"])
      expect((await bruno.c.from(t).select("*").eq("paciente_id", id)).data, t).toEqual([]);
    expect((await bruno.c.rpc("registrar_realizacion", { p_ejercicio: ejA, p_id: randomUUID() })).error).not.toBeNull();
    expect((await bruno.c.from("solicitudes_privacidad").insert({ paciente_id: id, tipo: "supresion" })).error).not.toBeNull();
    await bruno.c.from("pacientes").update({ nombre: "Intruso" }).eq("id", id);
    expect((await ana.c.from("pacientes").select("nombre").single()).data.nombre).toBe("Ana");
  });
  test("elige su avatar entre los de la app, y solo el suyo", async () => {
    const poner = (c, avatar) => c.from("pacientes").update({ avatar }).eq("id", ana.ficha.id);
    expect((await poner(ana.c, "gato")).error).toBeNull();
    for (const malo of ["", "otro", "https://x.es/a.png", null]) expect((await poner(ana.c, malo)).error, String(malo)).not.toBeNull();
    await poner(bruno.c, "lupa");
    expect((await ana.c.from("pacientes").select("avatar").single()).data.avatar).toBe("gato");
  });
  test("no cambia su número, su identificador ni su correo desde la ficha", async () => {
    for (const cambio of [{ numero: "AV-0000" }, { id: randomUUID() }, { correo: "x@x.es" }, { usuario_id: bruno.uid }, { bloqueado_en: null }])
      expect((await ana.c.from("pacientes").update(cambio).eq("id", ana.ficha.id)).error, JSON.stringify(cambio)).not.toBeNull();
    // Ni siquiera el dueño de la base de datos puede hacerlo por error.
    await expect(sql("update public.pacientes set numero = 'AV-0000' where id = $1", [ana.ficha.id])).rejects.toThrow();
  });
  test("no crea ni altera tratamientos, ejercicios ni realizaciones directamente", async () => {
    expect((await ana.c.rpc("guardar_tratamiento", { p: tratamiento(ana.ficha.id) })).error).not.toBeNull();
    await ana.c.from("tratamientos").update({ titulo: "Otro" }).eq("id", tA);
    await ana.c.from("ejercicios").update({ veces_dia: 6 }).eq("id", ejA);
    expect(await sql("select t.titulo, e.veces_dia from tratamientos t join ejercicios e on e.tratamiento_id = t.id where t.id = $1", [tA]))
      .toEqual([{ titulo: "Plan de convergencia", veces_dia: 1 }]);
    expect((await ana.c.from("realizaciones").insert({ id: randomUUID(), ejercicio_id: ejA, paciente_id: ana.ficha.id, fecha: "2020-01-01" })).error).not.toBeNull();
  });
  test("no puede usar las funciones del equipo", async () => {
    const id = ana.ficha.id;
    for (const [f, p] of [["atender_paciente", { p_paciente: id }], ["dejar_de_atender", { p_paciente: id }], ["anotar_consulta_ficha", { p_paciente: id }],
      ["crear_invitacion", { p_correo: "x@x.es", p_rol: "administrador" }], ["cambiar_acceso", { p_id: ana.uid, p_rol: "administrador", p_activo: true }],
      ["revocar_sesiones", { p_id: bruno.uid }], ["cerrar_cuenta_paciente", { p_paciente: bruno.ficha.id }], ["reservar_avisos", {}],
      ["cerrar_avisos", { p_ids: [] }], ["hook_intento_clave", { event: {} }]])
      expect((await ana.c.rpc(f, p)).error, f).not.toBeNull();
    expect((await ana.c.rpc("listar_invitaciones")).data).toEqual([]);
    expect((await ana.c.rpc("mi_perfil_personal")).data).toEqual([]);
  });
  test("los metadatos del registro no conceden permisos", async () => {
    const x = await nuevoPaciente({ nombre: "Eva", rol: "administrador", role: "service_role", numero: "AV-111111" });
    expect(x.ficha.numero).not.toBe("AV-111111");
    expect((await x.c.from("pacientes").select("id")).data).toHaveLength(1);
    await x.c.auth.updateUser({ data: { origen: "equipo", rol: "administrador" } });
    expect((await x.c.from("personal").select("*")).data).toEqual([]);
  });
});

describe("profesional", () => {
  test("localiza a cualquier paciente pero solo ve lo clínico de quien atiende", async () => {
    expect((await otro.c.from("pacientes").select("id").eq("id", ana.ficha.id)).data).toHaveLength(1);
    for (const t of ["tratamientos", "ejercicios", "realizaciones"])
      expect((await otro.c.from(t).select("*").eq("paciente_id", ana.ficha.id)).data, t).toEqual([]);
    expect((await otro.c.from("observaciones").select("*").eq("tratamiento_id", tA)).data).toEqual([]);
    expect((await otro.c.rpc("guardar_tratamiento", { p: tratamiento(ana.ficha.id, { id: tA }) })).error).not.toBeNull();
    expect((await otro.c.rpc("anotar_consulta_ficha", { p_paciente: ana.ficha.id })).error).not.toBeNull();
  });
  test("no administra: ni auditoría, ni consentimientos, ni equipo, ni cuentas", async () => {
    expect((await pro.c.from("auditoria").select("*")).data).toEqual([]);
    expect((await pro.c.from("consentimientos").select("*")).data).toEqual([]);
    expect((await pro.c.rpc("crear_invitacion", { p_correo: "x@x.es", p_rol: "administrador" })).error).not.toBeNull();
    expect((await pro.c.rpc("cambiar_acceso", { p_id: pro.uid, p_rol: "administrador", p_activo: true })).error).not.toBeNull();
    expect((await pro.c.rpc("cerrar_cuenta_paciente", { p_paciente: ana.ficha.id })).error).not.toBeNull();
    expect((await pro.c.from("personal").update({ rol: "administrador" }).eq("id", pro.uid)).error).not.toBeNull();
    expect((await pro.c.from("equipo_paciente").insert({ paciente_id: bruno.ficha.id, personal_id: otro.uid })).error).not.toBeNull();
  });
  test("no cuelga un ejercicio de un paciente en el tratamiento de otro", async () => {
    await pro.c.rpc("atender_paciente", { p_paciente: bruno.ficha.id });
    const { error } = await pro.c.from("ejercicios").insert({ ...ejercicio(), tratamiento_id: tA, paciente_id: bruno.ficha.id });
    expect(error).not.toBeNull();
    await pro.c.rpc("dejar_de_atender", { p_paciente: bruno.ficha.id });
  });
  test("sin segundo factor no ve nada, aunque la contraseña sea correcta", async () => {
    const c = cliente();
    expect((await c.auth.signInWithPassword({ email: pro.correo, password: "clave-larga-de-prueba-2026" })).error).toBeNull();
    for (const t of TABLAS) expect((await c.from(t).select("*")).data ?? [], t).toEqual([]);
    expect((await c.rpc("mi_perfil_personal")).data).toEqual([]);
    expect((await c.rpc("atender_paciente", { p_paciente: ana.ficha.id })).error).not.toBeNull();
  });
});

describe("filtros y entradas hostiles", () => {
  test("los intentos de inyección se tratan como texto", async () => {
    const malo = `'; drop table public.pacientes; --${marca}`;
    expect((await pro.c.from("pacientes").select("id").eq("nombre", malo)).data).toEqual([]);
    const x = await nuevoPaciente({ nombre: malo, apellidos: "<script>alert(1)</script>" });
    expect(x.ficha.nombre).toBe(malo);
    expect((await sql("select count(*)::int n from public.pacientes"))[0].n).toBeGreaterThan(0);
  });
  test("el esquema privado no está expuesto por la API", async () => {
    const r = await fetch(`${estado.REST_URL}/invitaciones`, { headers: { apikey: estado.PUBLISHABLE_KEY, "accept-profile": "privado" } });
    expect(r.ok).toBe(false);
  });
  test("se rechazan valores fuera de rango", async () => {
    for (const e of [{ duracion_min: 0 }, { repeticiones: 9999 }, { dias_semana: [8] }, { dias_semana: [] }, { veces_dia: 50 }, { titulo: " " }])
      expect((await pro.c.rpc("guardar_tratamiento", { p: tratamiento(ana.ficha.id, { ejercicios: [ejercicio(e)] }) })).error, JSON.stringify(e)).not.toBeNull();
  });
});

test("la administradora ve la auditoría, y nadie puede alterarla", async () => {
  await pro.c.rpc("anotar_consulta_ficha", { p_paciente: ana.ficha.id });
  const { data } = await admin.c.from("auditoria").select("*").eq("paciente_id", ana.ficha.id);
  expect(data.map((x) => `${x.entidad}:${x.accion}`)).toEqual(expect.arrayContaining(["tratamientos:crear", "ejercicios:crear", "observaciones:crear", "pacientes:consultar"]));
  expect(JSON.stringify(data)).not.toContain("NOTA INTERNA");
  expect((await admin.c.from("auditoria").delete().eq("id", data[0].id)).error).not.toBeNull();
  await expect(sql("update public.auditoria set accion = 'x' where id = $1", [data[0].id])).rejects.toThrow();
  await expect(sql("truncate public.auditoria")).rejects.toThrow();
});

test("la búsqueda ignora acentos y guiones, y respeta los permisos", async () => {
  const x = await nuevoPaciente({ nombre: "Íñigo", apellidos: `Peñalver Ú${marca}` });
  const buscar = async (q, p_texto) => (await q.c.rpc("buscar_pacientes", { p_texto })).data.map((r) => r.id);
  for (const q of [`inigo u${marca}`, x.ficha.numero, x.ficha.numero.replaceAll("-", ""), x.correo]) expect(await buscar(pro, q), q).toEqual([x.ficha.id]);
  expect(await buscar(ana, "inigo")).toEqual([]);
  expect(await buscar(pro, "%")).toEqual([]);
});

test("el seguimiento solo devuelve los pacientes que se atienden", async () => {
  const ver = async (q) => (await q.c.rpc("seguimiento", { p_desde: "2026-01-01" })).data.map((r) => r.paciente_id);
  expect(await ver(pro)).toEqual([ana.ficha.id]);
  expect(await ver(ana)).toEqual([ana.ficha.id]);
  expect(await ver(otro)).toEqual([]);
  expect(await ver(bruno)).toEqual([]);
});

test("el cumplimiento que calcula la base coincide con el de las apps", async () => {
  const hoy = fechaClinica(), desde = sumarDias(hoy, -6), casos = [
    {}, { dias_semana: [1, 3, 5], veces: 2 }, { inicio: -3 }, { fin: -2 }, { retirado: -2 }, { pausas: [{ desde: sumarDias(hoy, -4), hasta: sumarDias(hoy, -1) }] },
    { pausas: [{ desde: sumarDias(hoy, -2), hasta: null }], estado: "pausado" }, { estado: "finalizado" }, { extra: true }, { nada: true }];
  const gente = await Promise.all(casos.map(() => nuevoPaciente())), ids = gente.map((g) => g.ficha.id);
  await Promise.all(ids.map((id) => pro.c.rpc("atender_paciente", { p_paciente: id })));
  // Los datos pasados se cargan sin disparadores, solo en esta conexión: otras pruebas corren a la vez.
  const con = await bd.connect(), poner = async (q, v) => (await con.query(q, v)).rows;
  try {
    await con.query("set session_replication_role = replica");
    for (const [i, c] of casos.entries()) {
      const [t] = await poner("insert into public.tratamientos (paciente_id, titulo, estado, fecha_inicio, fecha_fin, pausas) values ($1,'Caso',$2,$3,$4,$5) returning id",
        [ids[i], c.estado ?? "activo", sumarDias(hoy, c.inicio ?? -30), c.fin ? sumarDias(hoy, c.fin) : null, JSON.stringify(c.pausas ?? [])]);
      for (let n = 0; n < 3; n++) {
        const [e] = await poner("insert into public.ejercicios (tratamiento_id, paciente_id, titulo, duracion_min, veces_dia, dias_semana, desde, retirado_en) values ($1,$2,'E',5,$3,$4,$5,$6) returning id",
          [t.id, ids[i], c.veces ?? 1, c.dias_semana ?? [1, 2, 3, 4, 5, 6, 7], sumarDias(hoy, -30), c.retirado && n ? `${sumarDias(hoy, c.retirado)}T10:00:00Z` : null]);
        for (let d = 0; d < 7 && !c.nada; d++) if (c.extra || (d * 3 + n + i) % 4) for (let k = 0; k < (c.extra && d === 1 ? 4 : 1); k++)
          await poner("insert into public.realizaciones (id, ejercicio_id, paciente_id, fecha, completado_en) values ($1,$2,$3,$4,now())", [randomUUID(), e.id, ids[i], sumarDias(hoy, -d)]);
      }
    }
  } finally { await con.query("reset session_replication_role"); con.release(); }
  const filas = (await pro.c.rpc("seguimiento", { p_desde: desde })).data.filter((f) => ids.includes(f.paciente_id));
  const esperado = Object.fromEntries(filas.map((f) => [f.paciente_id, cumplimiento(dias(f.pautas, f.planes, f.hechas, desde, hoy).map((d) => d.fecha === hoy ? { ...d, previstas: Math.min(d.previstas, d.hechas) } : d))]));
  const r = await pro.c.rpc("cumplimiento_pacientes", { p_ids: ids, p_desde: desde });
  expect(r.error).toBeNull(); expect(r.data).toHaveLength(casos.length);
  expect(Object.fromEntries(r.data.map((x) => [x.paciente_id, x.cumplimiento]))).toEqual(esperado);
  expect(new Set(Object.values(esperado)).size).toBeGreaterThan(3);
  // Los días que dan premios se cuentan en la base igual que en la app.
  const largo = new Map((await pro.c.rpc("seguimiento", { p_desde: sumarDias(hoy, -30) })).data.map((f) => [f.paciente_id, diasCompletos(dias(f.pautas, f.planes, f.hechas, sumarDias(hoy, -30), hoy))]));
  const enBase = await sql("select id, privado.dias_completos(id) n from unnest($1::uuid[]) id", [ids]);
  expect(Object.fromEntries(enBase.map((x) => [x.id, x.n]))).toEqual(Object.fromEntries(ids.map((id) => [id, largo.get(id)])));
  expect(new Set(enBase.map((x) => x.n)).size).toBeGreaterThan(2);
  // Quien no atiende, y el propio paciente, no obtienen nada ni pidiendo por identificador.
  for (const q of [otro, ana]) {
    expect((await q.c.rpc("cumplimiento_pacientes", { p_ids: ids, p_desde: desde })).data).toEqual([]);
    expect((await q.c.rpc("panel_semana", { p_desde: desde })).data).toEqual({ media: null, atencion: [] });
  }
  expect((await pro.c.rpc("panel_semana", { p_desde: desde })).data.atencion.map((x) => x.paciente_id)).toContain(ids[9]);
  expect((await cliente().rpc("panel_semana", { p_desde: desde })).error).not.toBeNull();
});
