"use client";
import { useActionState, useId, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { Estado } from "@/lib/resultado";
import { Icono } from "./iconos";

export function Campo({ etiqueta, error, ayuda, icono, children, ...p }: { icono?: string; etiqueta: string; error?: string; ayuda?: string; children?: (a: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, "children">) {
  const id = useId(), nota = error ?? ayuda;
  const a = { id, ...(error && { "aria-invalid": true as const }), ...(nota && { "aria-describedby": `${id}n` }) };
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      {children ? children(a) : icono ? <span className="con-icono"><Icono n={icono} /><input {...a} {...p} /></span> : <input {...a} {...p} />}
      {nota && <small id={`${id}n`} className={error ? "mal" : undefined}>{nota}</small>}
    </div>
  );
}
/** React vacía el formulario tras cada acción; con esto se conserva lo escrito si hay errores. */
export const conservar = (e: FormEvent) => e.preventDefault();
/** Contraseña que se puede mostrar mientras se escribe. Se vuelve a ocultar al enviar. */
export function CampoClave({ etiqueta = "Contraseña", error, ayuda, ...p }: { etiqueta?: string; error?: string; ayuda?: string } & Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "children">) {
  const [visible, setVisible] = useState(false), { pending } = useFormStatus(), ver = visible && !pending;
  return (
    <Campo etiqueta={etiqueta} error={error} ayuda={ayuda}>{(a) => (
      <span className="con-icono con-boton"><Icono n="clave" />
        <input {...a} {...p} type={ver ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <button type="button" aria-pressed={ver} aria-controls={a.id} aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"} title={ver ? "Ocultar" : "Mostrar"} onClick={() => setVisible(!ver)}><Icono n={ver ? "ocultar" : "ver"} /></button>
      </span>)}</Campo>
  );
}
export function Enviar({ children, clase = "boton", esperando, ...p }: { children: ReactNode; clase?: string; esperando?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return <button className={clase} aria-disabled={pending} data-espera={pending || undefined} onClick={(e) => pending && e.preventDefault()} {...p}>{pending && esperando ? esperando : children}</button>;
}
export function Aviso({ estado }: { estado: Estado }) {
  return <p className={estado.ok ? "aviso bien" : "aviso"} role={estado.ok ? "status" : "alert"} hidden={!estado.mensaje}>{estado.mensaje}</p>;
}
/** Botón que ejecuta una acción de servidor y muestra su error al lado. Con `confirmar` pregunta antes. */
export function BotonAccion({ accion, datos, children, clase = "boton suave", confirmar }: { accion: (e: Estado, f: FormData) => Promise<Estado>; datos: Record<string, string>; children: ReactNode; clase?: string; confirmar?: string }) {
  const [estado, enviar] = useActionState(accion, {});
  return (
    <form action={enviar} className="en-linea">
      {Object.entries(datos).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {confirmar ? <Confirmar clase={clase} texto={confirmar}>{children}</Confirmar> : <Enviar clase={clase}>{children}</Enviar>}
      <Aviso estado={estado} />
    </form>
  );
}
/** Pide confirmación dentro del formulario que lo contiene. */
export function Confirmar({ clase, texto, children }: { clase: string; texto: string; children: ReactNode }) {
  const caja = useRef<HTMLDialogElement>(null), { pending } = useFormStatus(), id = useId();
  return (
    <>
      <button type="button" className={clase} data-espera={pending || undefined} aria-disabled={pending} onClick={() => !pending && caja.current?.showModal()}>{children}</button>
      <dialog ref={caja} className="confirmar" aria-labelledby={id} onClick={(e) => e.target === caja.current && caja.current.close()}>
        <div><Icono n="aviso" /><p id={id}>{texto}</p>
          <div className="acciones"><button type="button" className="boton suave" onClick={() => caja.current?.close()}>Cancelar</button>
            <button className={clase.includes("peligro") ? "boton peligro fuerte" : "boton"} onClick={() => queueMicrotask(() => caja.current?.close())}>{children}</button></div></div>
      </dialog>
    </>
  );
}
