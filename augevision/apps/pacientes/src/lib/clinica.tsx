import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSesion } from "./sesion";
import { supabase } from "./supabase";

// Información general de la clínica: no contiene datos del paciente. Se pide al abrirla por primera vez.
async function cargar() {
  const [c, k] = await Promise.all([supabase.from("contenidos").select("id, seccion, slug, titulo, resumen, cuerpo, imagen").order("orden").order("titulo"), supabase.from("clinica").select("*").single()]);
  if (c.error || k.error) throw new Error("red");
  return { contenidos: c.data, contacto: k.data };
}
type Datos = Awaited<ReturnType<typeof cargar>>;
export type Contenido = Datos["contenidos"][number];
type Valor = { clinica: Datos | null; fallo: boolean; pedir: () => Promise<void> };
const Contexto = createContext<Valor | null>(null);
export function Clinica({ children }: { children: ReactNode }) {
  const usuario = useSesion().sesion?.user.id, [de, setDe] = useState<{ usuario: string; datos: Datos } | null>(null), [fallo, setFallo] = useState(false);
  const pedir = useCallback(async () => {
    if (!usuario) return;
    try { const datos = await cargar(); setDe({ usuario, datos }); setFallo(false); } catch { setFallo(true); }
  }, [usuario]);
  const clinica = de && de.usuario === usuario ? de.datos : null;
  const valor = useMemo(() => ({ clinica, fallo, pedir }), [clinica, fallo, pedir]);
  return <Contexto value={valor}>{children}</Contexto>;
}
export function useClinica() {
  const v = use(Contexto)!, { clinica, pedir } = v;
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (!clinica) void pedir(); }, [clinica, pedir]);
  return v;
}
