import { useEffect, useMemo, useState } from "react";
import { dias, diasCompletos, sumarDias, type IdPremio, type TipoPremio } from "@augevision/core";
import { esEjemplo, vestirEjemplo } from "./ejemplo";
import { useSesion } from "./sesion";
import { supabase } from "./supabase";

/** Días completos desde el principio, que es lo que da premios. Solo se pregunta al servidor si el tratamiento viene de antes de lo que está cargado. */
export function useDias(): number | null {
  const { datos } = useSesion(), [de, setDe] = useState<{ paciente: string; n: number } | null>(null), id = datos?.paciente.id;
  const v = useMemo(() => {
    if (!datos) return null;
    const desde = sumarDias(datos.hoy, -62);
    return { n: diasCompletos(dias(datos.ejercicios, datos.planes, datos.hechas, desde, datos.hoy)), basta: datos.planes.every((p) => p.fecha_inicio >= desde) };
  }, [datos]);
  useEffect(() => {
    if (!id || !v || v.basta) return;
    let viva = true;
    void supabase.rpc("dias_completos", { p_paciente: id }).then(({ data }) => { if (viva && data !== null) setDe({ paciente: id, n: data }); });
    return () => { viva = false; };
  }, [id, v]);
  return !v ? null : v.basta ? v.n : de && de.paciente === id ? Math.max(de.n, v.n) : null;
}
/** Pone o quita un premio. El servidor vuelve a comprobar que está ganado. Devuelve el motivo si no se ha podido. */
export function usePoner() {
  const { datos, recargar } = useSesion();
  return async (tipo: TipoPremio, premio: IdPremio | null): Promise<string | null> => {
    if (!datos) return null;
    if (datos.planes.some((p) => esEjemplo(p.id))) vestirEjemplo(datos.paciente, tipo === "color" ? { auge_color: premio } : { auge_accesorio: premio });
    else {
      const { error } = await supabase.rpc("elegir_premio", { p_paciente: datos.paciente.id, p_tipo: tipo, p_premio: premio ?? undefined });
      if (error) return error.code === "22023" ? error.message : "No se ha podido guardar. Inténtalo de nuevo.";
    }
    await recargar();
    return null;
  };
}
