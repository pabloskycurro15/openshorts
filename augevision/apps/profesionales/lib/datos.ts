import "server-only";
import { cumplimiento, dias, fechaClinica, sumarDias, type Dia, type Pauta, type Plan, type Realizacion } from "@augevision/core";
import { exigirPersonal } from "./sesion";

export type Seguimiento = { paciente_id: string; planes: (Plan & { titulo: string })[]; pautas: (Pauta & { titulo: string })[]; hechas: (Realizacion & { completado_en: string })[] };

export async function seguimiento(numDias: number, paciente?: string) {
  const { bd } = await exigirPersonal();
  const hoy = fechaClinica(), desde = sumarDias(hoy, 1 - numDias);
  const { data, error } = await bd.rpc("seguimiento", { p_desde: desde, ...(paciente && { p_paciente: paciente }) });
  if (error) throw new Error("No se ha podido cargar el seguimiento");
  const mapa = new Map<string, Seguimiento & { dias: Dia[]; cumplimiento: number | null }>();
  for (const f of data as unknown as Seguimiento[]) {
    const ds = dias(f.pautas, f.planes, f.hechas, desde, hoy);
    // Hoy no cuenta como incumplido hasta que termina el día.
    const cerrados = ds.map((d) => (d.fecha === hoy ? { ...d, previstas: Math.min(d.previstas, d.hechas) } : d));
    mapa.set(f.paciente_id, { ...f, dias: ds, cumplimiento: cumplimiento(cerrados) });
  }
  return mapa;
}
/** Lo que enseña el panel, ya calculado en la base: con miles de pacientes no se traen sus datos. */
export type PanelSemana = { media: number | null; atencion: { paciente_id: string; cumplimiento: number; con_actividad: boolean }[] };
export const NOMBRE_ESTADO = { borrador: "Borrador", activo: "Activo", pausado: "En pausa", finalizado: "Finalizado" } as const;
export const hora = (f: string) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" }).format(new Date(f));
