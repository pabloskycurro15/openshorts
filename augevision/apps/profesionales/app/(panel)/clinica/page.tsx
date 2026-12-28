import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { coincide, enlaceTelefono, fragmento, SECCIONES, seccionesOrden } from "@augevision/core";
import { exigirPersonal } from "@/lib/sesion";
import { Imagen } from "@/components/marca";
import { Icono } from "@/components/iconos";
export const metadata: Metadata = { title: "La clínica" };

export default async function Clinica({ searchParams }: PageProps<"/clinica">) {
  const q = String((await searchParams).q ?? "").trim().slice(0, 100), { bd } = await exigirPersonal();
  const [{ data, error }, { data: c }] = await Promise.all([
    bd.from("contenidos").select(`id, seccion, slug, titulo, publicado${q ? ", resumen, cuerpo" : ""}` as "id, seccion, slug, titulo, publicado, resumen, cuerpo").order("orden"), bd.from("clinica").select("*").single()]);
  if (error) throw new Error("No se ha podido cargar la información");
  const hallados = q ? data.filter((x) => coincide(`${x.titulo} ${x.resumen} ${x.cuerpo}`, q)).sort((a, b) => Number(coincide(b.titulo, q)) - Number(coincide(a.titulo, q))) : [];
  return (
    <>
      <header className="cabecera"><div><h1>La clínica</h1><p>Todo lo que hacemos y cómo lo explicamos, a mano durante la consulta.</p></div>
        <Form action="/clinica" className="buscador" role="search"><Icono n="buscar" /><input name="q" type="search" defaultValue={q} placeholder="Ambliopía, prismas, lentillas…" aria-label="Buscar en la clínica" /><button className="boton">Buscar</button></Form>
      </header>
      {q ? <section className="hoja"><h2>{hallados.length ? `${hallados.length} ${hallados.length === 1 ? "resultado" : "resultados"} para «${q}»` : `Nada coincide con «${q}»`}</h2>
        {hallados.length ? <ul className="lista resultados">{hallados.map((x) => <li key={x.id}><Link href={`/clinica/${x.seccion}/${x.slug}`}><span><small>{SECCIONES[x.seccion].titulo}</small><b>{x.titulo}</b><span>{fragmento(`${x.resumen}\n${x.cuerpo}`, q)}</span></span><Icono n="ir" /></Link></li>)}</ul> : <p className="vacio">Prueba con una sola palabra o recorre los apartados.</p>}
        <Link href="/clinica">Ver todos los apartados</Link></section>
        : <ul className="lentes">{seccionesOrden.map((s, i) => { const n = data.filter((x) => x.seccion === s).length; return (
          <li key={s}><Link href={`/clinica/${s}`}><Imagen n={SECCIONES[s].foto} clase="lente" alt="" urgente={i < 4} /><div><h2>{SECCIONES[s].titulo}</h2><p>{SECCIONES[s].texto}</p><small>{n} {n === 1 ? "ficha" : "fichas"}</small></div></Link></li>); })}</ul>}
      {c && <section className="contacto-franja"><div><h2>Dónde estamos</h2><p>{c.direccion}</p></div>
        <div className="acciones"><a className="boton claro" href={enlaceTelefono(c.telefono)}><Icono n="contacto" />{c.telefono}</a><Link className="boton velo" href="/clinica/contacto">Todos los datos</Link></div></section>}
    </>
  );
}
