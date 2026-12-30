// Captcha en Supabase Auth, con las claves de prueba de Cloudflare. Se lanza con `npm run test:captcha`.
import { beforeAll, expect, test } from "vitest";
import { CLAVE, clienteSinFicha, codigoCorreo, correoNuevo, FICHA_PRUEBA, nuevoPaciente } from "../../scripts/lib/local.mjs";

let ana;
beforeAll(async () => { ana = await nuevoPaciente(); });
const datos = { nombre: "Prueba", apellidos: "Ficticia", titular: "adulto", version_privacidad: "demo-1" }, si = { captchaToken: FICHA_PRUEBA };
const rechazado = ({ error }) => expect(error?.code).toBe("captcha_failed");

test("sin comprobar que hay una persona no se crea cuenta, ni se entra, ni se piden códigos", async () => {
  const a = clienteSinFicha().auth, email = correoNuevo();
  rechazado(await a.signUp({ email, password: CLAVE, options: { data: datos } }));
  rechazado(await a.signInWithPassword({ email: ana.correo, password: CLAVE }));
  rechazado(await a.resetPasswordForEmail(ana.correo));
  rechazado(await a.resend({ type: "signup", email }));
  rechazado(await a.signInWithOtp({ email: ana.correo }));
});
test("sin ficha se responde lo mismo exista o no la cuenta y sea o no buena la contraseña", async () => {
  const r = async (email, password) => { const { error: e } = await clienteSinFicha().auth.signInWithPassword({ email, password }); return [e.status, e.code, e.message]; };
  const base = await r(ana.correo, CLAVE);
  expect(await r(ana.correo, "incorrecta-1")).toEqual(base);
  expect(await r(correoNuevo(), "incorrecta-1")).toEqual(base);
});
test("con la ficha se crea la cuenta, se confirma el correo y se entra", async () => {
  const c = clienteSinFicha(), email = correoNuevo();
  expect((await c.auth.signUp({ email, password: CLAVE, options: { ...si, data: datos } })).error).toBeNull();
  expect((await c.auth.verifyOtp({ email, token: await codigoCorreo(email), type: "signup" })).error).toBeNull();
  expect((await clienteSinFicha().auth.signInWithPassword({ email, password: CLAVE, options: si })).error).toBeNull();
  expect((await clienteSinFicha().auth.resetPasswordForEmail(email, si)).error).toBeNull();
});
test("renovar la sesión abierta no pide otra comprobación", async () => {
  const { data } = await ana.c.auth.getSession();
  expect((await clienteSinFicha().auth.refreshSession({ refresh_token: data.session.refresh_token })).error).toBeNull();
});
