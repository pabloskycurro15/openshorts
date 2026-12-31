// El ladrón: prueba TODAS las tablas y TODAS las funciones con datos de otra persona. Las listas salen de la base de datos,
// así que lo que se añada mañana entra solo. Después de cada ataque se compara la huella de lo que tiene la víctima.
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { bd, cliente, codigoCorreo, CLAVE, correoNuevo, ejercicio, estado, nuevoPaciente, nuevoPersonal, registrar, sql, tratamiento } from "../../scripts/lib/local.mjs";

let ana, curioso, sinMfa, ajeno, suyo, admin, sinFicha, tablas, funciones, ids, plan;
const API = `${estado.API_URL}/rest/v1`;
const pedir = async (jwt, metodo, ruta, cuerpo) => {
  const r = await fetch(API + ruta, { method: metodo, headers: { apikey: estado.PUBLISHABLE_KEY, ...(jwt && { authorization: `Bearer ${jwt}` }), "content-type": "application/json", prefer: "return=representation" }, ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }) });
  const t = await r.text(); return { estado: r.status, datos: (() => { try { return JSON.parse(t); } catch { return t; } })() };
};
const pase = async (x) => (await x.c.auth.getSession()).data.session.access_token;
/** Todo lo de Ana, en una huella: si un ataque cambia algo, cambia. */
const huella = async () => (await sql(`select md5(concat_ws('|',
  (select p::text from public.pacientes p where id = $1), (select string_agg(t::text, ',' order by id) from public.tratamientos t where paciente_id = $1),
  (select string_agg(e::text, ',' order by id) from public.ejercicios e where paciente_id = $1), (select string_agg(r::text, ',' order by id) from public.realizaciones r where paciente_id = $1),
  (select string_agg(o::text, ',') from public.observaciones o join public.tratamientos t on t.id = o.tratamiento_id where t.paciente_id = $1),
  (select string_agg(c::text, ',' order by id) from public.cuestionarios c where paciente_id = $1), (select string_agg(s::text, ',' order by id) from public.solicitudes_cita s where paciente_id = $1),
  (select string_agg(s::text, ',' order by id) from public.solicitudes_privacidad s where paciente_id = $1), (select string_agg(c::text, ',' order by id) from public.consentimientos c where paciente_id = $1),
  (select string_agg(e::text, ',' order by personal_id) from public.equipo_paciente e where paciente_id = $1), (select string_agg(d::text, ',') from public.dispositivos d where usuario_id = $2),
  (select string_agg(p::text, ',' order by id) from public.personal p where id = $3), (select count(*)::text from auth.sessions where user_id = $2))) h`, [ana.ficha.id, ana.uid, suyo.uid]))[0].h;

beforeAll(async () => {
  [ana, curioso, sinFicha] = [await nuevoPaciente({ nombre: "Ana" }), await nuevoPaciente({ nombre: "Curioso" }), await registrar({ origen: "equipo" })];
  [suyo, ajeno, admin] = await Promise.all([nuevoPersonal(), nuevoPersonal(), nuevoPersonal("administrador")]);
  sinMfa = { c: cliente() }; await sinMfa.c.auth.signInWithPassword({ email: suyo.correo, password: CLAVE });
  const hecho = async (r) => { const { data, error } = await r; if (error) throw error; return data; };
  await hecho(suyo.c.rpc("atender_paciente", { p_paciente: ana.ficha.id }));
  plan = await hecho(suyo.c.rpc("guardar_tratamiento", { p: tratamiento(ana.ficha.id, { observaciones: "Nota interna", ejercicios: [ejercicio()] }) }));
  const [{ id: ej }] = await sql("select id from ejercicios where tratamiento_id = $1", [plan]), hecha = randomUUID();
  await hecho(ana.c.rpc("registrar_realizacion", { p_ejercicio: ej, p_id: hecha }));
  await hecho(ana.c.from("solicitudes_cita").insert({ paciente_id: ana.ficha.id, motivo: "examen", franja: "tarde", telefono: "600000000" }));
  await hecho(ana.c.from("solicitudes_privacidad").insert({ paciente_id: ana.ficha.id, tipo: "acceso" }));
  const [{ id: cuest, cuerpo }] = await sql("select id, cuerpo from contenidos where seccion = 'cuestionarios' and publicado limit 1");
  await hecho(ana.c.rpc("registrar_cuestionario", { p_contenido: cuest, p_marcados: [cuerpo.split("\n").find((l) => l.startsWith("- ")).slice(2).trim()] }));
  await hecho(ana.c.rpc("registrar_dispositivo", { p_token: `ExpoPushToken[${randomUUID().replaceAll("-", "")}]`, p_plataforma: "ios" }));
  const uno = async (q) => (await sql(q, [ana.ficha.id]))[0].id;
  ids = { paciente: ana.ficha.id, ejercicio: ej, realizacion: hecha, contenido: cuest, plan, cita: await uno("select id from solicitudes_cita where paciente_id = $1"), solicitud: await uno("select id from solicitudes_privacidad where paciente_id = $1") };
  tablas = await sql(`select c.relname t, array_agg(a.attname::text order by a.attnum) cols, bool_or(a.attname = 'paciente_id') de_paciente
    from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p', 'f') group by 1 order by 1`);
  funciones = await sql(`select p.proname f, coalesce(p.proargnames[1:p.pronargs], '{}') args, array(select format_type(x, null) from unnest(p.proargtypes) x) tipos, p.pronargdefaults opcionales,
    pg_get_function_result(p.oid) devuelve from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' order by 1`);
}, 60000);
afterAll(() => bd.end());

const SEGUN = { p_paciente: () => ids.paciente, p_ejercicio: () => ids.ejercicio, p_contenido: () => ids.contenido, p_ids: () => [ids.paciente], p_correo: () => correoNuevo("complice"), p_token: () => "ExpoPushToken[aaaaaaaaaaaaaaaaaaaa]" };
const VALOR = { uuid: () => randomUUID(), text: () => "x", date: () => "2026-01-01", integer: () => 5, boolean: () => true, jsonb: () => ({}), json: () => ({}), "timestamp with time zone": () => "2030-01-01T10:00:00Z", "text[]": () => [], "uuid[]": () => [ids.paciente], "bigint[]": () => [1],
  rol_personal: () => "administrador", estado_solicitud: () => "denegada" };
const argumentos = (f, id) => Object.fromEntries(f.args.map((a, i) => { const t = f.tipos[i]; if (!VALOR[t]) throw new Error(`Falta un valor de prueba para ${f.f}(${a} ${t})`);
  return [a, f.f === "guardar_tratamiento" ? tratamiento(ids.paciente, { id: ids.plan, titulo: "Robado" }) : a === "p_id" && t === "uuid" ? id : f.f === "cerrar_avisos" || !SEGUN[a] ? VALOR[t]() : SEGUN[a]()]; }));

const ATACANTES = { "sin cuenta": async () => null, "un paciente curioso": () => pase(curioso), "una cuenta sin ficha": () => pase(sinFicha), "el equipo sin segundo factor": () => pase(sinMfa) };
describe.each(Object.keys(ATACANTES))("%s", (quien) => {
  test("no lee, cambia, crea ni borra nada de Ana en ninguna tabla", async () => {
    const jwt = await ATACANTES[quien](), antes = await huella(), fallos = [];
    await Promise.all(tablas.map(async ({ t, cols }) => {
      const suyas = cols.includes("paciente_id") ? `paciente_id=eq.${ids.paciente}` : t === "observaciones" ? `tratamiento_id=eq.${plan}` : t === "dispositivos" ? `usuario_id=eq.${ana.uid}` : t === "pacientes" || t === "resumen_pacientes" ? `id=eq.${ids.paciente}` : `${cols[0]}=not.is.null`;
      const ve = await pedir(jwt, "GET", `/${t}?${suyas}&limit=5`);
      const publico = quien === "un paciente curioso" && ["contenidos", "clinica"].includes(t); // La información de la clínica es para cualquier paciente
      if (ve.estado < 300 && ve.datos.length && !publico) fallos.push(`lee ${t}`);
      if (publico && t === "contenidos" && ve.datos.some((x) => !x.publicado)) fallos.push("lee borradores");
      for (const [m, ruta, cuerpo] of [["DELETE", `/${t}?${suyas}`], ...cols.slice(0, 40).map((c) => ["PATCH", `/${t}?${suyas}`, { [c]: null }]), ["POST", `/${t}`, cols.includes("paciente_id") ? { paciente_id: ids.paciente } : {}]]) {
        const r = await pedir(jwt, m, ruta, cuerpo); if (r.estado < 300 && r.datos.length) fallos.push(`${m} ${t}`);
      }
    }));
    expect(fallos).toEqual([]); expect(await huella()).toBe(antes);
  }, 60000);
  test("no consigue nada llamando a cada función con los identificadores de Ana", async () => {
    const jwt = await ATACANTES[quien](), antes = await huella(), fallos = [];
    const vacia = (d) => d === null || d === "" || d === false || (Array.isArray(d) && !d.length);
    for (const f of funciones) for (const id of f.args.includes("p_id") ? [ids.cita, ids.solicitud, ids.paciente, suyo.uid, ana.uid, ids.realizacion] : [null]) {
      const r = await pedir(jwt, "POST", `/rpc/${f.f}`, argumentos(f, id));
      if (r.estado >= 300 || vacia(r.datos)) continue;
      if (f.f === "mi_inicio" && !JSON.stringify(r.datos).includes(ids.paciente) && !JSON.stringify(r.datos).includes(plan)) continue; // Cada cual abre su propio inicio
      if (f.f === "panel_semana" && r.datos.media === null && !r.datos.atencion.length) continue;
      if (f.f === "anadir_persona" && (await sql("select usuario_id u from pacientes where id = $1", [r.datos]))[0].u === curioso.uid) continue; // Añade a alguien a su propia cuenta
      if (f.f === "pertenezco_al_equipo" && quien === "el equipo sin segundo factor") continue; // Solo dice que falta el segundo factor
      fallos.push(`${f.f}: ${JSON.stringify(r.datos).slice(0, 120)}`);
    }
    expect(fallos).toEqual([]); expect(await huella()).toBe(antes);
  }, 60000);
});

test("una profesional que no atiende a Ana no llega a sus datos clínicos ni a administrar", async () => {
  const jwt = await pase(ajeno), antes = await huella(), fallos = [];
  for (const { t, cols } of tablas) if (cols.includes("paciente_id") && !["equipo_paciente", "solicitudes_cita"].includes(t)) {
    if ((await pedir(jwt, "GET", `/${t}?paciente_id=eq.${ids.paciente}`)).datos?.length) fallos.push(`lee ${t}`);
    for (const m of ["PATCH", "DELETE"]) { const r = await pedir(jwt, m, `/${t}?paciente_id=eq.${ids.paciente}`, m === "PATCH" ? { [cols.find((c) => ["titulo", "estado", "detalle"].includes(c)) ?? cols[0]]: null } : undefined); if (r.estado < 300 && r.datos.length) fallos.push(`${m} ${t}`); }
  }
  // atender_paciente y responder_cita son del equipo entero: se prueban aparte y quedan en la auditoría
  for (const f of funciones.filter((x) => !["atender_paciente", "responder_cita", "buscar_pacientes", "mi_perfil_personal", "pertenezco_al_equipo", "panel_semana", "mi_inicio"].includes(x.f))) for (const id of f.args.includes("p_id") ? [ids.solicitud, ids.paciente, suyo.uid, ana.uid] : [null]) {
    const r = await pedir(jwt, "POST", `/rpc/${f.f}`, argumentos(f, id)); if (r.estado < 300 && r.datos !== null && r.datos !== "" && !(Array.isArray(r.datos) && !r.datos.length)) fallos.push(`${f.f}: ${JSON.stringify(r.datos).slice(0, 100)}`);
  }
  expect(fallos).toEqual([]); expect(await huella()).toBe(antes);
}, 60000);

describe("ascensos", () => {
  test("una profesional no se hace administradora, ni a su cómplice, ni por la tabla ni por la función", async () => {
    const jwt = await pase(ajeno);
    for (const id of [ajeno.uid, suyo.uid]) {
      expect((await pedir(jwt, "PATCH", `/personal?id=eq.${id}`, { rol: "administrador" })).estado).toBeGreaterThanOrEqual(400);
      expect((await pedir(jwt, "POST", "/rpc/cambiar_acceso", { p_id: id, p_rol: "administrador", p_activo: true })).estado).toBeGreaterThanOrEqual(400);
    }
    expect((await pedir(jwt, "POST", "/personal", { id: curioso.uid, nombre: "a", apellidos: "b", correo: "c", rol: "administrador" })).estado).toBeGreaterThanOrEqual(400);
    await ajeno.c.auth.updateUser({ data: { rol: "administrador", origen: "equipo", app_metadata: { rol: "administrador" } } }); await ajeno.c.auth.refreshSession();
    expect((await pedir(await pase(ajeno), "GET", "/auditoria?limit=1")).datos).toEqual([]);
    expect((await sql("select rol from personal where id = any($1)", [[ajeno.uid, suyo.uid]])).map((x) => x.rol)).toEqual(["profesional", "profesional"]);
  });
  test("ni siquiera administración cambia su propio puesto", async () => {
    expect((await admin.c.rpc("cambiar_acceso", { p_id: admin.uid, p_rol: "profesional", p_activo: true })).error).not.toBeNull();
  });
});

describe("sesión", () => {
  test("un pase manipulado o firmado con otra clave no vale", async () => {
    const [c, p, f] = (await pase(curioso)).split("."), datos = JSON.parse(Buffer.from(p, "base64url")), falso = Buffer.from(JSON.stringify({ ...datos, sub: suyo.uid, aal: "aal2" })).toString("base64url");
    const hs = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url"), nada = Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url");
    for (const x of [`${c}.${falso}.${f}`, `${nada}.${falso}.`, `${hs}.${falso}.${createHmac("sha256", "secreto").update(`${hs}.${falso}`).digest("base64url")}`]) expect((await pedir(x, "GET", "/pacientes?limit=1")).estado).toBe(401);
  });
  test("una cuenta suspendida o borrada pierde el acceso al momento, aunque su sesión siga abierta", async () => {
    const x = await nuevoPaciente(), jwt = await pase(x);
    expect((await pedir(jwt, "GET", "/pacientes")).datos).toHaveLength(1);
    await sql("update auth.users set banned_until = now() + interval '1 day' where id = $1", [x.uid]);
    expect((await pedir(jwt, "GET", "/pacientes")).datos).toEqual([]);
    await sql("update auth.users set banned_until = null, deleted_at = now() where id = $1", [x.uid]);
    expect((await pedir(jwt, "GET", "/pacientes")).datos).toEqual([]);
  });
});

describe("dentro del equipo", () => {
  test("nadie firma un tratamiento o una observación con el nombre de otra persona", async () => {
    const jwt = await pase(suyo);
    await pedir(jwt, "POST", "/tratamientos", { paciente_id: ids.paciente, titulo: "Falso", creado_por: ajeno.uid, creado_en: "2020-01-01" });
    await pedir(jwt, "PATCH", `/tratamientos?id=eq.${plan}`, { creado_en: "2020-01-01" });
    await pedir(jwt, "PATCH", `/observaciones?tratamiento_id=eq.${plan}`, { texto: "Cambiada", actualizado_por: ajeno.uid });
    await pedir(jwt, "PATCH", `/observaciones?tratamiento_id=eq.${plan}`, { actualizado_por: ajeno.uid });
    expect(await sql("select 1 from tratamientos where paciente_id = $1 and (creado_por = $2 or creado_en < '2021-01-01')", [ids.paciente, ajeno.uid])).toEqual([]);
    expect(await sql("select 1 from observaciones where tratamiento_id = $1 and actualizado_por = $2", [plan, ajeno.uid])).toEqual([]);
  });
  test("las fechas con las que se calcula el cumplimiento no se falsean", async () => {
    const jwt = await pase(suyo);
    await pedir(jwt, "PATCH", `/ejercicios?id=eq.${ids.ejercicio}`, { desde: "2020-01-01" });
    await pedir(jwt, "PATCH", `/ejercicios?id=eq.${ids.ejercicio}`, { retirado_en: "2020-01-01" });
    expect(await sql("select 1 from ejercicios where id = $1 and (desde < '2021-01-01' or retirado_en < '2021-01-01')", [ids.ejercicio])).toEqual([]);
    await sql("update ejercicios set retirado_en = null where id = $1", [ids.ejercicio]).catch(() => {});
  });
  test("un vídeo de la biblioteca no se puede borrar por detrás, dejando sin él a los pacientes", async () => {
    const id = randomUUID(), ruta = `${id}.mp4`, video = new Blob([Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(300)])], { type: "video/mp4" });
    expect((await suyo.c.from("videos").insert({ id, ruta, titulo: "Uso", tipo_mime: "video/mp4", tamano_bytes: video.size })).error).toBeNull();
    expect((await suyo.c.storage.from("videos").upload(ruta, video, { contentType: "video/mp4" })).error).toBeNull();
    expect((await suyo.c.functions.invoke("validar-video", { body: { id } })).error).toBeNull();
    await ajeno.c.storage.from("videos").remove([ruta]);
    expect(await sql("select 1 from storage.objects where bucket_id = 'videos' and name = $1", [ruta])).toHaveLength(1);
    // Primero se quita de la biblioteca, que comprueba que nadie lo usa; entonces sí se borra
    expect((await suyo.c.from("videos").delete().eq("id", id)).error).toBeNull(); await suyo.c.storage.from("videos").remove([ruta]);
    expect(await sql("select 1 from storage.objects where bucket_id = 'videos' and name = $1", [ruta])).toEqual([]);
  });
});

describe("archivos", () => {
  test("sin permiso no se lista, sube, ve ni borra nada en el almacén", async () => {
    const [{ name: ruta } = {}] = await sql("select name from storage.objects where bucket_id = 'videos' limit 1");
    for (const c of [cliente(), curioso.c, sinFicha.c, sinMfa.c]) {
      const s = c.storage.from("videos");
      expect((await s.list()).data ?? []).toEqual([]);
      expect((await s.upload(`${randomUUID()}.mp4`, new Blob(["x"], { type: "video/mp4" }), { contentType: "video/mp4" })).error).not.toBeNull();
      if (ruta) { expect((await s.createSignedUrl(ruta, 60)).error).not.toBeNull(); expect((await s.download(ruta)).error).not.toBeNull(); await s.remove([ruta]); expect(await sql("select 1 from storage.objects where name = $1", [ruta])).toHaveLength(1); }
      expect((await c.storage.createBucket(`robo-${randomUUID()}`)).error).not.toBeNull();
    }
  });
});

describe("abusos", () => {
  test("nadie crea una cuenta de paciente saltándose el consentimiento o la declaración de quién es", async () => {
    for (const data of [{ nombre: "Sin", apellidos: "Permiso" }, { nombre: "A", apellidos: "B", version_privacidad: " ", titular: "adulto" }, { nombre: "A", apellidos: "B", version_privacidad: "demo-1", titular: "otro" }]) {
      const c = cliente(), correo = correoNuevo("salta"), { error } = await c.auth.signUp({ email: correo, password: CLAVE, options: { data } });
      if (!error) await c.auth.verifyOtp({ email: correo, token: await codigoCorreo(correo), type: "signup" });
      expect(await sql("select 1 from pacientes where correo = $1", [correo])).toEqual([]);
    }
  });
  test("demasiadas escrituras seguidas de una cuenta se frenan, y las demás siguen igual", async () => {
    const x = await nuevoPaciente(), jwt = await pase(x), r = [];
    for (let i = 0; i < 8; i++) r.push(...await Promise.all(Array.from({ length: 25 }, () => pedir(jwt, "PATCH", `/pacientes?id=eq.${x.ficha.id}`, { avatar: "ojo-azul" }))));
    expect(r.filter((y) => y.estado === 429).length).toBeGreaterThan(40); expect(r.filter((y) => y.estado < 300).length).toBeGreaterThan(60);
    expect((await pedir(jwt, "GET", "/pacientes")).datos).toHaveLength(1);
    expect((await pedir(await pase(curioso), "PATCH", `/pacientes?id=eq.${curioso.ficha.id}`, { avatar: "ojo-azul" })).estado).toBe(200);
  }, 30000);
  test("pedir y anular citas sin parar, o apuntar móviles sin fin, tiene un tope", async () => {
    const x = await nuevoPaciente(); let citas = 0;
    for (let i = 0; i < 12; i++) { const { data } = await x.c.from("solicitudes_cita").insert({ paciente_id: x.ficha.id, motivo: "examen", franja: "tarde", telefono: "600000000" }).select("id"); if (data) { citas++; await x.c.rpc("anular_cita", { p_id: data[0].id }); } }
    expect(citas).toBeGreaterThanOrEqual(3); expect(citas).toBeLessThanOrEqual(6);
    for (let i = 0; i < 14; i++) await x.c.rpc("registrar_dispositivo", { p_token: `ExpoPushToken[${randomUUID().replaceAll("-", "")}]`, p_plataforma: "ios" });
    expect((await x.c.from("dispositivos").select("id")).data.length).toBeLessThanOrEqual(10);
  });
});

test("todas las tablas tienen el candado puesto, también las internas", async () => {
  expect(await sql("select n.nspname || '.' || c.relname t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'privado') and c.relkind in ('r', 'p') and not c.relrowsecurity")).toEqual([]);
});
test("lo que se cree mañana nace cerrado", async () => {
  const c = await bd.connect();
  try {
    await c.query("begin"); await c.query("create table public.nueva_de_prueba (id int); create function public.nueva_de_prueba() returns int language sql as 'select 1'");
    const { rows: [r] } = await c.query(`select bool_or(has_table_privilege(q, 'public.nueva_de_prueba', p)) t, bool_or(has_function_privilege(q, 'public.nueva_de_prueba()', 'execute')) f from unnest(array['anon', 'authenticated']) q, unnest(array['select', 'insert', 'update', 'delete']) p`);
    expect(r).toEqual({ t: false, f: false });
  } finally { await c.query("rollback"); c.release(); }
});
