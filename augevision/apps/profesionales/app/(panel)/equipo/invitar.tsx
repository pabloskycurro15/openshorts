"use client";
import { useActionState, useState } from "react";
import { Aviso, Campo, Enviar } from "@/components/formulario";
import type { Estado } from "@/lib/resultado";
type A = (e: Estado & { enlace?: string }, f: FormData) => Promise<Estado & { enlace?: string }>;
function Enlace({ url }: { url: string }) {
  const [copiado, setCopiado] = useState(false);
  return <div className="enlace-inv" role="status"><p><b>Enlace de invitación.</b> Solo se muestra ahora, sirve una vez y caduca en 72 horas. Entrégalo a la persona por un canal seguro.</p>
    <div className="en-linea"><input readOnly value={url} aria-label="Enlace de invitación" onFocus={(e) => e.target.select()} /><button type="button" className="boton suave" onClick={() => void navigator.clipboard.writeText(url).then(() => setCopiado(true))}>{copiado ? "Copiado" : "Copiar"}</button></div></div>;
}
export function Invitar({ accion }: { accion: A }) {
  const [e, enviar] = useActionState(accion, {});
  return (
    <section className="hoja"><h2>Invitar a alguien</h2>
      <form action={enviar} className="fila-form" noValidate>
        <Campo etiqueta="Correo" name="correo" type="email" autoComplete="off" error={e.errores?.correo} />
        <Campo etiqueta="Rol">{(a) => <select {...a} name="rol" defaultValue="profesional"><option value="profesional">Profesional</option><option value="administrador">Administración</option></select>}</Campo>
        <Enviar>Crear invitación</Enviar>
      </form><Aviso estado={e} />{e.enlace && <Enlace url={e.enlace} />}</section>
  );
}
export function ConEnlace({ accion, id, nombre, activo }: { accion: A; id: string; nombre: string; activo: boolean }) {
  const [e, enviar] = useActionState(accion, {});
  return <form action={enviar} className="en-linea" onSubmit={(x) => { if (!window.confirm(`${nombre} tendrá que volver a configurar su segundo factor con una invitación nueva. ¿Continuar?`)) x.preventDefault(); }}><input type="hidden" name="id" value={id} />
    <Enviar clase="boton suave">{activo ? "Reiniciar acceso" : "Volver a dar acceso"}</Enviar><Aviso estado={e} />{e.enlace && <Enlace url={e.enlace} />}</form>;
}
