import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { apartados, aSlug, CUESTIONARIO_DE, cuestionario, esSeccion, fechaClinica, fechaLegible, SECCIONES, uuid } from "@augevision/core";
import { exigirPersonal } from "@/lib/sesion";
import { Imagen } from "@/components/marca";
import { Cuerpo } from "@/components/cuerpo";
import { Icono } from "@/components/iconos";
import { BotonAccion } from "@/components/formulario";
import { eliminarContenido } from "../../acciones";
import { Rellenar } from "./rellenar";
export const metadata: Metadata = { title: "La clínica" };

export default async function Contenido({ params, searchParams }: PageProps<"/clinica/[seccion]/[slug]">) {
  const { seccion, slug } = await params, s = await searchParams;
  if (!esSeccion(seccion)) notFound();
  const { bd, admin } = await exigirPersonal();
  const [{ data: x }, { data: hermanos }] = await Promise.all([bd.from("contenidos").select("*, personal(nombre, apellidos)").eq("seccion", seccion).eq("slug", slug).maybeSingle(),
    bd.from("contenidos").select("slug, titulo").eq("seccion", seccion).order("orden").order("titulo")]);
  if (!x) notFound();
  const i = hermanos?.findIndex((h) => h.slug === slug) ?? -1, sig = hermanos && hermanos.length > 1 ? hermanos[(i + 1) % hermanos.length] : null;
  const indice = apartados(x.cuerpo).flatMap((a) => (a.titulo ? [a.titulo] : [])), test = CUESTIONARIO_DE[`${seccion}/${slug}`], esTest = seccion === "cuestionarios";
  // Solo los pacientes que atiende quien está mirando: es lo que la base de datos le dejará guardar.
  const { data: mios } = esTest ? await bd.from("resumen_pacientes").select("id, nombre, apellidos, numero").eq("lo_atiendo", true).is("bloqueado_en", null).order("nombre") : { data: null };
  const pac = uuid.safeParse(s.paciente).data;
  return (
    <>
      <Link className="miga" href={`/clinica/${seccion}${pac ? `?paciente=${pac}` : ""}`}><Icono n="volver" />{SECCIONES[seccion].titulo}</Link>
      {s.guardado && <p className="aviso bien" role="status">Guardado.{x.publicado ? " Los pacientes ya lo ven en la app." : " Sigue en borrador: solo lo ve el equipo."}</p>}
      <article className={`articulo ${seccion}`}>
        <header><div><h1>{x.titulo}</h1>{x.resumen && <p>{x.resumen}</p>}
          <div className="acciones">{!x.publicado && <span className="estado borrador">Borrador</span>}
            {test && <Link className="boton" href={`/clinica/cuestionarios/${test}`}><Icono n="cuestionarios" />Abrir el cuestionario</Link>}
            {admin && <Link className="boton suave" href={`/clinica/${seccion}/${slug}/editar`}><Icono n="editar" />Editar</Link>}</div></div>
          <Imagen n={x.imagen} semilla={x.titulo.length} alt={seccion === "equipo" ? `Retrato de ${x.titulo}` : undefined} urgente /></header>
        {esTest ? <Rellenar id={x.id} {...cuestionario(x.cuerpo)} pacientes={mios ?? []} elegido={mios?.some((p) => p.id === pac) ? pac! : ""} />
          : x.cuerpo && <div className="lectura">{indice.length > 2 && <nav aria-label="En esta página"><b>En esta página</b>{indice.map((t) => <a key={t} href={`#${aSlug(t)}`}>{t}</a>)}</nav>}<Cuerpo texto={x.cuerpo} /></div>}
      </article>
      <footer className="pie-articulo">{sig && <Link href={`/clinica/${seccion}/${sig.slug}`}><small>Siguiente</small><b>{sig.titulo}</b><Icono n="ir" /></Link>}
        {admin && <div><small>{x.personal ? `Última edición: ${x.personal.nombre} ${x.personal.apellidos}, ${fechaLegible(fechaClinica(x.actualizado_en)).toLowerCase()}` : "Texto inicial tomado de la web de la clínica"}</small>
          <BotonAccion accion={eliminarContenido} datos={{ id: x.id }} clase="enlace mal" confirmar={`«${x.titulo}» desaparecerá también de la app de pacientes. Los cuestionarios ya respondidos se conservan. ¿Eliminar?`}>Eliminar</BotonAccion></div>}</footer>
    </>
  );
}
