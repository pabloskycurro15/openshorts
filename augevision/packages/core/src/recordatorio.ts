import type { Dia } from "./calendario.ts";

export type Recordatorio = { paciente: string; cuando: Date };
/**
 * Próximos avisos que tiene que programar el móvil: uno por día con ejercicios por hacer, a la hora elegida y en la hora del propio móvil.
 * Los días de descanso, y hoy si ya está todo hecho, no se avisa. Dos personas a la misma hora comparten aviso.
 * `max` existe porque iOS solo guarda 64 avisos programados por aplicación.
 */
export function proximosAvisos(personas: { paciente: string; hora: string | null; dias: Dia[] }[], ahora = new Date(), max = 60): Recordatorio[] {
  const avisos = new Map<number, Recordatorio>();
  for (const { paciente, hora, dias } of personas) {
    const h = horaCorta(hora);
    if (!h) continue;
    for (const d of dias) {
      if (d.hechas >= d.previstas) continue;
      const [a, m, dia] = d.fecha.split("-").map(Number) as [number, number, number], cuando = new Date(a, m - 1, dia, Number(h.slice(0, 2)), Number(h.slice(3)));
      if (cuando > ahora && !avisos.has(cuando.getTime())) avisos.set(cuando.getTime(), { paciente, cuando });
    }
  }
  return [...avisos.values()].sort((x, y) => x.cuando.getTime() - y.cuando.getTime()).slice(0, max);
}
/** «18:30:00», como la guarda la base, en «18:30». */
export const horaCorta = (hora: string | null | undefined) => (hora && /^([01]\d|2[0-3]):[0-5]\d/.test(hora) ? hora.slice(0, 5) : null);
/** Mueve la hora o los minutos, dando la vuelta. */
export function moverHora(hora: string, horas: number, minutos: number): string {
  const [h, m] = hora.split(":").map(Number) as [number, number], v = (x: number, n: number) => String(((x % n) + n) % n).padStart(2, "0");
  return `${v(h + horas, 24)}:${v(m + minutos, 60)}`;
}
