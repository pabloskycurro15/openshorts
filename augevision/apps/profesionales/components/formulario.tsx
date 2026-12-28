"use client";
import { useActionState, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { Estado } from "@/lib/resultado";

export function Campo({ etiqueta, error, ayuda, children, ...p }: { etiqueta: string; error?: string; ayuda?: string; children?: (a: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, "children">) {
  const id = useId(), nota = error ?? ayuda;
  const a = { id, ...(error && { "aria-invalid": true as const }), ...(nota && { "aria-describedby": `${id}n` }) };
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      {children ? children(a) : <input {...a} {...p} />}
      {nota && <small id={`${id}n`} className={error ? "mal" : undefined}>{nota}</small>}
    </div>
  );
}
export function Enviar({ children, clase = "boton", ...p }: { children: ReactNode; clase?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return <button className={clase} aria-disabled={pending} data-espera={pending || undefined} onClick={(e) => pending && e.preventDefault()} {...p}>{children}</button>;
}
export function Aviso({ estado }: { estado: Estado }) {
  return <p className={estado.ok ? "aviso bien" : "aviso"} role={estado.ok ? "status" : "alert"} hidden={!estado.mensaje}>{estado.mensaje}</p>;
}
/** Botón que ejecuta una acción de servidor y muestra su error al lado. */
export function BotonAccion({ accion, datos, children, clase = "boton suave", confirmar }: { accion: (e: Estado, f: FormData) => Promise<Estado>; datos: Record<string, string>; children: ReactNode; clase?: string; confirmar?: string }) {
  const [estado, enviar] = useActionState(accion, {});
  return (
    <form action={enviar} className="en-linea" onSubmit={(e) => { if (confirmar && !window.confirm(confirmar)) e.preventDefault(); }}>
      {Object.entries(datos).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Enviar clase={clase}>{children}</Enviar>
      <Aviso estado={estado} />
    </form>
  );
}
