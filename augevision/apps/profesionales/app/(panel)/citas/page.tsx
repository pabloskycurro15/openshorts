import type { Metadata } from "next";
import Link from "next/link";
import { enlaceTelefono, ESTADO_CITA, fechaClinica, fechaLegible, FRANJA_CITA, MOTIVO_CITA } from "@augevision/core";
import { exigirPersonal } from "@/lib/sesion";
import { hora } from "@/lib/datos";
import { Icono } from "@/components/iconos";
import { Responder } from "./responder";
export const metadata: Metadata = { title: "Citas" };
export default async function Citas() {
  const { bd } = await exigirPersonal();
  const campos = "*, pacientes(id, nombre, apellidos, numero), personal(nombre, apellidos)" as const;
  const [pend, conf, hist] = await Promise.all([bd.from("solicitudes_cita").select(campos).eq("estado", "pendiente").order("creada_en"),
    bd.from("solicitudes_cita").select(campos).eq("estado", "confirmada").gte("cita_en", new Date().toISOString()).order("cita_en"),
    bd.from("solicitudes_cita").select(campos).neq("estado", "pendiente").order("resuelta_en", { ascending: false }).limit(20)]);
  if (pend.error || conf.error || hist.error) throw new Error("No se han podido cargar las citas");
  const nombre = (c: (typeof pend.data)[number]) => c.pacientes && <Link href={`/pacientes/${c.pacientes.id}`}>{c.pacientes.nombre} {c.pacientes.apellidos}</Link>;
  const minimo = `${fechaClinica()}T00:00`;
  return (
    <>
      <header className="cabecera"><div><h1>Citas</h1><p>Los pacientes piden cita desde la app. Al responder, lo ven allí con el día y la hora.</p></div></header>
      <section><h2>Por responder</h2>{pend.data.length ? <div className="tarjetas">{pend.data.map((c) => (
        <article key={c.id} className="hoja cita"><header><h3>{nombre(c)}</h3><small>{fechaLegible(fechaClinica(c.creada_en))}, {hora(c.creada_en)}</small></header>
          <p><b>{MOTIVO_CITA[c.motivo as keyof typeof MOTIVO_CITA]}</b>. {FRANJA_CITA[c.franja as keyof typeof FRANJA_CITA]}.</p>{c.comentario && <blockquote>{c.comentario}</blockquote>}
          <a className="telefono" href={enlaceTelefono(c.telefono)}><Icono n="contacto" />{c.telefono}</a><Responder id={c.id} minimo={minimo} /></article>))}</div>
        : <div className="hoja vacio">No hay peticiones pendientes.</div>}</section>
      <section className="hoja"><h2>Próximas citas</h2>{conf.data.length ? <ul className="lista">{conf.data.map((c) => <li key={c.id}><div><span><b>{nombre(c)}</b><small>{MOTIVO_CITA[c.motivo as keyof typeof MOTIVO_CITA]}</small></span><b className="num">{fechaLegible(fechaClinica(c.cita_en!))}, {hora(c.cita_en!)}</b></div></li>)}</ul> : <p className="vacio">Las citas confirmadas aparecerán aquí.</p>}</section>
      {hist.data.length > 0 && <section className="hoja"><h2>Últimas respuestas</h2><ul className="lista">{hist.data.map((c) => <li key={c.id}><div><span><b>{nombre(c)}</b><small>{ESTADO_CITA[c.estado]}{c.personal ? ` por ${c.personal.nombre} ${c.personal.apellidos}` : ""}</small></span><small>{fechaLegible(fechaClinica(c.resuelta_en ?? c.creada_en))}</small></div></li>)}</ul></section>}
    </>
  );
}
