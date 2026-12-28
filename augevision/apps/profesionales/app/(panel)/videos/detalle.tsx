"use client";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { Aviso, BotonAccion, Campo, Enviar } from "@/components/formulario";
import { Icono } from "@/components/iconos";
import { editarVideo, eliminarVideo, enlaceVideo } from "../acciones";
export function Detalle({ video: v, categorias, volver }: { video: { id: string; titulo: string; descripcion: string; categoria_id: string | null; tamano_bytes: number }; categorias: { id: string; nombre: string }[]; volver: string }) {
  const router = useRouter(), dialogo = useRef<HTMLDialogElement>(null);
  const [src, setSrc] = useState<string | null>();
  const [e, accion] = useActionState(editarVideo, {});
  useEffect(() => { const d = dialogo.current; d?.showModal(); void enlaceVideo(v.id).then(setSrc); return () => d?.close(); }, [v.id]);
  return (
    <dialog ref={dialogo} aria-label={v.titulo} onCancel={(x) => { x.preventDefault(); router.push(volver, { scroll: false }); }}>
      <button className="redondo cerrar" aria-label="Cerrar" onClick={() => router.push(volver, { scroll: false })}><Icono n="cerrar" /></button>
      {src ? <video src={src} controls playsInline controlsList="nodownload" /> : <div className="sin-video">{src === null ? "No se ha podido cargar el vídeo." : "Cargando…"}</div>}
      <form action={accion} noValidate>
        <input type="hidden" name="id" value={v.id} />
        <div className="dos"><Campo etiqueta="Título" name="titulo" defaultValue={v.titulo} maxLength={120} error={e.errores?.titulo} />
          <Campo etiqueta="Categoría">{(a) => <select {...a} name="categoria_id" defaultValue={v.categoria_id ?? ""}><option value="">Sin categoría</option>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>}</Campo></div>
        <Campo etiqueta="Descripción">{(a) => <textarea {...a} name="descripcion" rows={3} defaultValue={v.descripcion} maxLength={2000} />}</Campo>
        <Aviso estado={e} />
        <div className="acciones"><Enviar>Guardar</Enviar><small className="tenue">{(v.tamano_bytes / 1048576).toFixed(1)} MB</small></div>
      </form>
      <BotonAccion accion={eliminarVideo} datos={{ id: v.id }} clase="enlace mal" confirmar="¿Eliminar este vídeo de la biblioteca?">Eliminar vídeo</BotonAccion>
    </dialog>
  );
}
