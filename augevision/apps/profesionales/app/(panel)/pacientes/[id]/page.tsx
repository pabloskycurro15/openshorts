import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { describirFrecuencia, fechaClinica, fechaLegible, INICIALES, diaSemana, uuid } from "@augevision/core";
import { exigirPersonal } from "@/lib/sesion";
import { hora, NOMBRE_ESTADO, seguimiento } from "@/lib/datos";
import { IrisDato } from "@/components/iris";
import { BotonAccion } from "@/components/formulario";
import { atender, cambiarEstado, cerrarCuenta } from "../../acciones";
export const metadata: Metadata = { title: "Ficha" };

export default async function Ficha({ params }: PageProps<"/pacientes/[id]">) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const { bd, admin } = await exigirPersonal();
  const { data: p } = await bd.from("resumen_pacientes").select("*").eq("id", id).maybeSingle();
  if (!p) notFound();
  const acceso = p.lo_atiendo || admin;
  if (acceso) await bd.rpc("anotar_consulta_ficha", { p_paciente: id });
  const [seg, tratamientos] = acceso ? await Promise.all([seguimiento(28, id),
    bd.from("tratamientos").select("*, ejercicios(id, titulo, dias_semana, veces_dia, duracion_min, retirado_en, orden)").eq("paciente_id", id).order("creado_en", { ascending: false })]) : [null, null];
  const s = seg?.get(id), hoy = fechaClinica(), titulos = new Map(s?.pautas.map((e) => [e.id, e.titulo]));
  const semanas = s?.dias ?? [];
  const lineas = (h: NonNullable<typeof s>["hechas"]) => <ul className="lista">{h.map((r, i) => <li key={i}><div><b>{titulos.get(r.ejercicio_id)}</b><small>{fechaLegible(r.fecha)}, {hora(r.completado_en)}</small></div></li>)}</ul>;
  return (
    <>
      <header className="ficha">
        <div><h1>{p.nombre} {p.apellidos}</h1><p className="datos"><span className="num">{p.numero}</span><span>{p.correo}</span><span>Alta: {fechaLegible(fechaClinica(p.creado_en!))}</span></p>
          {!p.bloqueado_en && <div className="acciones">
            {acceso && <Link className="boton" href={`/tratamientos/nuevo?paciente=${id}`}>Nuevo tratamiento</Link>}
            {p.lo_atiendo && <BotonAccion accion={atender} datos={{ id, dejar: "1" }}>Dejar de atender</BotonAccion>}
          </div>}
        </div>
        {s && <figure><IrisDato valor={s.cumplimiento} grande /><figcaption>cumplido en 4 semanas</figcaption></figure>}
      </header>
      {p.bloqueado_en && <p className="aviso">Cuenta cerrada. Los datos están bloqueados y se conservan solo durante el plazo legal.</p>}
      {!p.lo_atiendo && !p.bloqueado_en && <section className="hoja llamada"><div><h2>Todavía no atiendes a esta persona</h2><p>Para ver su historial y asignarle ejercicios, incorpórala a tus pacientes. El acceso queda registrado.</p></div><BotonAccion accion={atender} datos={{ id }} clase="boton">Atender a {p.nombre}</BotonAccion></section>}
      {acceso && <>
        {s && <section className="hoja"><h2>Últimas 4 semanas</h2>
          <ol className="semanas">{semanas.map((d, i) => { const est = d.previstas === 0 ? (d.hechas ? "todo" : "nada") : d.hechas >= d.previstas ? "todo" : d.hechas ? "parte" : d.fecha === hoy ? "hoy" : "falta"; return (
            <li key={d.fecha} className={`${est}${i === 0 ? ` d${diaSemana(d.fecha)}` : ""}`} title={`${fechaLegible(d.fecha)}: ${d.hechas} de ${d.previstas}`}><small>{INICIALES[diaSemana(d.fecha) - 1]} {Number(d.fecha.slice(8))}</small><b>{d.previstas || d.hechas ? `${d.hechas}/${d.previstas}` : "–"}</b></li>); })}</ol></section>}
        <section><h2>Tratamientos</h2>
          {tratamientos?.data?.length ? <div className="tarjetas">{tratamientos.data.map((t) => (
            <article key={t.id} className="hoja plan" data-estado={t.estado}>
              <header><h3><Link href={`/tratamientos/${t.id}`}>{t.titulo}</Link></h3><span className="estado">{NOMBRE_ESTADO[t.estado]}</span></header>
              <p className="tenue">Desde {fechaLegible(t.fecha_inicio).toLowerCase()}{t.fecha_fin && ` hasta ${fechaLegible(t.fecha_fin).toLowerCase()}`}</p>
              <ul>{t.ejercicios.filter((e) => !e.retirado_en).sort((a, b) => a.orden - b.orden).map((e) => <li key={e.id}><b>{e.titulo}</b><small>{e.duracion_min} min. {describirFrecuencia(e.dias_semana, e.veces_dia)}</small></li>)}</ul>
              <div className="acciones">
                {t.estado !== "finalizado" && <Link className="boton suave" href={`/tratamientos/${t.id}`}>Modificar</Link>}
                {t.estado === "borrador" && <BotonAccion accion={cambiarEstado} datos={{ id: t.id, estado: "activo" }}>Asignar</BotonAccion>}
                {t.estado === "activo" && <BotonAccion accion={cambiarEstado} datos={{ id: t.id, estado: "pausado" }}>Pausar</BotonAccion>}
                {t.estado === "pausado" && <BotonAccion accion={cambiarEstado} datos={{ id: t.id, estado: "activo" }}>Reanudar</BotonAccion>}
                {(t.estado === "activo" || t.estado === "pausado") && <BotonAccion accion={cambiarEstado} datos={{ id: t.id, estado: "finalizado" }} confirmar="Un tratamiento finalizado ya no se puede modificar. ¿Finalizar?">Finalizar</BotonAccion>}
              </div>
            </article>))}</div> : <div className="hoja vacio">Aún no tiene tratamientos.</div>}
        </section>
        <section className="hoja"><h2>Historial</h2>
          {s?.hechas.length ? <>{lineas(s.hechas.slice(0, 8))}{s.hechas.length > 8 && <details><summary>Ver las {s.hechas.length} sesiones</summary>{lineas(s.hechas.slice(8))}</details>}</> : <p className="vacio">Sin ejercicios completados en las últimas 4 semanas.</p>}
        </section>
        {admin && !p.bloqueado_en && <section className="hoja llamada"><div><h2>Cerrar la cuenta</h2><p>Retira el acceso del paciente. Si tuvo tratamientos, su ficha queda bloqueada y solo la ve administración; si no, se elimina.</p></div><BotonAccion accion={cerrarCuenta} datos={{ id }} clase="boton peligro" confirmar="Esta acción no se puede deshacer. ¿Cerrar la cuenta?">Cerrar cuenta</BotonAccion></section>}
      </>}
    </>
  );
}
