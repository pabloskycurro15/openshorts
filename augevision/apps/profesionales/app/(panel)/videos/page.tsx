import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { uuid } from "@augevision/core";
import { exigirPersonal } from "@/lib/sesion";
import { Iris } from "@/components/iris";
import { Icono } from "@/components/iconos";
import { Subir } from "./subir";
import { Detalle } from "./detalle";
import { Categoria } from "./categoria";
export const metadata: Metadata = { title: "Vídeos" };
const duracion = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");

export default async function Videos({ searchParams }: PageProps<"/videos">) {
  const { bd } = await exigirPersonal();
  const s = await searchParams, cat = uuid.safeParse(s.categoria).data, q = String(s.q ?? "").slice(0, 80), ver = uuid.safeParse(s.ver).data;
  let consulta = bd.from("videos").select("id, titulo, descripcion, categoria_id, duracion_s, tamano_bytes, tipo_mime, creado_en").eq("estado", "listo").order("creado_en", { ascending: false }).limit(200);
  if (cat) consulta = consulta.eq("categoria_id", cat);
  if (q) consulta = consulta.ilike("titulo", `%${q.replace(/[\\%_]/g, "\\$&")}%`);
  const [{ data: videos }, { data: categorias }, abierto] = await Promise.all([consulta, bd.from("categorias").select("*").order("orden").order("nombre"),
    ver ? bd.from("videos").select("id, titulo, descripcion, categoria_id, tamano_bytes").eq("id", ver).eq("estado", "listo").maybeSingle() : null]);
  const nombre = new Map(categorias?.map((c) => [c.id, c.nombre]));
  const url = (x: Record<string, string>) => `/videos?${new URLSearchParams({ ...(cat && { categoria: cat }), ...(q && { q }), ...x })}`;
  return (
    <>
      <header className="cabecera"><h1>Biblioteca de vídeos</h1>
        <Form action="/videos" className="buscador" role="search"><Icono n="buscar" /><input name="q" type="search" defaultValue={q} placeholder="Título" aria-label="Buscar vídeos" />{cat && <input type="hidden" name="categoria" value={cat} />}<button className="boton">Buscar</button></Form></header>
      <Subir categorias={categorias ?? []} />
      <nav className="filtros" aria-label="Categorías"><Link href="/videos" aria-current={!cat ? "true" : undefined}>Todos</Link>{categorias?.map((c) => <Link key={c.id} href={`/videos?categoria=${c.id}`} aria-current={c.id === cat ? "true" : undefined}>{c.nombre}</Link>)}<Categoria /></nav>
      {videos?.length ? <ul className="videos">{videos.map((v) => (
        <li key={v.id}><Link href={url({ ver: v.id })} scroll={false}>
          <span className="cartel"><Iris lado={260} fibras={110} semilla={parseInt(v.id.slice(0, 6), 16)} pupila={0.2 + (parseInt(v.id.slice(-2), 16) / 255) * 0.3} claro="#BFE0EF" oscuro="#E0B0DB" /><i>{duracion(v.duracion_s)}</i></span>
          <b>{v.titulo}</b><small>{(v.categoria_id && nombre.get(v.categoria_id)) || "Sin categoría"}</small></Link></li>))}</ul>
        : <div className="hoja vacio">{q || cat ? "Ningún vídeo coincide." : "La biblioteca está vacía. Sube el primer vídeo para poder usarlo en un tratamiento."}</div>}
      {abierto?.data && <Detalle key={abierto.data.id} video={abierto.data} categorias={categorias ?? []} volver={url({})} />}
    </>
  );
}
