import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { esSeccion, SECCIONES } from "@augevision/core";
import { exigirAdmin } from "@/lib/sesion";
import { EditorContenido } from "@/components/editor-contenido";
export const metadata: Metadata = { title: "Añadir contenido" };
export default async function Nuevo({ params }: PageProps<"/clinica/[seccion]/nuevo">) {
  const { seccion } = await params;
  if (!esSeccion(seccion)) notFound();
  const { bd } = await exigirAdmin();
  const { data } = await bd.from("contenidos").select("orden").eq("seccion", seccion).order("orden", { ascending: false }).limit(1);
  return <><header className="cabecera"><div><h1>Añadir a {SECCIONES[seccion].titulo.toLowerCase()}</h1></div></header>
    <EditorContenido volver={`/clinica/${seccion}`} inicial={{ seccion, titulo: "", resumen: "", cuerpo: "", imagen: null, orden: Math.min(9999, (data?.[0]?.orden ?? 0) + 10), publicado: false }} /></>;
}
