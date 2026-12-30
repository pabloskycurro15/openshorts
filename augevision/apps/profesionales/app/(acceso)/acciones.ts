"use server";
import { redirect } from "next/navigation";
import { claveNueva, codigo, correo as esquemaCorreo, errores, falloRobots, nombre, apellidos, ROBOTS } from "@augevision/core";
import { z } from "zod";
import { ficha } from "@/lib/robots";
import { clienteServidor } from "@/lib/supabase";
import type { Estado } from "@/lib/resultado";

const demasiados = "Demasiados intentos. Espera 15 minutos y vuelve a probar.";
const campo = (f: FormData, n: string) => String(f.get(n) ?? "");

export async function entrar(_: Estado, f: FormData): Promise<Estado> {
  const d = z.object({ correo: esquemaCorreo, clave: z.string().min(1, "Escribe tu contraseña").max(200) })
    .safeParse({ correo: campo(f, "correo"), clave: campo(f, "clave") });
  if (!d.success) return { errores: errores(d.error) };
  const bd = await clienteServidor();
  const { error } = await bd.auth.signInWithPassword({ email: d.data.correo, password: d.data.clave, options: ficha(f) });
  if (falloRobots(error)) return { mensaje: ROBOTS };
  // Mismo mensaje exista o no la cuenta.
  if (error) return { mensaje: error.status === 429 || error.code === "over_request_rate_limit" ? demasiados : "El correo o la contraseña no son correctos. Tras cinco fallos hay que esperar 15 minutos." };
  redirect("/segundo-factor");
}

export async function verificarFactor(_: Estado, f: FormData): Promise<Estado> {
  const c = codigo.safeParse(campo(f, "codigo"));
  if (!c.success) return { errores: { codigo: "Son 6 cifras" } };
  const bd = await clienteServidor();
  const { data } = await bd.auth.mfa.listFactors();
  const factor = data?.totp[0];
  if (!factor) return { mensaje: "Esta cuenta no tiene segundo factor. Pide a administración una invitación nueva." };
  const { error } = await bd.auth.mfa.challengeAndVerify({ factorId: factor.id, code: c.data });
  if (error) return { mensaje: /intentos/i.test(error.message) ? demasiados : "El código no es correcto o ha caducado." };
  const { data: perfil } = await bd.rpc("mi_perfil_personal");
  if (!perfil?.length) { await bd.auth.signOut(); return { mensaje: "Esta cuenta no tiene acceso al área de profesionales." }; }
  redirect("/");
}

export async function salir() {
  await (await clienteServidor()).auth.signOut({ scope: "local" });
  redirect("/acceso");
}

export async function pedirCodigoClave(_: Estado, f: FormData): Promise<Estado> {
  const c = esquemaCorreo.safeParse(campo(f, "correo"));
  if (!c.success) return { errores: { correo: "Escribe un correo válido" } };
  const { error } = await (await clienteServidor()).auth.resetPasswordForEmail(c.data, ficha(f));
  if (falloRobots(error)) return { mensaje: ROBOTS };
  return { ok: true, mensaje: "Si hay una cuenta con ese correo, te hemos enviado un código de 6 cifras." };
}

// Con MFA activo, Auth exige aal2 para cambiar la contraseña: correo + autenticador.
export async function cambiarClaveConCodigo(_: Estado, f: FormData): Promise<Estado> {
  const d = z.object({ correo: esquemaCorreo, codigo, factor: codigo, clave: claveNueva })
    .safeParse({ correo: campo(f, "correo"), codigo: campo(f, "codigo"), factor: campo(f, "factor"), clave: campo(f, "clave") });
  if (!d.success) return { errores: errores(d.error) };
  const bd = await clienteServidor();
  const mal: Estado = { mensaje: "Alguno de los códigos no es correcto o ha caducado. Pide uno nuevo." };
  const { error } = await bd.auth.verifyOtp({ email: d.data.correo, token: d.data.codigo, type: "recovery" });
  if (error) return mal;
  const { data } = await bd.auth.mfa.listFactors();
  const factor = data?.totp[0];
  const v = factor && await bd.auth.mfa.challengeAndVerify({ factorId: factor.id, code: d.data.factor });
  if (!v || v.error) { await bd.auth.signOut(); return mal; }
  const r = await bd.auth.updateUser({ password: d.data.clave });
  await bd.auth.signOut({ scope: "global" });
  if (r.error) return { mensaje: r.error.code === "same_password" ? "Elige una contraseña distinta de la anterior." : "No se ha podido cambiar la contraseña." };
  redirect("/acceso?clave=cambiada");
}

// Invitación: cuenta → código del correo → autenticador → aceptar.
export async function invitacionCuenta(_: Estado, f: FormData): Promise<Estado> {
  const d = z.object({ nombre, apellidos, correo: esquemaCorreo, clave: claveNueva })
    .safeParse(Object.fromEntries(["nombre", "apellidos", "correo", "clave"].map((k) => [k, campo(f, k)])));
  if (!d.success) return { errores: errores(d.error) };
  const { data, error } = await (await clienteServidor()).auth.signUp({ email: d.data.correo, password: d.data.clave,
    options: { ...ficha(f), data: { nombre: d.data.nombre, apellidos: d.data.apellidos, origen: "equipo" } } });
  if (falloRobots(error)) return { mensaje: ROBOTS };
  return error ? { mensaje: "No se ha podido crear la cuenta. Espera un momento y vuelve a intentarlo." } : { ok: true, dentro: !!data.session };
}
export async function invitacionEntrar(_: Estado, f: FormData): Promise<Estado> {
  const c = esquemaCorreo.safeParse(campo(f, "correo"));
  const { error } = await (await clienteServidor()).auth.signInWithPassword({ email: c.data ?? "", password: campo(f, "clave"), options: ficha(f) });
  if (falloRobots(error)) return { mensaje: ROBOTS };
  return error ? { mensaje: "El correo o la contraseña no son correctos." } : { ok: true };
}
export async function invitacionCorreo(_: Estado, f: FormData): Promise<Estado> {
  const c = codigo.safeParse(campo(f, "codigo")), e = esquemaCorreo.safeParse(campo(f, "correo"));
  if (!c.success || !e.success) return { errores: { codigo: "Son 6 cifras" } };
  const { error } = await (await clienteServidor()).auth.verifyOtp({ email: e.data, token: c.data, type: "signup" });
  return error ? { mensaje: "El código no es correcto o ha caducado." } : { ok: true };
}
export async function nuevoFactor(): Promise<{ id: string; qr: string; secreto: string } | null> {
  const bd = await clienteServidor();
  const { data: lista } = await bd.auth.mfa.listFactors();
  // Un factor a medias (recarga de página) impediría crear otro.
  for (const f of lista?.all.filter((x) => x.status === "unverified") ?? []) await bd.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await bd.auth.mfa.enroll({ factorType: "totp", issuer: "Augevisión" });
  return error ? null : { id: data.id, qr: data.totp.qr_code, secreto: data.totp.secret };
}
export async function invitacionAceptar(_: Estado, f: FormData): Promise<Estado> {
  const c = codigo.safeParse(campo(f, "codigo"));
  if (!c.success) return { errores: { codigo: "Son 6 cifras" } };
  const bd = await clienteServidor();
  const { error } = await bd.auth.mfa.challengeAndVerify({ factorId: campo(f, "factor"), code: c.data });
  if (error) return { mensaje: "El código no coincide. Comprueba la hora de tu móvil y prueba con el siguiente." };
  const r = await bd.rpc("aceptar_invitacion", { p_token: campo(f, "token") });
  if (r.error) return { mensaje: r.error.code === "22023" ? r.error.message : "La invitación no es válida o ha caducado. Pide otra a administración." };
  redirect("/");
}
