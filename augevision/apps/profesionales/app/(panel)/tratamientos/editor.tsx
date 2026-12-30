"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { describirFrecuencia, INICIALES, type Ejercicio, type Tratamiento } from "@augevision/core";
import { Aviso, Campo } from "@/components/formulario";
import { Icono } from "@/components/iconos";
import type { Estado } from "@/lib/resultado";
import { guardarTratamiento } from "../acciones";

type V = { id: string; titulo: string; descripcion: string; duracion_s: number | null };
const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const vacio = (): Ejercicio & { clave: string } => ({ clave: crypto.randomUUID(), video_id: null, titulo: "", descripcion: "", instrucciones: "", indicaciones: "", duracion_min: 5, repeticiones: 1, dias_semana: [1, 2, 3, 4, 5, 6, 7], veces_dia: 1 });

export function Editor({ paciente, videos, hoy, inicial, estado }: { paciente: { id: string; nombre: string }; videos: V[]; hoy: string; inicial?: Tratamiento; estado?: string }) {
  const router = useRouter();
  const [t, setT] = useState<Tratamiento>(() => inicial ?? { paciente_id: paciente.id, titulo: "", indicaciones: "", observaciones: "", fecha_inicio: hoy, fecha_fin: null, asignar: false, ejercicios: [] });
  const [ejs, setEjs] = useState(() => (inicial?.ejercicios ?? []).map((e) => ({ ...e, clave: e.id! })));
  const [r, setR] = useState<Estado>({});
  const [sucio, setSucio] = useState(false);
  const [guardando, iniciar] = useTransition();
  const aviso = useRef<HTMLDivElement>(null);
  const cerrado = estado === "finalizado", nuevo = !estado || estado === "borrador";

  useEffect(() => {
    if (!sucio) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", f);
    return () => removeEventListener("beforeunload", f);
  }, [sucio]);

  // Al corregir un campo desaparece su error, no los demás.
  const limpiar = (claves: string[]) => { setSucio(true); setR((a) => a.errores ? { errores: Object.fromEntries(Object.entries(a.errores).filter(([k]) => !claves.includes(k))) } : a); };
  const poner = (x: Partial<Tratamiento>) => { setT((a) => ({ ...a, ...x })); limpiar(Object.keys(x)); };
  const cambiar = (i: number, x: Partial<Ejercicio>) => { setEjs((a) => a.map((e, j) => (j === i ? { ...e, ...x } : e))); limpiar(Object.keys(x).map((k) => `ejercicios.${i}.${k}`)); };
  const mover = (i: number, d: number) => { setEjs((a) => { const b = [...a]; [b[i], b[i + d]] = [b[i + d]!, b[i]!]; return b; }); setR({}); setSucio(true); };
  const elegirVideo = (i: number, id: string) => {
    const v = videos.find((x) => x.id === id), e = ejs[i]!;
    // La primera línea del vídeo es la descripción; las siguientes, los pasos.
    const [descripcion = "", ...pasos] = (v?.descripcion ?? "").split("\n").map((x) => x.replace(/^\d+[.)]\s+/, "").trim()).filter(Boolean);
    cambiar(i, { video_id: v?.id ?? null, ...(v && !e.titulo && { titulo: v.titulo }), ...(v && !e.descripcion && { descripcion }), ...(pasos.length && !e.instrucciones && { instrucciones: pasos.join("\n") }), ...(v?.duracion_s && !e.titulo && { duracion_min: Math.max(1, Math.ceil(v.duracion_s / 60)) }) });
  };
  const guardar = (asignar: boolean) => iniciar(async () => {
    const res = await guardarTratamiento({ ...t, asignar, ejercicios: ejs });
    setR(res);
    if (res.ok) { setSucio(false); router.push(`/pacientes/${paciente.id}`); } else aviso.current?.scrollIntoView({ block: "center" });
  });
  const err = r.errores ?? {};
  const numero = (v: string) => (v === "" ? NaN : Number(v));

  return (
    <form data-edicion onSubmit={(e) => { e.preventDefault(); guardar(nuevo); }} noValidate>
      <header className="cabecera"><div><h1>{inicial ? t.titulo || "Tratamiento" : "Nuevo tratamiento"}</h1><p>Para <Link href={`/pacientes/${paciente.id}`}>{paciente.nombre}</Link></p></div></header>
      <fieldset disabled={cerrado} className="editor">
        <section className="hoja">
          <Campo etiqueta="Título" value={t.titulo} maxLength={120} placeholder="Convergencia, fase 1" onChange={(e) => poner({ titulo: e.target.value })} error={err.titulo} />
          <div className="dos"><Campo etiqueta="Empieza" type="date" value={t.fecha_inicio} onChange={(e) => poner({ fecha_inicio: e.target.value })} error={err.fecha_inicio} />
            <Campo etiqueta="Termina (opcional)" type="date" value={t.fecha_fin ?? ""} onChange={(e) => poner({ fecha_fin: e.target.value || null })} error={err.fecha_fin} /></div>
          <Campo etiqueta="Indicaciones para el paciente" error={err.indicaciones}>{(a) => <textarea {...a} rows={3} value={t.indicaciones} onChange={(e) => poner({ indicaciones: e.target.value })} />}</Campo>
          <Campo etiqueta="Observaciones internas" ayuda="Solo las ve el equipo que atiende al paciente." error={err.observaciones}>{(a) => <textarea {...a} rows={3} value={t.observaciones} onChange={(e) => poner({ observaciones: e.target.value })} />}</Campo>
        </section>
        <section aria-label="Ejercicios" className="ejercicios">
          {ejs.map((e, i) => { const m = (c: string) => err[`ejercicios.${i}.${c}`]; return (
            <article className="hoja" key={e.clave}>
              <header><h2>{e.titulo || `Ejercicio ${i + 1}`}</h2><div>
                <button type="button" className="redondo" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}><Icono n="arriba" /></button>
                <button type="button" className="redondo" aria-label="Bajar" disabled={i === ejs.length - 1} onClick={() => mover(i, 1)}><Icono n="abajo" /></button>
                <button type="button" className="redondo" aria-label={`Quitar ${e.titulo || "ejercicio"}`} onClick={() => { setEjs((a) => a.filter((_, j) => j !== i)); setR({}); setSucio(true); }}><Icono n="cerrar" /></button></div></header>
              <div className="dos">
                <Campo etiqueta="Vídeo" error={m("video_id")}>{(a) => <select {...a} value={e.video_id ?? ""} onChange={(x) => elegirVideo(i, x.target.value)}><option value="">Sin vídeo</option>{videos.map((v) => <option key={v.id} value={v.id}>{v.titulo}</option>)}</select>}</Campo>
                <Campo etiqueta="Título" value={e.titulo} maxLength={120} onChange={(x) => cambiar(i, { titulo: x.target.value })} error={m("titulo")} />
              </div>
              <Campo etiqueta="Descripción" value={e.descripcion} onChange={(x) => cambiar(i, { descripcion: x.target.value })} error={m("descripcion")} />
              <div className="dos">
                <Campo etiqueta="Instrucciones" ayuda="Un paso por línea." error={m("instrucciones")}>{(a) => <textarea {...a} rows={4} value={e.instrucciones} onChange={(x) => cambiar(i, { instrucciones: x.target.value })} />}</Campo>
                <Campo etiqueta="Indicación personal" error={m("indicaciones")}>{(a) => <textarea {...a} rows={4} value={e.indicaciones} onChange={(x) => cambiar(i, { indicaciones: x.target.value })} />}</Campo>
              </div>
              <div className="pauta">
                <Campo etiqueta="Minutos" type="number" min={1} max={120} value={Number.isNaN(e.duracion_min) ? "" : e.duracion_min} onChange={(x) => cambiar(i, { duracion_min: numero(x.target.value) })} error={m("duracion_min")} />
                <Campo etiqueta="Repeticiones" type="number" min={1} max={200} value={Number.isNaN(e.repeticiones) ? "" : e.repeticiones} onChange={(x) => cambiar(i, { repeticiones: numero(x.target.value) })} ayuda={e.repeticiones > 1 ? "El paciente las cuenta en la app." : "Con 1, la app muestra un cronómetro."} error={m("repeticiones")} />
                <Campo etiqueta="Veces al día" type="number" min={1} max={6} value={Number.isNaN(e.veces_dia) ? "" : e.veces_dia} onChange={(x) => cambiar(i, { veces_dia: numero(x.target.value) })} error={m("veces_dia")} />
                <fieldset className="dias"><legend>Días</legend>{INICIALES.map((l, d) => <label key={l} title={DIAS[d]}><input type="checkbox" aria-label={DIAS[d]} checked={e.dias_semana.includes(d + 1)} onChange={(x) => cambiar(i, { dias_semana: x.target.checked ? [...e.dias_semana, d + 1].sort() : e.dias_semana.filter((y) => y !== d + 1) })} /><span>{l}</span></label>)}
                  <small className={m("dias_semana") ? "mal" : undefined}>{m("dias_semana") ?? (e.dias_semana.length && e.veces_dia >= 1 ? describirFrecuencia(e.dias_semana, e.veces_dia) : "Elige al menos un día")}</small></fieldset>
              </div>
            </article>); })}
          <button type="button" className={ejs.length ? "boton suave" : "anadir"} onClick={() => { setEjs((a) => [...a, vacio()]); limpiar(["ejercicios"]); }}><Icono n="mas" />Añadir ejercicio</button>
          {err.ejercicios && <small className="mal">{err.ejercicios}</small>}
        </section>
      </fieldset>
      <div ref={aviso}><Aviso estado={{ ...r, ok: false, mensaje: r.ok ? undefined : r.mensaje }} /></div>
      {cerrado ? <p className="aviso bien">Este tratamiento está finalizado y ya no se puede modificar.</p> : (
        <div className="barra">
          <p>{nuevo ? "Al asignarlo, el paciente recibirá un aviso en su móvil." : "El paciente recibirá un aviso de que su plan ha cambiado."}</p>
          {nuevo && <button type="button" className="boton suave" disabled={guardando} onClick={() => guardar(false)}>Guardar borrador</button>}
          <button className="boton" disabled={guardando}>{guardando ? "Guardando…" : nuevo ? "Asignar tratamiento" : "Guardar cambios"}</button>
        </div>)}
    </form>
  );
}
