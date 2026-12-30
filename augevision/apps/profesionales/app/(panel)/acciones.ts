"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { archivoVideo, claveNueva, codigo, correo, errores, falloRobots, ROBOTS, tratamiento, TIPOS_VIDEO, uuid, video, type Tratamiento } from "@augevision/core";
import { ficha } from "@/lib/robots";
import { exigirAdmin, exigirPersonal } from "@/lib/sesion";
import { fallo, type Estado } from "@/lib/resultado";

const campo = (f: FormData, n: string) => String(f.get(n) ?? "");
const NO_VALIDO: Estado = { mensaje: "Petición no válida." };

export async function atender(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirPersonal();
  const id = uuid.safeParse(campo(f, "id"));
  if (!id.success) return NO_VALIDO;
  const { error } = await bd.rpc(campo(f, "dejar") ? "dejar_de_atender" : "atender_paciente", { p_paciente: id.data });
  if (error) return fallo(error);
  revalidatePath(`/pacientes/${id.data}`);
  return { ok: true };
}

export async function guardarTratamiento(datos: Tratamiento): Promise<Estado & { id?: string }> {
  const { bd } = await exigirPersonal();
  const d = tratamiento.safeParse(datos);
  if (!d.success) return { errores: errores(d.error), mensaje: "Revisa los campos marcados." };
  const { data, error } = await bd.rpc("guardar_tratamiento", { p: d.data });
  if (error) return fallo(error);
  revalidatePath("/", "layout");
  return { ok: true, id: data };
}
export async function cambiarEstado(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirPersonal();
  const d = z.object({ id: uuid, estado: z.enum(["activo", "pausado", "finalizado"]) }).safeParse({ id: campo(f, "id"), estado: campo(f, "estado") });
  if (!d.success) return NO_VALIDO;
  const { data, error } = await bd.from("tratamientos").update({ estado: d.data.estado }).eq("id", d.data.id).select("id");
  if (error || !data.length) return fallo(error);
  revalidatePath("/", "layout");
  return { ok: true };
}

// Vídeos: se reserva la ruta, el navegador sube directo al almacén privado y el servidor valida.
export async function reservarVideo(datos: z.input<typeof archivoVideo>): Promise<Estado & { id?: string; url?: string; cabeceras?: Record<string, string> }> {
  const { bd } = await exigirPersonal();
  const d = archivoVideo.safeParse(datos);
  if (!d.success) return { errores: errores(d.error), mensaje: Object.values(errores(d.error))[0] };
  const id = crypto.randomUUID(), ruta = `${id}.${TIPOS_VIDEO[d.data.tipo_mime]}`;
  const { data: v, error } = await bd.from("videos").insert({ id, ruta, ...d.data }).select("almacen").single();
  if (error) return fallo(error);
  if (v.almacen === "r2") {
    const { data: url } = await bd.rpc("enlace_subir_video", { p_id: id });
    if (!url) { await bd.from("videos").delete().eq("id", id); return fallo(null, "No se ha podido preparar la subida."); }
    return { ok: true, id, url, cabeceras: { "if-none-match": "*" } };
  }
  const { data, error: e } = await bd.storage.from("videos").createSignedUploadUrl(ruta);
  if (e) { await bd.from("videos").delete().eq("id", id); return fallo(null, "No se ha podido preparar la subida."); }
  return { ok: true, id, url: data.signedUrl, cabeceras: { "x-upsert": "false" } };
}
export async function validarVideo(id: string): Promise<Estado> {
  const { bd } = await exigirPersonal();
  if (!uuid.safeParse(id).success) return NO_VALIDO;
  const { data, error } = await bd.functions.invoke("validar-video", { body: { id } });
  if (error || data?.estado !== "listo") {
    await bd.from("videos").delete().eq("id", id).neq("estado", "listo");
    return { mensaje: "El archivo no es un vídeo válido y se ha descartado." };
  }
  revalidatePath("/videos");
  return { ok: true };
}
export async function editarVideo(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirPersonal();
  const id = uuid.safeParse(campo(f, "id")), d = video.safeParse({ titulo: campo(f, "titulo"), descripcion: campo(f, "descripcion"), categoria_id: campo(f, "categoria_id") });
  if (!id.success) return NO_VALIDO;
  if (!d.success) return { errores: errores(d.error) };
  const { error } = await bd.from("videos").update(d.data).eq("id", id.data);
  if (error) return fallo(error);
  revalidatePath("/videos");
  return { ok: true, mensaje: "Guardado." };
}
export async function eliminarVideo(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirPersonal();
  const id = uuid.safeParse(campo(f, "id"));
  if (!id.success) return NO_VALIDO;
  // Primero la fila: si algún ejercicio lo usa, la base de datos lo impide y el archivo se conserva.
  const { data, error } = await bd.from("videos").delete().eq("id", id.data).select("ruta, almacen");
  if (error) return error.code === "23503" ? { mensaje: "Hay ejercicios que usan este vídeo. Cámbialo en ellos antes de eliminarlo." } : fallo(error);
  if (data[0]?.almacen === "r2") {
    const { data: url } = await bd.rpc("enlace_borrar_video", { p_ruta: data[0].ruta });
    if (!url || !(await fetch(url, { method: "DELETE" }).catch(() => null))?.ok) console.error("eliminarVideo: el archivo sigue en R2", data[0].ruta);
  } else if (data[0]) await bd.storage.from("videos").remove([data[0].ruta]);
  revalidatePath("/videos");
  redirect("/videos");
}
export async function enlaceVideo(id: string): Promise<string | null> {
  const { bd } = await exigirPersonal();
  if (!uuid.safeParse(id).success) return null;
  const { data } = await bd.from("videos").select("ruta, almacen").eq("id", id).eq("estado", "listo").maybeSingle();
  if (data?.almacen === "r2") return (await bd.rpc("enlace_video", { p_ruta: data.ruta })).data;
  return data ? (await bd.storage.from("videos").createSignedUrl(data.ruta, 900)).data?.signedUrl ?? null : null;
}
export async function crearCategoria(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirPersonal();
  const n = z.string().trim().min(1).max(60).safeParse(campo(f, "nombre"));
  if (!n.success) return { errores: { nombre: "Entre 1 y 60 caracteres" } };
  const { error } = await bd.from("categorias").insert({ nombre: n.data, orden: 99 });
  if (error) return fallo(error);
  revalidatePath("/videos");
  return { ok: true };
}

// Equipo
export async function invitar(_: Estado, f: FormData): Promise<Estado & { enlace?: string }> {
  const { bd } = await exigirAdmin();
  const d = z.object({ correo, rol: z.enum(["administrador", "profesional"]) }).safeParse({ correo: campo(f, "correo"), rol: campo(f, "rol") });
  if (!d.success) return { errores: errores(d.error) };
  const { data, error } = await bd.rpc("crear_invitacion", { p_correo: d.data.correo, p_rol: d.data.rol });
  if (error) return fallo(error);
  revalidatePath("/equipo");
  return { ok: true, enlace: `${process.env.URL_PUBLICA}/invitacion#t=${data}` };
}
export async function reiniciarAcceso(_: Estado, f: FormData): Promise<Estado & { enlace?: string }> {
  const { bd } = await exigirAdmin();
  const id = uuid.safeParse(campo(f, "id"));
  if (!id.success) return NO_VALIDO;
  const { data, error } = await bd.rpc("reiniciar_acceso", { p_id: id.data });
  if (error) return fallo(error);
  revalidatePath("/equipo");
  return { ok: true, enlace: `${process.env.URL_PUBLICA}/invitacion#t=${data}` };
}
export async function anularInvitacion(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirAdmin();
  const { error } = await bd.rpc("anular_invitacion", { p_id: campo(f, "id") });
  if (error) return fallo(error);
  revalidatePath("/equipo");
  return { ok: true };
}
export async function cambiarAcceso(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirAdmin();
  const d = z.object({ id: uuid, rol: z.enum(["administrador", "profesional"]), activo: z.enum(["si", "no"]) }).safeParse({ id: campo(f, "id"), rol: campo(f, "rol"), activo: campo(f, "activo") });
  if (!d.success) return NO_VALIDO;
  const { error } = await bd.rpc("cambiar_acceso", { p_id: d.data.id, p_rol: d.data.rol, p_activo: d.data.activo === "si" });
  if (error) return fallo(error);
  revalidatePath("/equipo");
  return { ok: true };
}

// Privacidad
export async function resolverSolicitud(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirAdmin();
  const d = z.object({ id: uuid, estado: z.enum(["en_curso", "resuelta", "denegada"]), respuesta: z.string().trim().max(2000) })
    .refine((x) => x.estado === "en_curso" || x.respuesta, { path: ["respuesta"], message: "Escribe la respuesta para el paciente" })
    .safeParse({ id: campo(f, "id"), estado: campo(f, "estado"), respuesta: campo(f, "respuesta") });
  if (!d.success) return { errores: errores(d.error) };
  const { error } = await bd.rpc("resolver_solicitud", { p_id: d.data.id, p_estado: d.data.estado, p_respuesta: d.data.respuesta });
  if (error) return fallo(error);
  revalidatePath("/privacidad");
  return { ok: true };
}
export async function cerrarCuenta(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirAdmin();
  const id = uuid.safeParse(campo(f, "id"));
  if (!id.success) return NO_VALIDO;
  const { error } = await bd.rpc("cerrar_cuenta_paciente", { p_paciente: id.data });
  if (error) return fallo(error);
  revalidatePath("/", "layout");
  redirect("/pacientes");
}

// Cuenta propia
export async function cambiarClave(_: Estado, f: FormData): Promise<Estado> {
  const { bd, yo } = await exigirPersonal();
  const d = z.object({ actual: z.string().min(1, "Escribe tu contraseña actual"), codigo, nueva: claveNueva }).safeParse({ actual: campo(f, "actual"), codigo: campo(f, "codigo"), nueva: campo(f, "nueva") });
  if (!d.success) return { errores: errores(d.error) };
  // Se vuelve a pedir contraseña y segundo factor: una sesión abierta no basta.
  const { error } = await bd.auth.signInWithPassword({ email: yo.correo, password: d.data.actual, options: ficha(f) });
  if (falloRobots(error)) return { mensaje: ROBOTS };
  if (error) return { errores: { actual: "No es correcta" } };
  const { data } = await bd.auth.mfa.listFactors();
  const v = data?.totp[0] && await bd.auth.mfa.challengeAndVerify({ factorId: data.totp[0].id, code: d.data.codigo });
  if (!v || v.error) return { errores: { codigo: "No es correcto o ya se ha usado" } };
  const r = await bd.auth.updateUser({ password: d.data.nueva });
  if (r.error) return { mensaje: r.error.code === "same_password" ? "Elige una contraseña distinta de la actual." : "No se ha podido cambiar." };
  await bd.auth.signOut({ scope: "others" });
  return { ok: true, mensaje: "Contraseña cambiada. Se han cerrado las demás sesiones." };
}
export async function cerrarOtras(): Promise<Estado> {
  const { bd } = await exigirPersonal();
  const { error } = await bd.auth.signOut({ scope: "others" });
  return error ? fallo(null) : { ok: true, mensaje: "Se han cerrado las demás sesiones." };
}
