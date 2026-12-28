import type { Session } from "@supabase/supabase-js";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { dias, fechaClinica, mascota, situacionHoy, sumarDias, type Plan, type Pauta } from "@augevision/core";
import { descartarSesionHeredada } from "./almacen";
import { conEjemplo, olvidarEjemplo } from "./ejemplo";
import { olvidarMovil, registrarMovil } from "./avisos";
import { CLAVE_SESION, supabase } from "./supabase";

async function cargar() {
  const hoy = fechaClinica();
  const [p, t, e, r, q, c] = await Promise.all([
    supabase.from("pacientes").select("*").maybeSingle(),
    supabase.from("tratamientos").select("id, titulo, indicaciones, estado, fecha_inicio, fecha_fin, pausas").order("fecha_inicio", { ascending: false }),
    supabase.from("ejercicios").select("*, videos(ruta, duracion_s)").order("orden"),
    supabase.from("realizaciones").select("id, ejercicio_id, fecha, completado_en").gte("fecha", sumarDias(hoy, -62)).order("completado_en", { ascending: false }).limit(500),
    supabase.from("cuestionarios").select("id, contenido_id, titulo, marcados, total, origen, creado_en").order("creado_en", { ascending: false }).limit(50),
    supabase.from("solicitudes_cita").select("*").eq("estado", "confirmada").order("cita_en", { ascending: false }).limit(10),
  ]);
  if (p.error || t.error || e.error || r.error || q.error || c.error) throw new Error("red");
  return { hoy, paciente: p.data, planes: t.data as unknown as (Plan & { titulo: string; indicaciones: string })[], ejercicios: e.data as (Pauta & (typeof e.data)[number])[], hechas: r.data, cuestionarios: q.data, citas: c.data };
}
export type Datos = Awaited<ReturnType<typeof cargar>>;
type Valor = { lista: boolean; sesion: Session | null; datos: Datos | null; fallo: boolean; recargar: () => Promise<void>; salir: () => Promise<void> };
const Contexto = createContext<Valor | null>(null);
export const useSesion = () => use(Contexto)!;

export function Sesion({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<Session | null>(null);
  const [lista, setLista] = useState(false);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [fallo, setFallo] = useState(false);
  const usuario = sesion?.user.id;

  useEffect(() => {
    let baja: (() => void) | undefined, viva = true;
    void descartarSesionHeredada(CLAVE_SESION).catch(() => {}).then(() => {
      if (!viva) return;
      const { data } = supabase.auth.onAuthStateChange((_, s) => { setSesion(s); setLista(true); if (!s) { olvidarEjemplo(); setDatos(null); } });
      baja = () => data.subscription.unsubscribe();
    });
    return () => { viva = false; baja?.(); };
  }, []);

  const recargar = useCallback(async () => {
    try {
      const d = await cargar();
      if (!d.paciente) {
        // Sin ficha visible: la sesión se ha revocado o es una cuenta del equipo.
        const { data } = await supabase.rpc("pertenezco_al_equipo");
        if (data !== null) await supabase.auth.signOut({ scope: "local" });
        return;
      }
      setDatos(conEjemplo(d)); setFallo(false);
    } catch { setFallo(true); }
  }, []);

  useEffect(() => {
    if (!usuario) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void recargar(); void registrarMovil().catch(() => {});
    const s = AppState.addEventListener("change", (e) => { if (e === "active") void recargar(); });
    return () => s.remove();
  }, [usuario, recargar]);

  const salir = useCallback(async () => { await olvidarMovil().catch(() => {}); await supabase.auth.signOut({ scope: "local" }); }, []);
  const valor = useMemo(() => ({ lista, sesion, datos, fallo, recargar, salir }), [lista, sesion, datos, fallo, recargar, salir]);
  return <Contexto value={valor}>{children}</Contexto>;
}

/** Cómo está Auge según los días completos de las últimas nueve semanas, que son las que se cargan. */
export function useMascota() {
  const { datos } = useSesion();
  return useMemo(() => {
    if (!datos) return null;
    const desde = sumarDias(datos.hoy, -62), ds = dias(datos.ejercicios, datos.planes, datos.hechas, desde, datos.hoy), m = mascota(ds), n = m.etapa ? "más" : "";
    // Si todo lo cargado está completo y el plan viene de antes, la racha es más larga de lo que se ve.
    const larga = m.racha > 0 && m.racha >= ds.filter((d) => d.previstas && (d.fecha < datos.hoy || d.hechas >= d.previstas)).length && datos.planes.some((p) => p.fecha_inicio < desde);
    return { ...m, seguidos: m.racha ? `${larga ? "Más de " : ""}${m.racha} ${m.racha === 1 ? "día seguido" : "días seguidos"}` : "Empieza tu racha",
      meta: m.faltan ? `Completa ${m.faltan} ${m.faltan === 1 ? "día" : "días"}${n && ` ${n}`} y Auge ${m.estrena}` : "Auge está en su mejor forma" };
  }, [datos]);
}
/** Ejercicios vigentes con su situación de hoy. */
export function useHoy() {
  const { datos } = useSesion();
  return useMemo(() => {
    if (!datos) return null;
    const plan = new Map(datos.planes.map((p) => [p.id, p]));
    const vigentes = datos.ejercicios.filter((e) => !e.retirado_en && ["activo", "pausado"].includes(plan.get(e.tratamiento_id)?.estado ?? ""))
      .map((e) => ({ ...e, plan: plan.get(e.tratamiento_id)!, ...situacionHoy(e, plan.get(e.tratamiento_id), datos.hechas, datos.hoy) }));
    const total = vigentes.reduce((s, e) => s + e.total, 0), hecho = vigentes.reduce((s, e) => s + Math.min(e.hecho, e.total), 0);
    return { vigentes, total, hecho, activos: datos.planes.filter((p) => p.estado === "activo"), pausados: datos.planes.filter((p) => p.estado === "pausado") };
  }, [datos]);
}
export type EjercicioHoy = NonNullable<ReturnType<typeof useHoy>>["vigentes"][number];
