import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fechaClinica, uuid } from "@augevision/core";
import { exigirPersonal } from "@/lib/sesion";
import { Editor } from "../editor";
export const metadata: Metadata = { title: "Tratamiento" };
export default async function Editar({ params }: PageProps<"/tratamientos/[id]">) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const { bd } = await exigirPersonal();
  const [{ data: t }, { data: videos }] = await Promise.all([
    bd.from("tratamientos").select("*, pacientes(nombre, apellidos), observaciones(texto), ejercicios(*)").eq("id", id).maybeSingle(),
    bd.from("videos").select("id, titulo, descripcion, duracion_s").eq("estado", "listo").order("titulo").limit(500)]);
  if (!t) notFound();
  return <Editor key={t.actualizado_en} paciente={{ id: t.paciente_id, nombre: `${t.pacientes?.nombre} ${t.pacientes?.apellidos}` }} videos={videos ?? []} hoy={fechaClinica()} estado={t.estado}
    inicial={{ id: t.id, paciente_id: t.paciente_id, titulo: t.titulo, indicaciones: t.indicaciones, observaciones: t.observaciones?.texto ?? "", fecha_inicio: t.fecha_inicio, fecha_fin: t.fecha_fin, asignar: false,
      ejercicios: t.ejercicios.filter((e) => !e.retirado_en).sort((a, b) => a.orden - b.orden).map((e) => ({ id: e.id, video_id: e.video_id, titulo: e.titulo, descripcion: e.descripcion, instrucciones: e.instrucciones, indicaciones: e.indicaciones, duracion_min: e.duracion_min, repeticiones: e.repeticiones, dias_semana: e.dias_semana, veces_dia: e.veces_dia })) }} />;
}
