// Altas, invitaciones, MFA, sesiones, bloqueo por intentos y cierre de cuentas.
import { expect, test } from "vitest";
import { activarMfa, CLAVE, cliente, codigoCorreo, correoNuevo, nuevoPaciente, nuevoPersonal, registrar, sql, totp, tratamiento } from "../../scripts/lib/local.mjs";

test("la ficha y el número se crean solos, y solo al verificar el correo", async () => {
  const correo = correoNuevo();
  const c = cliente();
  await c.auth.signUp({ email: correo, password: CLAVE, options: { data: { nombre: "Lucía", apellidos: "Prueba", version_privacidad: "v1", titular: "representante" } } });
  expect(await sql("select 1 from pacientes where correo = $1", [correo])).toEqual([]);
  expect((await c.auth.signInWithPassword({ email: correo, password: CLAVE })).error).not.toBeNull();
  expect((await c.auth.verifyOtp({ email: correo, token: await codigoCorreo(correo), type: "signup" })).error).toBeNull();
  const { data } = await c.from("pacientes").select("*").single();
  expect(data).toMatchObject({ nombre: "Lucía", apellidos: "Prueba", correo });
  expect(data.numero).toMatch(/^AV-\d{4,}$/);
  expect((await c.from("consentimientos").select("tipo, valor").order("id")).data).toEqual([
    { tipo: "privacidad", valor: null }, { tipo: "tratamiento_datos_salud", valor: null }, { tipo: "declaracion_titular", valor: "representante" }]);
});

test("el número sigue el orden de registro, sin repetirse en altas simultáneas", async () => {
  const antes = (await sql("select ultimo from privado.contador_pacientes"))[0].ultimo;
  const altas = await Promise.all(Array.from({ length: 6 }, () => nuevoPaciente())), n = altas.map((x) => Number(x.ficha.numero.slice(3)));
  expect(new Set(n).size).toBe(6);
  expect(Math.min(...n)).toBeGreaterThan(antes);
  const siguiente = await nuevoPaciente();
  expect(Number(siguiente.ficha.numero.slice(3))).toBeGreaterThan(Math.max(...n));
  expect((await siguiente.c.schema("privado").from("contador_pacientes").select("*")).error).not.toBeNull();
});

test("se rechazan contraseñas débiles", async () => {
  const options = { data: { titular: "adulto", version_privacidad: "demo-1" } };
  for (const password of ["corta12", "solamenteletras", "123456789012"])
    expect((await cliente().auth.signUp({ email: correoNuevo(), password, options })).error?.code, password).toBe("weak_password");
  expect((await cliente().auth.signUp({ email: correoNuevo(), password: "ocho1234", options })).error).toBeNull();
});

test("el registro no revela si un correo ya tiene cuenta", async () => {
  const p = await nuevoPaciente();
  const { data, error } = await cliente().auth.signUp({ email: p.correo, password: CLAVE });
  expect(error).toBeNull();
  expect(data.session).toBeNull();
});

test("una invitación exige token, correo verificado y MFA; y sirve una sola vez", async () => {
  const correo = correoNuevo("inv");
  const [{ crear_invitacion: token }] = await sql("select crear_invitacion($1, 'profesional')", [correo]);
  expect(await sql("select 1 from privado.invitaciones where correo = $1 and encode(huella_token,'escape') like '%' || $2 || '%'", [correo, token])).toEqual([]);

  const x = await registrar({ origen: "equipo" }, correo);
  expect((await x.c.from("pacientes").select("*")).data).toEqual([]);
  expect((await x.c.rpc("aceptar_invitacion", { p_token: token })).error).not.toBeNull(); // todavía sin MFA
  await activarMfa(x.c);
  expect((await x.c.rpc("aceptar_invitacion", { p_token: "0".repeat(64) })).error).not.toBeNull();

  const intruso = await registrar({ origen: "equipo" });
  await activarMfa(intruso.c);
  expect((await intruso.c.rpc("aceptar_invitacion", { p_token: token })).error).not.toBeNull(); // otro correo

  expect((await x.c.rpc("aceptar_invitacion", { p_token: token })).data).toBe("profesional");
  expect((await x.c.rpc("aceptar_invitacion", { p_token: token })).error).not.toBeNull();
  expect((await x.c.rpc("mi_perfil_personal")).data).toHaveLength(1);
});

test("las invitaciones caducadas o anuladas no valen", async () => {
  const admin = await nuevoPersonal("administrador");
  const correo = correoNuevo("cad");
  const { data: token } = await admin.c.rpc("crear_invitacion", { p_correo: correo, p_rol: "profesional" });
  const x = await registrar({ origen: "equipo" }, correo);
  await activarMfa(x.c);
  await sql("update privado.invitaciones set caduca_en = now() - interval '1 second' where correo = $1", [correo]);
  expect((await x.c.rpc("aceptar_invitacion", { p_token: token })).error).not.toBeNull();
  const { data: token2 } = await admin.c.rpc("crear_invitacion", { p_correo: correo, p_rol: "profesional" });
  const id = (await admin.c.rpc("listar_invitaciones")).data.find((i) => i.correo === correo).id;
  await admin.c.rpc("anular_invitacion", { p_id: id });
  expect((await x.c.rpc("aceptar_invitacion", { p_token: token2 })).error).not.toBeNull();
});

test("desactivar a alguien corta su acceso al instante, con el token todavía vigente", async () => {
  const [admin, pro] = await Promise.all([nuevoPersonal("administrador"), nuevoPersonal()]);
  expect((await pro.c.from("personal").select("id")).data.length).toBeGreaterThan(0);
  expect((await admin.c.rpc("cambiar_acceso", { p_id: pro.uid, p_rol: "profesional", p_activo: false })).error).toBeNull();
  expect((await pro.c.from("personal").select("id")).data).toEqual([]);
  expect((await pro.c.auth.refreshSession()).error).not.toBeNull();
  expect((await admin.c.rpc("cambiar_acceso", { p_id: admin.uid, p_rol: "profesional", p_activo: true })).error).not.toBeNull();
});

test("revocar la sesión de un paciente también es inmediato", async () => {
  const [admin, p] = await Promise.all([nuevoPersonal("administrador"), nuevoPaciente()]);
  await admin.c.rpc("revocar_sesiones", { p_id: p.uid });
  expect((await p.c.from("pacientes").select("id")).data).toEqual([]);
});

test("una sesión del equipo caduca a las 12 horas", async () => {
  const pro = await nuevoPersonal();
  await sql("update auth.sessions set created_at = now() - interval '13 hours' where user_id = $1", [pro.uid]);
  expect((await pro.c.from("personal").select("id")).data).toEqual([]);
});

test("cinco contraseñas falsas bloquean la cuenta, incluso con la buena", async () => {
  const p = await nuevoPaciente();
  for (let i = 0; i < 5; i++) await cliente().auth.signInWithPassword({ email: p.correo, password: "incorrecta-incorrecta-1" });
  expect((await cliente().auth.signInWithPassword({ email: p.correo, password: CLAVE })).error).not.toBeNull();
  await sql("update privado.intentos set bloqueado_hasta = now() where clave = $1", [`clave:${p.uid}`]);
  expect((await cliente().auth.signInWithPassword({ email: p.correo, password: CLAVE })).error).toBeNull();
  expect((await sql("select count(*)::int n from auditoria where actor_id = $1 and accion = 'clave_incorrecta'", [p.uid]))[0].n).toBe(5);
});

test("el bloqueo no revela si un correo tiene cuenta", async () => {
  const p = await nuevoPaciente();
  const respuestas = async (email) => { const r = []; for (let i = 0; i < 7; i++) { const { error: e } = await cliente().auth.signInWithPassword({ email, password: "incorrecta-incorrecta-1" }); r.push([e.status, e.code, e.message]); } return r; };
  expect(await respuestas(p.correo)).toEqual(await respuestas(correoNuevo("inexistente")));
});

test("cinco códigos MFA falsos bloquean el segundo factor", async () => {
  const pro = await nuevoPersonal();
  const c = cliente();
  await c.auth.signInWithPassword({ email: pro.correo, password: CLAVE });
  for (let i = 0; i < 5; i++) await c.auth.mfa.challengeAndVerify({ factorId: pro.factor, code: "000000" });
  expect((await c.auth.mfa.challengeAndVerify({ factorId: pro.factor, code: totp(pro.secreto) })).error).not.toBeNull();
});

test("recuperar la contraseña no se salta el MFA del equipo", async () => {
  const pro = await nuevoPersonal();
  const c = cliente();
  await c.auth.resetPasswordForEmail(pro.correo);
  expect((await c.auth.verifyOtp({ email: pro.correo, token: await codigoCorreo(pro.correo, "Código para cambiar"), type: "recovery" })).error).toBeNull();
  expect((await c.from("personal").select("id")).data).toEqual([]);
  expect((await c.auth.updateUser({ password: "otra-clave-distinta-2026" })).error).not.toBeNull();
});

test("cerrar una cuenta borra lo que no debe conservarse y bloquea lo que sí", async () => {
  const [admin, pro, sin, con] = await Promise.all([nuevoPersonal("administrador"), nuevoPersonal(), nuevoPaciente(), nuevoPaciente()]);
  await pro.c.rpc("atender_paciente", { p_paciente: con.ficha.id });
  expect((await pro.c.rpc("guardar_tratamiento", { p: tratamiento(con.ficha.id) })).error).toBeNull();
  expect((await admin.c.rpc("cerrar_cuenta_paciente", { p_paciente: sin.ficha.id })).data).toBe("eliminada");
  expect((await admin.c.rpc("cerrar_cuenta_paciente", { p_paciente: con.ficha.id })).data).toBe("bloqueada");
  expect(await sql("select 1 from pacientes where id = $1", [sin.ficha.id])).toEqual([]);
  expect(await sql("select 1 from auth.users where id = any($1)", [[sin.uid, con.uid]])).toEqual([]);
  expect((await pro.c.from("pacientes").select("id").eq("id", con.ficha.id)).data).toEqual([]);
  expect((await admin.c.from("pacientes").select("id").eq("id", con.ficha.id)).data).toHaveLength(1);
  expect((await con.c.from("tratamientos").select("id")).data).toEqual([]);
});

test("quien pierde el autenticador solo vuelve con una invitación nueva", async () => {
  const [admin, pro] = await Promise.all([nuevoPersonal("administrador"), nuevoPersonal()]);
  expect((await pro.c.rpc("reiniciar_acceso", { p_id: admin.uid })).error).not.toBeNull();
  const { data: token, error } = await admin.c.rpc("reiniciar_acceso", { p_id: pro.uid });
  expect(error).toBeNull();
  expect((await pro.c.from("personal").select("id")).data).toEqual([]);
  const c = cliente();
  await c.auth.signInWithPassword({ email: pro.correo, password: CLAVE });
  await activarMfa(c);
  expect((await c.from("personal").select("id")).data).toEqual([]); // contraseña + MFA propio no bastan
  expect((await c.rpc("aceptar_invitacion", { p_token: token })).data).toBe("profesional");
  expect((await c.rpc("mi_perfil_personal")).data).toHaveLength(1);
});
