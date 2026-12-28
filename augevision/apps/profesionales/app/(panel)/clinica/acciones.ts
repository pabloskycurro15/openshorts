"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { aSlug, contenido, datosClinica, errores, momentoClinica, uuid } from "@augevision/core";
import { exigirAdmin, exigirPersonal } from "@/lib/sesion";
import { fallo, type Estado } from "@/lib/resultado";

const campo = (f: FormData, n: string) => String(f.get(n) ?? "");
const NO_VALIDO: Estado = { mensaje: "Petición no válida." }, REVISA = "Revisa los campos marcados.";

export async function guardarContenido(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirAdmin();
  const id = campo(f, "id"), d = contenido.safeParse({ ...Object.fromEntries(["seccion", "titulo", "resumen", "cuerpo", "imagen", "orden"].map((n) => [n, campo(f, n)])), publicado: f.get("publicado") === "on" });
  if (id && !uuid.safeParse(id).success) return NO_VALIDO;
  if (!d.success) return { errores: errores(d.error), mensaje: REVISA };
  // La dirección se fija al crear: cambiar el título no rompe enlaces. «nuevo» es una ruta de la aplicación.
  const slug = [aSlug(d.data.titulo)].map((s) => (!s || s === "nuevo" ? `${s || "contenido"}-1` : s))[0]!;
  const { data, error } = id ? await bd.from("contenidos").update(d.data).eq("id", id).select("seccion, slug") : await bd.from("contenidos").insert({ ...d.data, slug }).select("seccion, slug");
  if (error?.code === "23505") return { errores: { titulo: "Ya hay un contenido con este título en ese apartado" }, mensaje: REVISA };
  if (error || !data[0]) return fallo(error);
  revalidatePath("/clinica", "layout");
  redirect(`/clinica/${data[0].seccion}/${data[0].slug}?guardado=1`);
}
export async function eliminarContenido(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirAdmin();
  const id = uuid.safeParse(campo(f, "id"));
  if (!id.success) return NO_VALIDO;
  const { data, error } = await bd.from("contenidos").delete().eq("id", id.data).select("seccion");
  if (error || !data[0]) return fallo(error, "No se ha podido eliminar.");
  revalidatePath("/clinica", "layout");
  redirect(`/clinica/${data[0].seccion}`);
}
export async function guardarContacto(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirAdmin();
  const d = datosClinica.safeParse(Object.fromEntries(["direccion", "telefono", "movil", "correo", "web", "facebook", "instagram", "mapa"].map((n) => [n, campo(f, n)])));
  if (!d.success) return { errores: errores(d.error), mensaje: REVISA };
  const { data, error } = await bd.from("clinica").update(d.data).eq("id", 1).select("id");
  if (error || !data.length) return fallo(error);
  revalidatePath("/clinica", "layout");
  return { ok: true, mensaje: "Guardado. Los pacientes ya ven los datos nuevos." };
}

export async function guardarCuestionario(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirPersonal();
  const d = z.object({ contenido: uuid, paciente: uuid, marcados: z.array(z.string().max(300)).max(80) }).safeParse({ contenido: campo(f, "contenido"), paciente: campo(f, "paciente"), marcados: f.getAll("marcado") });
  if (!d.success) return campo(f, "paciente") ? NO_VALIDO : { errores: { paciente: "Elige a quién corresponde" }, mensaje: "Falta elegir el paciente." };
  const { error } = await bd.rpc("registrar_cuestionario", { p_contenido: d.data.contenido, p_marcados: d.data.marcados, p_paciente: d.data.paciente });
  if (error) return fallo(error);
  revalidatePath(`/pacientes/${d.data.paciente}`);
  redirect(`/pacientes/${d.data.paciente}#cuestionarios`);
}

export async function responderCita(_: Estado, f: FormData): Promise<Estado> {
  const { bd } = await exigirPersonal();
  const id = uuid.safeParse(campo(f, "id")), confirmar = campo(f, "estado") === "confirmada", respuesta = campo(f, "respuesta").trim();
  if (!id.success) return NO_VALIDO;
  if (respuesta.length > 500) return { errores: { respuesta: "Máximo 500 caracteres" }, mensaje: REVISA };
  const cuando = momentoClinica(campo(f, "cuando"));
  if (confirmar && (!cuando || cuando.getTime() < Date.now())) return { errores: { cuando: "Elige un día y una hora que no hayan pasado" }, mensaje: REVISA };
  const { error } = await bd.rpc("responder_cita", { p_id: id.data, p_confirmar: confirmar, p_respuesta: respuesta, ...(confirmar && { p_cuando: cuando!.toISOString() }) });
  if (error) return fallo(error);
  revalidatePath("/", "layout");
  return { ok: true };
}
