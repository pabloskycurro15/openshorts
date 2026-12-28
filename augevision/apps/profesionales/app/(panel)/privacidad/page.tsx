import type { Metadata } from "next";
import Link from "next/link";
import { fechaClinica, fechaLegible, sumarDias, TIPO_SOLICITUD } from "@augevision/core";
import { exigirAdmin } from "@/lib/sesion";
import { Resolver } from "./resolver";
export const metadata: Metadata = { title: "Privacidad" };
const ESTADO = { recibida: "Recibida", en_curso: "En curso", resuelta: "Resuelta", denegada: "Denegada" };
export default async function Privacidad() {
  const { bd } = await exigirAdmin();
  const { data } = await bd.from("solicitudes_privacidad").select("*, pacientes(id, nombre, apellidos, numero)").order("creada_en", { ascending: false }).limit(200);
  const abiertas = data?.filter((s) => s.estado === "recibida" || s.estado === "en_curso") ?? [], cerradas = data?.filter((s) => !abiertas.includes(s)) ?? [];
  const quien = (s: (typeof abiertas)[number]) => <Link href={`/pacientes/${s.pacientes?.id}`}>{s.pacientes?.nombre} {s.pacientes?.apellidos}</Link>;
  return (
    <>
      <header className="cabecera"><div><h1>Derechos de los pacientes</h1><p>El plazo general para responder es de un mes desde la solicitud.</p></div></header>
      {abiertas.length ? abiertas.map((s) => <section className="hoja" key={s.id}><h2>{TIPO_SOLICITUD[s.tipo]}</h2><p>{quien(s)}, {s.pacientes?.numero}. {ESTADO[s.estado]}. Responder antes del {fechaLegible(sumarDias(fechaClinica(s.creada_en), 30)).toLowerCase()}.</p>{s.detalle && <blockquote>{s.detalle}</blockquote>}<Resolver id={s.id} /></section>) : <div className="hoja vacio">No hay solicitudes pendientes.</div>}
      {!!cerradas.length && <section className="hoja"><h2>Cerradas</h2><ul className="lista">{cerradas.map((s) => <li key={s.id}><div><span><b>{TIPO_SOLICITUD[s.tipo]}</b><small>{quien(s)}</small></span><small>{ESTADO[s.estado]}: {fechaLegible(fechaClinica(s.resuelta_en!)).toLowerCase()}</small></div></li>)}</ul></section>}
    </>
  );
}
