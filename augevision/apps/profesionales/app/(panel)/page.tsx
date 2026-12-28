import Link from "next/link";
import { fechaClinica, fechaLegible } from "@augevision/core";
import { exigirPersonal } from "@/lib/sesion";
import { hora, seguimiento } from "@/lib/datos";
import { Iris, IrisDato } from "@/components/iris";

export default async function Inicio() {
  const { bd, yo } = await exigirPersonal();
  const contar = { count: "exact" as const, head: true };
  const ahora = new Date();
  const hace7 = new Date(ahora.getTime() - 7 * 864e5).toISOString();
  const [total, activos, videos, nuevos, numNuevos, seg, actividad, citas] = await Promise.all([
    bd.from("pacientes").select("id", contar), bd.from("tratamientos").select("id", contar).eq("estado", "activo"),
    bd.from("videos").select("id", contar).eq("estado", "listo"),
    bd.from("resumen_pacientes").select("*").order("creado_en", { ascending: false }).limit(5),
    bd.from("pacientes").select("id", contar).gte("creado_en", hace7), seguimiento(7),
    bd.from("realizaciones").select("id, completado_en, fecha, ejercicios(titulo), paciente_id").order("completado_en", { ascending: false }).limit(7),
    bd.from("solicitudes_cita").select("id", contar).eq("estado", "pendiente"),
  ]);
  const enPlan = [...seg.values()].filter((s) => s.planes.some((p) => p.estado === "activo") && s.cumplimiento !== null);
  const media = enPlan.length ? Math.round(enPlan.reduce((a, s) => a + s.cumplimiento!, 0) / enPlan.length) : null;
  const atencion = enPlan.filter((s) => s.cumplimiento! < 60).sort((a, b) => a.cumplimiento! - b.cumplimiento!).slice(0, 5);
  const ids = [...new Set([...atencion.map((s) => s.paciente_id), ...(actividad.data ?? []).map((a) => a.paciente_id)])];
  const { data: gente } = ids.length ? await bd.from("pacientes").select("id, nombre, apellidos, numero").in("id", ids) : { data: [] };
  const quien = new Map(gente?.map((p) => [p.id, p]));
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Madrid" }).format(ahora));

  return (
    <>
      <section className="portada">
        <div>
          <h1>{h < 14 ? "Buenos días" : h < 21 ? "Buenas tardes" : "Buenas noches"}, {yo.nombre}</h1>
          <p>{media === null ? "Cuando tus pacientes empiecen sus ejercicios verás aquí cómo va la semana." : `Tus pacientes han completado el ${media} % de los ejercicios previstos en los últimos 7 días.`}</p>
          <dl>
            <div><dt>Pacientes</dt><dd>{total.count}</dd></div><div><dt>Nuevos esta semana</dt><dd>{numNuevos.count}</dd></div>
            <div><dt>Tratamientos activos</dt><dd>{activos.count}</dd></div><div><dt>Vídeos</dt><dd>{videos.count}</dd></div>
          </dl>
        </div>
        <Iris clase="iris-portada" lado={520} fibras={300} pupila={0.4} semilla={3} progreso={(media ?? 0) / 100} claro="#A9D0E3" oscuro="#D69BD0" apagado="#3F6175">
          {media !== null && <text x="260" y="284" textAnchor="middle" className="iris-cifra">{media}%</text>}
        </Iris>
      </section>
      {!!citas.count && <section className="hoja llamada"><div><h2>{citas.count === 1 ? "Hay una petición de cita" : `Hay ${citas.count} peticiones de cita`} por responder</h2><p>El paciente verá la respuesta en su app.</p></div><Link className="boton" href="/citas">Ver peticiones</Link></section>}
      <div className="columnas">
        <section className="hoja">
          <h2>Necesitan atención</h2>
          {atencion.length ? <ul className="lista">{atencion.map((s) => { const p = quien.get(s.paciente_id); return p && (
            <li key={p.id}><Link href={`/pacientes/${p.id}`}><span><b>{p.nombre} {p.apellidos}</b><small>{s.dias.some((d) => d.hechas) ? "Ha hecho menos de lo previsto" : "Sin actividad en 7 días"}</small></span><IrisDato valor={s.cumplimiento} /></Link></li>); })}</ul>
            : <p className="vacio">Nadie por debajo del 60 % esta semana.</p>}
        </section>
        <section className="hoja">
          <h2>Nuevos registros</h2>
          {nuevos.data?.length ? <ul className="lista">{nuevos.data.map((p) => (
            <li key={p.id}><Link href={`/pacientes/${p.id}`}><span><b>{p.nombre} {p.apellidos}</b><small>{p.numero}</small></span><small>{fechaLegible(fechaClinica(p.creado_en!))}</small></Link></li>))}</ul>
            : <p className="vacio">Los pacientes aparecen aquí en cuanto crean su cuenta en la app.</p>}
        </section>
      </div>
      <section className="hoja">
        <h2>Actividad reciente</h2>
        {actividad.data?.length ? <ul className="lista">{actividad.data.map((a) => { const p = quien.get(a.paciente_id); return (
          <li key={a.id}><Link href={`/pacientes/${a.paciente_id}`}><span><b>{p?.nombre} {p?.apellidos}</b> completó {a.ejercicios?.titulo}</span><small>{fechaLegible(a.fecha)}, {hora(a.completado_en)}</small></Link></li>); })}</ul>
          : <p className="vacio">Todavía no hay ejercicios completados.</p>}
      </section>
    </>
  );
}
