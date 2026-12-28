import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cuestionario, esSeccion, SECCIONES, uuid } from "@augevision/core";
import { exigirPersonal } from "@/lib/sesion";
import { Imagen } from "@/components/marca";
import { Cuerpo } from "@/components/cuerpo";
import { Icono } from "@/components/iconos";
export async function generateMetadata({ params }: PageProps<"/clinica/[seccion]">): Promise<Metadata> { const { seccion } = await params; return { title: esSeccion(seccion) ? SECCIONES[seccion].titulo : "La clínica" }; }

const Borrador = ({ si }: { si: boolean }) => si ? <span className="estado borrador">Borrador</span> : null;
export default async function Apartado({ params, searchParams }: PageProps<"/clinica/[seccion]">) {
  const { seccion } = await params, pac = uuid.safeParse((await searchParams).paciente).data;
  if (!esSeccion(seccion)) notFound();
  const { bd, admin } = await exigirPersonal();
  const { data, error } = await bd.from("contenidos").select("*").eq("seccion", seccion).order("orden").order("titulo");
  if (error) throw new Error("No se ha podido cargar el apartado");
  const s = SECCIONES[seccion], url = (slug: string) => `/clinica/${seccion}/${slug}${pac ? `?paciente=${pac}` : ""}`;
  const paciente = pac && (await bd.from("pacientes").select("nombre, apellidos").eq("id", pac).maybeSingle()).data;
  return (
    <>
      <Link className="miga" href={paciente ? `/pacientes/${pac}` : "/clinica"}><Icono n="volver" />{paciente ? `Ficha de ${paciente.nombre} ${paciente.apellidos}` : "La clínica"}</Link>
      <header className="cabecera"><div><h1>{s.titulo}</h1><p>{s.texto}</p></div>{admin && <Link className="boton suave" href={`/clinica/${seccion}/nuevo`}><Icono n="mas" />Añadir</Link>}</header>
      {!data.length ? <div className="hoja vacio">Este apartado todavía no tiene contenido.{admin ? " Pulsa «Añadir» para crear el primero." : ""}</div>
        : seccion === "preguntas" ? <div className="hoja preguntas">{data.map((x) => <details key={x.id} name="preguntas" id={x.slug}><summary><span>{x.titulo}</span><Borrador si={!x.publicado} /></summary><Cuerpo texto={x.cuerpo} nivel={3} />{admin && <Link href={`${url(x.slug)}/editar`}>Editar</Link>}</details>)}</div>
        : seccion === "equipo" ? <><Imagen n="equipo" clase="imagen panoramica" alt="El equipo de Augevisión en el centro" urgente /><ul className="personas">{data.map((x, i) => <li key={x.id}><Link href={url(x.slug)}><Imagen n={x.imagen} semilla={i + 2} alt={`Retrato de ${x.titulo}`} /><h2>{x.titulo}</h2><p>{x.resumen}</p><Borrador si={!x.publicado} /></Link></li>)}</ul></>
        : seccion === "instalaciones" ? <ul className="galeria">{data.map((x, i) => <li key={x.id}><Link href={url(x.slug)}><Imagen n={x.imagen} semilla={i + 2} alt="" urgente={i < 2} /><span>{x.titulo}<Borrador si={!x.publicado} /></span></Link></li>)}</ul>
        : seccion === "cuestionarios" ? <ul className="tarjetas tests">{data.map((x, i) => <li key={x.id}><Link className="hoja" href={url(x.slug)}><Imagen n={x.imagen} semilla={i * 7 + 3} clase="lente chica" alt="" /><div><h2>{x.titulo}</h2><p>{x.resumen}</p><small>{cuestionario(x.cuerpo).total} signos</small><Borrador si={!x.publicado} /></div></Link></li>)}</ul>
        : <ul className={`articulos ${seccion}`}>{data.map((x, i) => <li key={x.id}><Link href={url(x.slug)}><Imagen n={x.imagen} semilla={i * 5 + 2} alt="" urgente={i < 2} /><div><h2>{x.titulo}</h2><p>{x.resumen}</p><Borrador si={!x.publicado} /></div></Link></li>)}</ul>}
    </>
  );
}
