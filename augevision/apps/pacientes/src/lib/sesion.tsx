import type { Session } from "@supabase/supabase-js";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { dias, esPremio, fechaClinica, mascota, proximosAvisos, situacionHoy, sumarDias, type Database, type Plan, type Pauta } from "@augevision/core";
import { almacen, descartarSesionHeredada } from "./almacen";
import { conCalma } from "./calma";
import { conEjemplo, olvidarEjemplo } from "./ejemplo";
import { olvidarMovil, programarRecordatorios, registrarMovil } from "./avisos";
import { CLAVE_SESION, supabase } from "./supabase";

type Tabla<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
/** Lo que devuelve `mi_inicio`: una sola petición con todo lo que se ve al abrir. */
type Inicio = {
  pacientes: Tabla<"pacientes">[]; tratamientos: (Plan & { paciente_id: string; titulo: string; indicaciones: string })[]; ejercicios: Tabla<"ejercicios">[];
  videos: { id: string; ruta: string; duracion_s: number }[]; realizaciones: Record<string, [fecha: string, completado_en: string][]>;
  cuestionarios: Pick<Tabla<"cuestionarios">, "id" | "paciente_id" | "contenido_id" | "titulo" | "marcados" | "total" | "origen" | "creado_en">[]; citas: Tabla<"solicitudes_cita">[];
};
/** Todas las fichas de la cuenta, cada una con lo suyo. Quién puede ver qué lo decide la base de datos. */
async function cargar() {
  const hoy = fechaClinica(), { data, error } = await conCalma(() => supabase.rpc("mi_inicio", { p_desde: sumarDias(hoy, -62) }, { get: true }).retry(false), 1);
  if (error) throw new Error("red");
  const x = data as unknown as Inicio, video = new Map(x.videos.map(({ id, ...v }) => [id, v]));
  return x.pacientes.map((paciente) => {
    const de = <X extends { paciente_id: string }>(l: X[]) => l.filter((y) => y.paciente_id === paciente.id);
    const ejercicios = de(x.ejercicios).map((e) => ({ ...e, videos: video.get(e.video_id ?? "") ?? null })) as (Pauta & Tabla<"ejercicios"> & { videos: Omit<Inicio["videos"][number], "id"> | null })[];
    const hechas = ejercicios.flatMap((e) => (x.realizaciones[e.id] ?? []).map(([fecha, completado_en], i) => ({ id: `${e.id}-${i}`, ejercicio_id: e.id, fecha, completado_en })));
    return { hoy, paciente, planes: de(x.tratamientos), ejercicios, hechas: hechas.sort((y, z) => Date.parse(z.completado_en) - Date.parse(y.completado_en)), cuestionarios: de(x.cuestionarios), citas: de(x.citas) };
  });
}
export type Datos = Awaited<ReturnType<typeof cargar>>[number];
type Valor = {
  lista: boolean; sesion: Session | null; fallo: boolean; recargar: () => Promise<void>; salir: () => Promise<void>;
  /** Lo de la persona elegida: es lo único que enseñan las pantallas. */
  datos: Datos | null;
  personas: Datos["paciente"][]; elegir: (paciente: string) => void;
};
/** Al volver a la app no se pide otra vez lo que se acaba de cargar. */
const RECIENTE = 60_000;
const Contexto = createContext<Valor | null>(null), NADIE: Datos["paciente"][] = [], PERSONA = "persona";
export const useSesion = () => use(Contexto)!;

export function Sesion({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<Session | null>(null);
  const [lista, setLista] = useState(false);
  const [de, setDe] = useState<{ usuario: string; todas: Datos[] } | null>(null);
  const [elegida, setElegida] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false), cargado = useRef({ en: 0, hoy: "" });
  const usuario = sesion?.user.id, todas = de && de.usuario === usuario ? de.todas : null, datos = todas?.find((d) => d.paciente.id === elegida) ?? todas?.[0] ?? null;

  useEffect(() => {
    let baja: (() => void) | undefined, viva = true;
    void descartarSesionHeredada(CLAVE_SESION).then(() => almacen.getItem(PERSONA)).then((x) => { if (viva && x) setElegida(x); }).catch(() => {}).then(() => {
      if (!viva) return;
      const { data } = supabase.auth.onAuthStateChange((_, s) => { setSesion(s); setLista(true); if (!s) { olvidarEjemplo(); setDe(null); } });
      baja = () => data.subscription.unsubscribe();
    });
    return () => { viva = false; baja?.(); };
  }, []);

  const recargar = useCallback(async () => {
    if (!usuario) return;
    try {
      const fichas = await cargar();
      if (!fichas.length) {
        // Sin ficha visible: la sesión se ha revocado o es una cuenta del equipo.
        const { data } = await supabase.rpc("pertenezco_al_equipo");
        if (data !== null) await supabase.auth.signOut({ scope: "local" });
        return;
      }
      cargado.current = { en: Date.now(), hoy: fichas[0]!.hoy }; setDe({ usuario, todas: fichas.map(conEjemplo) }); setFallo(false);
    } catch { setFallo(true); }
  }, [usuario]);

  useEffect(() => {
    if (!usuario) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void recargar(); void registrarMovil().catch(() => {});
    const s = AppState.addEventListener("change", (e) => { if (e === "active" && (Date.now() - cargado.current.en > RECIENTE || cargado.current.hoy !== fechaClinica())) void recargar(); });
    return () => s.remove();
  }, [usuario, recargar]);

  // El móvil guarda los avisos del próximo mes. Se rehacen al cambiar la hora, el plan o lo que ya está hecho; sin sesión, se quitan.
  useEffect(() => {
    if (!lista || (usuario && !todas)) return;
    void programarRecordatorios(proximosAvisos((todas ?? []).map((d) => ({ paciente: d.paciente.id, hora: d.paciente.recordatorio, dias: dias(d.ejercicios, d.planes, d.hechas, d.hoy, sumarDias(d.hoy, 29)) }))));
  }, [lista, usuario, todas]);

  const elegir = useCallback((paciente: string) => { setElegida(paciente); void Promise.resolve(almacen.setItem(PERSONA, paciente)).catch(() => {}); }, []);
  const salir = useCallback(async () => { await olvidarMovil().catch(() => {}); await supabase.auth.signOut({ scope: "local" }); }, []);
  const personas = useMemo(() => todas?.map((d) => d.paciente) ?? NADIE, [todas]);
  const valor = useMemo(() => ({ lista, sesion, datos, personas, elegir, fallo, recargar, salir }), [lista, sesion, datos, personas, elegir, fallo, recargar, salir]);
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
    const { auge_accesorio: a, auge_color: t } = datos.paciente;
    return { ...m, viste: { accesorio: esPremio(a, "accesorio") ? a : null, tinte: esPremio(t, "color") ? t : null }, seguidos: m.racha ? `${larga ? "Más de " : ""}${m.racha} ${m.racha === 1 ? "día seguido" : "días seguidos"}` : "Empieza tu racha",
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
