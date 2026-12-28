export type Pausa = { desde: string; hasta: string | null };
export type Plan = { id: string; estado: "borrador" | "activo" | "pausado" | "finalizado"; fecha_inicio: string; fecha_fin: string | null; pausas: Pausa[] };
export type Pauta = { id: string; tratamiento_id: string; dias_semana: number[]; veces_dia: number; desde: string; retirado_en: string | null };
export type Realizacion = { ejercicio_id: string; fecha: string };
export type Dia = { fecha: string; previstas: number; hechas: number };

const formato = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" });
/** Fecha civil de la clínica (AAAA-MM-DD), sea cual sea la zona horaria del dispositivo. */
export function fechaClinica(momento: Date | string = new Date()): string {
  const [d, m, a] = formato.format(new Date(momento)).split("/");
  return `${a}-${m}-${d}`;
}
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
/** 1 = lunes … 7 = domingo. */
export const diaSemana = (fecha: string) => ((new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

/** Sesiones previstas de un ejercicio en una fecha. */
export function previstas(e: Pauta, plan: Plan | undefined, fecha: string): number {
  if (!plan || plan.estado === "borrador" || fecha < plan.fecha_inicio || fecha < e.desde) return 0;
  if (plan.fecha_fin && fecha > plan.fecha_fin) return 0;
  if (e.retirado_en && fecha >= fechaClinica(e.retirado_en)) return 0;
  // El día que se pausa ya no exige nada; el día que se reanuda, sí.
  if (plan.pausas.some((p) => fecha >= p.desde && (p.hasta === null || fecha < p.hasta))) return 0;
  return e.dias_semana.includes(diaSemana(fecha)) ? e.veces_dia : 0;
}

export function dias(pautas: Pauta[], planes: Plan[], hechas: Realizacion[], desde: string, hasta: string): Dia[] {
  const plan = new Map(planes.map((p) => [p.id, p]));
  const cuenta = new Map<string, number>();
  for (const h of hechas) cuenta.set(h.fecha, (cuenta.get(h.fecha) ?? 0) + 1);
  const salida: Dia[] = [];
  for (let f = desde; f <= hasta; f = sumarDias(f, 1))
    salida.push({ fecha: f, previstas: pautas.reduce((s, e) => s + previstas(e, plan.get(e.tratamiento_id), f), 0), hechas: cuenta.get(f) ?? 0 });
  return salida;
}

/** Porcentaje cumplido, o null si no había nada previsto. Hacer de más un día no compensa otro. */
export function cumplimiento(ds: Dia[]): number | null {
  const total = ds.reduce((s, d) => s + d.previstas, 0);
  return total ? Math.round((ds.reduce((s, d) => s + Math.min(d.hechas, d.previstas), 0) / total) * 100) : null;
}

export type Situacion = "hecho" | "pendiente" | "descanso";
export function situacionHoy(e: Pauta, plan: Plan | undefined, hechas: Realizacion[], hoy: string) {
  const total = plan?.estado === "activo" ? previstas(e, plan, hoy) : 0;
  const hecho = hechas.filter((h) => h.ejercicio_id === e.id && h.fecha === hoy).length;
  const situacion: Situacion = total === 0 ? "descanso" : hecho >= total ? "hecho" : "pendiente";
  return { total, hecho, situacion };
}

const NOMBRES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
export const INICIALES = ["L", "M", "X", "J", "V", "S", "D"];
export function describirFrecuencia(d: number[], veces: number): string {
  const v = veces === 1 ? "Una vez al día" : `${veces} veces al día`;
  if (d.length === 7) return v;
  const orden = [...d].sort((a, b) => a - b);
  if (orden.join() === "1,2,3,4,5") return `${v}, de lunes a viernes`;
  const n = orden.map((x) => NOMBRES[x - 1]!);
  return `${v}: ${n.length > 1 ? `${n.slice(0, -1).join(", ")} y ${n.at(-1)}` : n[0]}`;
}
export function fechaLegible(fecha: string, hoy = fechaClinica()): string {
  if (fecha === hoy) return "Hoy";
  if (fecha === sumarDias(hoy, -1)) return "Ayer";
  return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", ...(fecha.slice(0, 4) !== hoy.slice(0, 4) && { year: "numeric" }), timeZone: "UTC" }).format(new Date(`${fecha}T12:00:00Z`));
}

/** Convierte la hora de pared de la clínica («2026-07-01T10:30») en un instante, con cambio de hora incluido. */
export function momentoClinica(local: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const pared = Date.parse(`${local}:00Z`);
  if (Number.isNaN(pared)) return null;
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const desfase = (t: number) => { const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value])); return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - t; };
  return new Date(pared - desfase(pared - desfase(pared)));
}

/** Cómo se practica: con una sola repetición manda el tiempo (cronómetro); con más, se cuentan. */
export const modoPractica = (e: { repeticiones: number }): "tiempo" | "repeticiones" => (e.repeticiones > 1 ? "repeticiones" : "tiempo");
/** Segundos como 4:05. */
export const reloj = (segundos: number) => { const s = Math.max(0, Math.ceil(segundos)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** Días seguidos con todo hecho, contando hacia atrás. Los de descanso ni suman ni cortan, y hoy no corta mientras quede por hacer. */
export function racha(ds: Dia[]): number {
  let n = 0;
  for (let i = ds.length - 1; i >= 0; i--) {
    const d = ds[i]!;
    if (!d.previstas) continue;
    if (d.hechas >= d.previstas) n++;
    else if (i < ds.length - 1) break;
  }
  return n;
}
/** Primer día del mes que está a `pasos` meses del de la fecha. */
export function mesDe(fecha: string, pasos = 0): string {
  const d = new Date(`${fecha.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + pasos);
  return d.toISOString().slice(0, 10);
}
export const nombreMes = (fecha: string) => { const t = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${fecha}T12:00:00Z`)); return t[0]!.toUpperCase() + t.slice(1); };
