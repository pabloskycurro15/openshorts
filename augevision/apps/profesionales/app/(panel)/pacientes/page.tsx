import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { fechaClinica, fechaLegible, sumarDias } from "@augevision/core";
import { exigirPersonal } from "@/lib/sesion";
import { IrisDato } from "@/components/iris";
import { Icono } from "@/components/iconos";
export const metadata: Metadata = { title: "Pacientes" };

const FILTROS = { todos: "Todos", mios: "Los que atiendo", nuevos: "Nuevos", sin_plan: "Sin tratamiento" };
const POR_PAGINA = 40;
export default async function Pacientes({ searchParams }: PageProps<"/pacientes">) {
  const s = await searchParams, q = String(s.q ?? "").slice(0, 100), filtro = String(s.filtro ?? "todos"), pagina = Math.min(1e6, Math.max(0, Math.trunc(Number(s.pagina)) || 0));
  const { bd } = await exigirPersonal();
  // Uno de más, para saber si hay página siguiente.
  const { data, error } = await bd.rpc("buscar_pacientes", { p_texto: q, p_filtro: filtro, p_limite: POR_PAGINA + 1, p_salto: pagina * POR_PAGINA });
  if (error) throw new Error("No se han podido cargar los pacientes");
  const seg = await bd.rpc("cumplimiento_pacientes", { p_ids: data.map((p) => p.id!), p_desde: sumarDias(fechaClinica(), -6) });
  if (seg.error) throw new Error("No se ha podido cargar el seguimiento");
  const semana = new Map(seg.data.map((x) => [x.paciente_id, x.cumplimiento]));
  const url = (x: object) => `/pacientes?${new URLSearchParams({ ...(q && { q }), filtro, ...x })}`;
  return (
    <>
      <header className="cabecera"><h1>Pacientes</h1>
        <Form action="/pacientes" className="buscador" role="search"><Icono n="buscar" /><input name="q" type="search" defaultValue={q} placeholder="Nombre, correo o número" aria-label="Buscar pacientes" /><input type="hidden" name="filtro" value={filtro} /><button className="boton">Buscar</button></Form>
      </header>
      <nav className="filtros" aria-label="Filtrar">{Object.entries(FILTROS).map(([k, v]) => <Link key={k} href={url({ filtro: k })} aria-current={k === filtro ? "true" : undefined}>{v}</Link>)}</nav>
      {data.length ? (
        <div className="hoja tabla"><table>
          <thead><tr><th>Paciente</th><th>Número</th><th>Tratamientos</th><th>Última actividad</th><th>Últimos 7 días</th></tr></thead>
          <tbody>{data.slice(0, POR_PAGINA).map((p) => (
            <tr key={p.id}>
              <td data-l="Paciente"><Link className="fila" href={`/pacientes/${p.id}`}><b>{p.nombre} {p.apellidos}</b><small>{p.correo}</small></Link></td>
              <td data-l="Número" className="num">{p.numero}</td>
              {p.bloqueado_en ? <td colSpan={3}>Cuenta cerrada, datos bloqueados</td> : p.lo_atiendo || semana.has(p.id!) ? <>
                <td data-l="Tratamientos">{p.tratamientos_activos ? `${p.tratamientos_activos} activo${p.tratamientos_activos > 1 ? "s" : ""}` : "Ninguno"}</td>
                <td data-l="Última actividad">{p.ultima_actividad ? fechaLegible(fechaClinica(p.ultima_actividad)) : "Sin actividad"}</td>
                <td data-l="Últimos 7 días"><IrisDato valor={semana.get(p.id!) ?? null} /></td></>
                : <td colSpan={3} className="tenue">No lo atiendes</td>}
            </tr>))}</tbody>
        </table></div>
      ) : <div className="hoja vacio">{q || filtro !== "todos" ? "Ningún paciente coincide con la búsqueda." : "Todavía no hay pacientes. Aparecerán aquí cuando creen su cuenta en la app."}</div>}
      <nav className="paginas" aria-label="Páginas">{pagina > 0 && <Link href={url({ pagina: pagina - 1 })}>Anteriores</Link>}{data.length > POR_PAGINA && <Link href={url({ pagina: pagina + 1 })}>Siguientes</Link>}</nav>
    </>
  );
}
