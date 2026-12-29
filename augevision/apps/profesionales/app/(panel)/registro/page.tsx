import type { Metadata } from "next";
import Link from "next/link";
import { fechaClinica, fechaLegible } from "@augevision/core";
import { exigirAdmin } from "@/lib/sesion";
import { hora } from "@/lib/datos";
export const metadata: Metadata = { title: "Registro de actividad" };
const CATEGORIAS = { todas: "Todo", seguridad: "Seguridad", acceso: "Consultas de fichas", datos: "Cambios" };
const ACCION: Record<string, string> = { crear: "Creó", modificar: "Modificó", eliminar: "Eliminó", consultar: "Consultó", invitar: "Invitó a", anular_invitacion: "Anuló una invitación a", revocar_sesiones: "Cerró las sesiones de", reiniciar_acceso: "Reinició el acceso de", cerrar_cuenta: "Cerró la cuenta de", clave_incorrecta: "Contraseña incorrecta en", acceso_bloqueado: "Bloqueo por intentos en", mfa_correcto: "Entró con segundo factor en", mfa_incorrecto: "Código incorrecto en", mfa_bloqueado: "Bloqueo de segundo factor en" };
const ENTIDAD: Record<string, string> = { pacientes: "una ficha", personal: "una persona del equipo", tratamientos: "un tratamiento", ejercicios: "un ejercicio", observaciones: "una observación", videos: "un vídeo", categorias: "una categoría", realizaciones: "una realización", consentimientos: "un consentimiento", equipo_paciente: "la relación con un paciente", solicitudes_privacidad: "una solicitud de privacidad", cuenta: "su cuenta", contenidos: "un contenido de la clínica", clinica: "los datos de contacto", cuestionarios: "un cuestionario", solicitudes_cita: "una petición de cita" };
export default async function Registro({ searchParams }: PageProps<"/registro">) {
  const { bd } = await exigirAdmin();
  const s = await searchParams, cat = String(s.categoria ?? "todas"), antes = Number(s.antes) || null;
  let c = bd.from("auditoria").select("*").order("id", { ascending: false }).limit(60);
  if (cat in CATEGORIAS && cat !== "todas") c = c.eq("categoria", cat);
  if (antes) c = c.lt("id", antes);
  const { data } = await c;
  const [{ data: equipo }, { data: pac }] = await Promise.all([bd.from("personal").select("id, nombre, apellidos"),
    bd.from("pacientes").select("id, numero, usuario_id").in("id", [...new Set((data ?? []).map((x) => x.paciente_id).filter((x) => x !== null))])]);
  const quien = new Map((equipo ?? []).map((p) => [p.id, `${p.nombre} ${p.apellidos}`]));
  // Una cuenta puede llevar varias fichas: se nombran todas, porque el registro guarda qué cuenta actuó.
  for (const p of pac ?? []) if (p.usuario_id) { const ya = quien.get(p.usuario_id); quien.set(p.usuario_id, ya ? `${ya}, ${p.numero}` : `Paciente ${p.numero}`); }
  const num = new Map(pac?.map((p) => [p.id, p.numero]));
  return (
    <>
      <header className="cabecera"><div><h1>Registro de actividad</h1><p>No se puede modificar ni borrar. Guarda qué ha cambiado, no su contenido.</p></div></header>
      <nav className="filtros" aria-label="Filtrar">{Object.entries(CATEGORIAS).map(([k, v]) => <Link key={k} href={`/registro?categoria=${k}`} aria-current={k === cat ? "true" : undefined}>{v}</Link>)}</nav>
      {data?.length ? <div className="hoja tabla"><table><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>Paciente</th></tr></thead><tbody>{data.map((a) => { const d = a.detalle as { columnas?: string[]; estado?: string }; return (
        <tr key={a.id}><td data-l="Cuándo">{fechaLegible(fechaClinica(a.ocurrido_en))}, {hora(a.ocurrido_en)}</td><td data-l="Quién">{(a.actor_id && quien.get(a.actor_id)) || (a.actor === "sistema" ? "Sistema" : `Cuenta ${a.actor_id?.slice(0, 8)}`)}</td>
          <td data-l="Qué">{ACCION[a.accion] ?? a.accion} {ENTIDAD[a.entidad ?? ""] ?? a.entidad}{d.columnas && <small>{d.columnas.join(", ").replaceAll("_", " ")}{d.estado && `: ${d.estado}`}</small>}</td>
          <td data-l="Paciente" className="num">{a.paciente_id && (num.has(a.paciente_id) ? <Link href={`/pacientes/${a.paciente_id}`}>{num.get(a.paciente_id)}</Link> : "Eliminado")}</td></tr>); })}</tbody></table></div> : <div className="hoja vacio">Sin entradas.</div>}
      {data?.length === 60 && <nav className="paginas"><Link href={`/registro?categoria=${cat}&antes=${data.at(-1)!.id}`}>Anteriores</Link></nav>}
    </>
  );
}
