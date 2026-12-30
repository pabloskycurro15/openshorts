// Ayudas para pruebas y datos de demostración. Solo funcionan contra el Supabase local.
import { createHmac, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";

export const estado = JSON.parse(execFileSync("npx", ["supabase", "status", "-o", "json"], {
  encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], cwd: new URL("../..", import.meta.url) }));
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(estado.API_URL)) throw new Error("Solo se permite el entorno local");

export const CLAVE = "clave-larga-de-prueba-2026";
export const bd = new pg.Pool({ connectionString: estado.DB_URL, max: 3 });
export const sql = async (texto, valores) => (await bd.query(texto, valores)).rows;
// Con el captcha de prueba encendido (scripts/captcha-local.mjs), las ayudas mandan la ficha que acepta la clave de prueba de Cloudflare.
export const FICHA_PRUEBA = "XXXX.DUMMY.TOKEN.XXXX";
const conFicha = (url, o = {}) => {
  if (typeof o.body !== "string" || !/\/auth\/v1\/(signup|token\?grant_type=password|recover|resend)/.test(String(url))) return fetch(url, o);
  return fetch(url, { ...o, body: JSON.stringify({ ...JSON.parse(o.body), gotrue_meta_security: { captcha_token: FICHA_PRUEBA } }) });
};
export const clienteSinFicha = () => createClient(estado.API_URL, estado.PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
export const cliente = () => createClient(estado.API_URL, estado.PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false }, ...(process.env.CAPTCHA_LOCAL && { global: { fetch: conFicha } }) });
export const correoNuevo = (p = "p") => `${p}-${randomUUID().slice(0, 8)}@ejemplo.test`;

export function totp(secreto, ahora = Date.now()) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secreto.replace(/=+$/, "")].map((c) => A.indexOf(c).toString(2).padStart(5, "0")).join("");
  const clave = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(Math.floor(ahora / 30000)));
  const h = createHmac("sha1", clave).update(t).digest(); const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0");
}

export async function codigoCorreo(correo, asunto = "") {
  for (let i = 0; i < 200; i++) {
    const r = await (await fetch(`${estado.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${correo}" ${asunto && `subject:"${asunto}"`}`)}`)).json();
    if (r.messages?.length) {
      const m = await (await fetch(`${estado.MAILPIT_URL}/api/v1/message/${r.messages[0].ID}`)).json();
      const c = m.HTML.match(/>(\d{6})</)?.[1];
      if (c) return c;
    }
    await new Promise((s) => setTimeout(s, 100));
  }
  throw new Error(`Sin código para ${correo}`);
}
const ok = ({ data, error }) => { if (error) throw error; return data; };

export async function registrar(datos = {}, correo = correoNuevo()) {
  const c = cliente();
  ok(await c.auth.signUp({ email: correo, password: CLAVE, options: { data: { nombre: "Prueba", apellidos: "Ficticia", titular: "adulto", version_privacidad: "demo-1", ...datos } } }));
  ok(await c.auth.verifyOtp({ email: correo, token: await codigoCorreo(correo), type: "signup" }));
  return { c, correo, uid: (await c.auth.getUser()).data.user.id };
}
export async function nuevoPaciente(datos, correo) {
  const p = await registrar(datos, correo);
  const ficha = ok(await p.c.from("pacientes").select("*").single());
  return { ...p, ficha };
}
export async function activarMfa(c) {
  const f = ok(await c.auth.mfa.enroll({ factorType: "totp" }));
  ok(await c.auth.mfa.challengeAndVerify({ factorId: f.id, code: totp(f.totp.secret) }));
  return { factor: f.id, secreto: f.totp.secret };
}
export async function nuevoPersonal(rol = "profesional", datos = {}, correo = correoNuevo("e")) {
  const [{ crear_invitacion: token }] = await sql("select public.crear_invitacion($1, $2)", [correo, rol]);
  const p = await registrar({ origen: "equipo", ...datos }, correo);
  const mfa = await activarMfa(p.c);
  ok(await p.c.rpc("aceptar_invitacion", { p_token: token }));
  return { ...p, ...mfa };
}
export const ejercicio = (x = {}) => ({ titulo: "Seguimiento de lápiz", duracion_min: 5, repeticiones: 10, dias_semana: [1, 2, 3, 4, 5, 6, 7], veces_dia: 1, ...x });
export const tratamiento = (paciente_id, x = {}) => ({ paciente_id, titulo: "Plan de convergencia", fecha_inicio: "2026-01-01", ejercicios: [ejercicio()], asignar: true, ...x });

/** Auth carga sus plantillas de correo unos segundos después de arrancar. */
export async function esperarCorreo() {
  for (let i = 0; i < 30; i++) {
    const correo = correoNuevo("arranque");
    await cliente().auth.signUp({ email: correo, password: CLAVE, options: { data: { origen: "equipo" } } });
    await new Promise((s) => setTimeout(s, 500));
    const r = await (await fetch(`${estado.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${correo}"`)}`)).json();
    if (r.messages?.[0]?.Subject.startsWith("Tu código")) return;
  }
  throw new Error("Auth no ha cargado las plantillas de correo");
}
