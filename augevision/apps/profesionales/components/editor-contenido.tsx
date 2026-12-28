"use client";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { FOTOS, SECCIONES, seccionesOrden, type Seccion } from "@augevision/core";
import { Aviso, Campo, conservar, Enviar } from "./formulario";
import { Cuerpo } from "./cuerpo";
import { Imagen } from "./marca";
import { guardarContenido } from "@/app/(panel)/clinica/acciones";

export type Editable = { id?: string; seccion: Seccion; titulo: string; resumen: string; cuerpo: string; imagen: string | null; orden: number; publicado: boolean };
const MARCAS = [["## ", "Título"], ["### ", "Subtítulo"], ["- ", "Lista"], ["> ", "Destacado"]] as const;
export function EditorContenido({ inicial, volver }: { inicial: Editable; volver: string }) {
  const [e, accion] = useActionState(guardarContenido, {}), [v, setV] = useState(inicial), area = useRef<HTMLTextAreaElement>(null), guardando = useRef(false);
  const poner = (x: Partial<Editable>) => setV((p) => ({ ...p, ...x })), sucio = JSON.stringify(v) !== JSON.stringify(inicial);
  useEffect(() => {
    if (!sucio) return;
    const avisar = (x: BeforeUnloadEvent) => { if (!guardando.current) x.preventDefault(); };
    addEventListener("beforeunload", avisar); return () => removeEventListener("beforeunload", avisar);
  }, [sucio]);
  // Aplica o quita la marca en todas las líneas seleccionadas.
  const marcar = (m: string) => {
    const t = area.current!, ini = v.cuerpo.lastIndexOf("\n", t.selectionStart - 1) + 1, f = v.cuerpo.indexOf("\n", t.selectionEnd), fin = f < 0 ? v.cuerpo.length : f;
    const lineas = v.cuerpo.slice(ini, fin).split("\n"), quitar = lineas.every((l) => l.startsWith(m));
    const nuevo = lineas.map((l) => (quitar ? l.slice(m.length) : m + l.replace(/^(#{2,3}|-|>) /, ""))).join("\n");
    poner({ cuerpo: v.cuerpo.slice(0, ini) + nuevo + v.cuerpo.slice(fin) });
    requestAnimationFrame(() => { t.focus(); t.setSelectionRange(ini + nuevo.length, ini + nuevo.length); });
  };
  return (
    <form action={(f) => { guardando.current = true; accion(f); }} className="editor-contenido" onReset={conservar} noValidate>
      <div className="hoja">
        {v.id && <input type="hidden" name="id" value={v.id} />}
        <Campo etiqueta="Título" name="titulo" value={v.titulo} onChange={(x) => poner({ titulo: x.target.value })} maxLength={160} error={e.errores?.titulo} />
        <Campo etiqueta={v.seccion === "equipo" ? "Puesto" : "Resumen"} error={e.errores?.resumen}>{(a) => <textarea {...a} name="resumen" rows={2} maxLength={600} value={v.resumen} onChange={(x) => poner({ resumen: x.target.value })} />}</Campo>
        <Campo etiqueta="Texto" error={e.errores?.cuerpo} ayuda={v.seccion === "cuestionarios" ? "Cada línea de lista es un signo que se puede marcar. Usa títulos para agruparlos y un destacado para la orientación final." : "Selecciona líneas y usa los botones para darles formato. Cada línea es un párrafo."}>{(a) => <>
          <div className="marcas" role="toolbar" aria-label="Formato">{MARCAS.map(([m, n]) => <button key={m} type="button" onClick={() => marcar(m)}>{n}</button>)}</div>
          <textarea {...a} ref={area} name="cuerpo" rows={16} maxLength={40000} value={v.cuerpo} onChange={(x) => poner({ cuerpo: x.target.value })} /></>}</Campo>
        <div className="dos">
          <Campo etiqueta="Apartado" error={e.errores?.seccion}>{(a) => <select {...a} name="seccion" value={v.seccion} onChange={(x) => poner({ seccion: x.target.value as Seccion })}>{seccionesOrden.map((s) => <option key={s} value={s}>{SECCIONES[s].titulo}</option>)}</select>}</Campo>
          <Campo etiqueta="Imagen" error={e.errores?.imagen}>{(a) => <select {...a} name="imagen" value={v.imagen ?? ""} onChange={(x) => poner({ imagen: x.target.value || null })}><option value="">Iris de Augevisión</option>{Object.entries(FOTOS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}</Campo>
          <Campo etiqueta="Posición en la lista" name="orden" type="number" min={0} max={9999} value={v.orden} onChange={(x) => poner({ orden: Number(x.target.value) })} error={e.errores?.orden} ayuda="Los números más bajos salen antes." />
        </div>
        <label className="interruptor"><input type="checkbox" role="switch" name="publicado" checked={v.publicado} onChange={(x) => poner({ publicado: x.target.checked })} /><span><b>Visible en la app de pacientes</b><small>{v.publicado ? "Se publicará al guardar." : "Se guarda como borrador, solo para el equipo."}</small></span></label>
        <Aviso estado={e} />
        <div className="acciones"><Enviar esperando="Guardando…">{v.publicado ? "Guardar y publicar" : "Guardar borrador"}</Enviar><Link className="boton suave" href={volver}>Cancelar</Link></div>
      </div>
      <section className="previa" aria-label="Vista previa"><p className="tenue">Así se verá</p><div className="hoja"><Imagen n={v.imagen} semilla={v.titulo.length} alt="" /><h2>{v.titulo || "Sin título"}</h2>{v.resumen && <p className="tenue">{v.resumen}</p>}<Cuerpo texto={v.cuerpo} nivel={3} /></div></section>
    </form>
  );
}
