"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Aviso, Campo } from "@/components/formulario";
import { Icono } from "@/components/iconos";
import type { Estado } from "@/lib/resultado";
import { reservarVideo, validarVideo } from "../acciones";

const leerDuracion = (f: File) => new Promise<number | null>((listo) => {
  const v = document.createElement("video"), u = URL.createObjectURL(f);
  const fin = (d: number | null) => { clearTimeout(t); URL.revokeObjectURL(u); listo(d); };
  const t = setTimeout(() => fin(null), 5000);
  v.preload = "metadata"; v.onerror = () => fin(null);
  v.onloadedmetadata = () => fin(Number.isFinite(v.duration) ? Math.max(1, Math.round(v.duration)) : null);
  v.src = u;
});
const enviar = (url: string, cabeceras: Record<string, string>, f: File, avance: (n: number) => void) => new Promise<boolean>((listo) => {
  const x = new XMLHttpRequest();
  x.open("PUT", url); x.setRequestHeader("content-type", f.type); Object.entries(cabeceras).forEach(([k, v]) => x.setRequestHeader(k, v));
  x.upload.onprogress = (e) => avance(e.loaded / e.total);
  x.onload = () => listo(x.status < 300); x.onerror = () => listo(false);
  x.send(f);
});

export function Subir({ categorias }: { categorias: { id: string; nombre: string }[] }) {
  const router = useRouter(), entrada = useRef<HTMLInputElement>(null);
  const [f, setF] = useState<File | null>(null);
  const [titulo, setTitulo] = useState("");
  const [r, setR] = useState<Estado>({});
  const [avance, setAvance] = useState<number | null>(null);
  const elegir = (x?: File) => { if (!x) return; setF(x); setTitulo(x.name.replace(/\.\w+$/, "").replace(/[_-]+/g, " ").slice(0, 120)); setR({}); };

  async function subir(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!f) return;
    const d = new FormData(e.currentTarget);
    setAvance(0); setR({});
    const a = await reservarVideo({ titulo, descripcion: String(d.get("descripcion")), categoria_id: String(d.get("categoria_id")), tipo_mime: f.type as "video/mp4", tamano_bytes: f.size, duracion_s: await leerDuracion(f) });
    let fin: Estado = a;
    if (a.ok && a.url && a.id) { await enviar(a.url, a.cabeceras ?? {}, f, setAvance); fin = await validarVideo(a.id); }
    setAvance(null);
    setR(fin.ok ? { ok: true, mensaje: "Vídeo añadido a la biblioteca." } : fin);
    if (fin.ok) { setF(null); router.refresh(); }
  }
  return (
    <section className="hoja subir" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); elegir(e.dataTransfer.files[0]); }}>
      <input ref={entrada} type="file" accept="video/mp4,video/webm,video/quicktime" hidden aria-label="Archivo de vídeo" onChange={(e) => { elegir(e.target.files?.[0]); e.target.value = ""; }} />
      {!f ? <button className="anadir" onClick={() => entrada.current?.click()}><Icono n="subir" /><span><b>Subir un vídeo</b><small>Arrástralo aquí o elígelo. MP4, WebM o MOV, hasta 500 MB.</small></span></button> : (
        <form onSubmit={subir} data-edicion noValidate>
          <div className="dos"><Campo etiqueta="Título" value={titulo} maxLength={120} onChange={(e) => setTitulo(e.target.value)} error={r.errores?.titulo} />
            <Campo etiqueta="Categoría">{(a) => <select {...a} name="categoria_id" defaultValue=""><option value="">Sin categoría</option>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>}</Campo></div>
          <Campo etiqueta="Descripción">{(a) => <textarea {...a} name="descripcion" rows={2} maxLength={2000} />}</Campo>
          {avance === null ? <div className="acciones"><button className="boton">Subir vídeo</button><button type="button" className="boton suave" onClick={() => setF(null)}>Cancelar</button><small className="tenue">{f.name}, {(f.size / 1048576).toFixed(1)} MB</small></div>
            : <label className="avance">{avance < 1 ? `Subiendo, ${Math.round(avance * 100)} %` : "Comprobando el archivo…"}<progress value={avance} /></label>}
        </form>)}
      <Aviso estado={r} />
    </section>
  );
}
