import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { esSeccion } from "@augevision/core";
import { exigirAdmin } from "@/lib/sesion";
import { EditorContenido } from "@/components/editor-contenido";
export const metadata: Metadata = { title: "Editar contenido" };
export default async function Editar({ params }: PageProps<"/clinica/[seccion]/[slug]/editar">) {
  const { seccion, slug } = await params;
  if (!esSeccion(seccion)) notFound();
  const { bd } = await exigirAdmin();
  const { data } = await bd.from("contenidos").select("id, seccion, titulo, resumen, cuerpo, imagen, orden, publicado").eq("seccion", seccion).eq("slug", slug).maybeSingle();
  if (!data) notFound();
  return <><header className="cabecera"><div><h1>Editar «{data.titulo}»</h1></div></header><EditorContenido volver={`/clinica/${seccion}/${slug}`} inicial={data} /></>;
}
