import type { Metadata } from "next";
import Link from "next/link";
import { fechaClinica, uuid } from "@augevision/core";
import { exigirPersonal } from "@/lib/sesion";
import { Editor } from "../editor";
export const metadata: Metadata = { title: "Nuevo tratamiento" };
export default async function Nuevo({ searchParams }: PageProps<"/tratamientos/nuevo">) {
  const { bd } = await exigirPersonal();
  const id = uuid.safeParse((await searchParams).paciente);
  const { data: mios } = await bd.rpc("buscar_pacientes", { p_filtro: "mios" }).limit(500);
  const p = mios?.find((x) => x.id === id.data) ?? (id.success ? (await bd.from("resumen_pacientes").select("*").eq("id", id.data).maybeSingle()).data : null);
  if (!p) return (
    <><header className="cabecera"><h1>¿Para quién es el tratamiento?</h1></header>
      {mios?.length ? <ul className="hoja lista">{mios.map((x) => <li key={x.id}><Link href={`/tratamientos/nuevo?paciente=${x.id}`}><b>{x.nombre} {x.apellidos}</b><small>{x.numero}</small></Link></li>)}</ul>
        : <div className="hoja vacio">Todavía no atiendes a nadie. <Link href="/pacientes">Busca a un paciente</Link> y pulsa «Atender».</div>}</>
  );
  const { data: videos } = await bd.from("videos").select("id, titulo, descripcion, duracion_s").eq("estado", "listo").order("titulo").limit(500);
  return <Editor paciente={{ id: p.id!, nombre: `${p.nombre} ${p.apellidos}` }} videos={videos ?? []} hoy={fechaClinica()} />;
}
