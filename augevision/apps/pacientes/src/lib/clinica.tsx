import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useIsFocused } from "expo-router";
import { conCalma } from "./calma";
import { useSesion } from "./sesion";
import { supabase } from "./supabase";

// Información general de la clínica: no contiene datos del paciente. Se pide la primera vez que se ve una pantalla que la usa, no al abrir la app.
async function cargar() {
  const [c, k] = await Promise.all([
    conCalma(() => supabase.from("contenidos").select("id, seccion, slug, titulo, resumen, cuerpo, imagen").order("orden").order("titulo").retry(false), 1),
    conCalma(() => supabase.from("clinica").select("*").single().retry(false), 1)]);
  if (c.error || k.error) throw new Error("red");
  return { contenidos: c.data, contacto: k.data };
}
type Datos = Awaited<ReturnType<typeof cargar>>;
export type Contenido = Datos["contenidos"][number];
type Valor = { clinica: Datos | null; fallo: boolean; pedir: () => Promise<void> };
const Contexto = createContext<Valor | null>(null);
export function Clinica({ children }: { children: ReactNode }) {
  const usuario = useSesion().sesion?.user.id, [de, setDe] = useState<{ usuario: string; datos: Datos } | null>(null), [fallo, setFallo] = useState(false);
  // Varias partes de una pantalla la necesitan a la vez: todas esperan a la misma petición.
  const enCurso = useRef<{ usuario: string; p: Promise<void> } | null>(null);
  const pedir = useCallback(async () => {
    if (!usuario) return;
    if (enCurso.current?.usuario === usuario) return enCurso.current.p;
    const esta = { usuario, p: (async () => { try { const datos = await cargar(); setDe({ usuario, datos }); setFallo(false); } catch { setFallo(true); } })() };
    enCurso.current = esta; await esta.p; if (enCurso.current === esta) enCurso.current = null;
  }, [usuario]);
  const clinica = de && de.usuario === usuario ? de.datos : null;
  const valor = useMemo(() => ({ clinica, fallo, pedir }), [clinica, fallo, pedir]);
  return <Contexto value={valor}>{children}</Contexto>;
}
export function useClinica() {
  const v = use(Contexto)!, { clinica, pedir } = v, aLaVista = useIsFocused();
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (aLaVista && !clinica) void pedir(); }, [aLaVista, clinica, pedir]);
  return v;
}
