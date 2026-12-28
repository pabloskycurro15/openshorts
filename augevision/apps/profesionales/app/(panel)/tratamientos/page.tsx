import type { Metadata } from "next";
import Link from "next/link";
import { fechaLegible } from "@augevision/core";
import { exigirPersonal } from "@/lib/sesion";
import { NOMBRE_ESTADO } from "@/lib/datos";
export const metadata: Metadata = { title: "Tratamientos" };
const POR_PAGINA = 40;
export default async function Tratamientos({ searchParams }: PageProps<"/tratamientos">) {
  const { bd } = await exigirPersonal();
  const s = await searchParams, pedido = String(s.estado ?? "activo"), pagina = Math.min(1e6, Math.max(0, Math.trunc(Number(s.pagina)) || 0));
  const estado = (pedido in NOMBRE_ESTADO ? pedido : "activo") as keyof typeof NOMBRE_ESTADO;
  const { data } = await bd.from("tratamientos").select("id, titulo, estado, fecha_inicio, fecha_fin, pacientes(id, nombre, apellidos), ejercicios(id, retirado_en)").eq("estado", estado).order("actualizado_en", { ascending: false }).order("id").range(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);
  return (
    <>
      <header className="cabecera"><h1>Tratamientos</h1><Link className="boton" href="/tratamientos/nuevo">Nuevo tratamiento</Link></header>
      <nav className="filtros" aria-label="Filtrar">{Object.entries(NOMBRE_ESTADO).map(([k, v]) => <Link key={k} href={`/tratamientos?estado=${k}`} aria-current={k === estado ? "true" : undefined}>{v}</Link>)}</nav>
      {data?.length ? <div className="hoja tabla"><table><thead><tr><th>Tratamiento</th><th>Paciente</th><th>Ejercicios</th><th>Inicio</th><th>Fin</th></tr></thead>
        <tbody>{data.slice(0, POR_PAGINA).map((t) => <tr key={t.id}><td data-l="Tratamiento"><Link className="fila" href={`/tratamientos/${t.id}`}><b>{t.titulo}</b></Link></td><td data-l="Paciente"><Link href={`/pacientes/${t.pacientes?.id}`}>{t.pacientes?.nombre} {t.pacientes?.apellidos}</Link></td><td data-l="Ejercicios">{t.ejercicios.filter((e) => !e.retirado_en).length}</td><td data-l="Inicio">{fechaLegible(t.fecha_inicio)}</td><td data-l="Fin">{t.fecha_fin ? fechaLegible(t.fecha_fin) : "Sin fecha"}</td></tr>)}</tbody></table></div>
        : <div className="hoja vacio">No hay tratamientos en este estado entre tus pacientes.</div>}
      <nav className="paginas" aria-label="Páginas">{pagina > 0 && <Link href={`/tratamientos?estado=${estado}&pagina=${pagina - 1}`}>Anteriores</Link>}{(data?.length ?? 0) > POR_PAGINA && <Link href={`/tratamientos?estado=${estado}&pagina=${pagina + 1}`}>Siguientes</Link>}</nav>
    </>
  );
}
