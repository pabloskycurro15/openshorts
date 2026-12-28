"use client";
import { useActionState } from "react";
import { Aviso, Campo, conservar, Enviar } from "@/components/formulario";
import { guardarContacto } from "../acciones";
const CAMPOS = [["direccion", "Dirección", "text"], ["telefono", "Teléfono", "tel"], ["movil", "Móvil", "tel"], ["correo", "Correo para citas", "email"], ["web", "Web", "url"], ["facebook", "Facebook", "url"], ["instagram", "Instagram", "url"], ["mapa", "Enlace al mapa", "url"]] as const;
export function EditarContacto({ c }: { c: Record<(typeof CAMPOS)[number][0], string | null> }) {
  const [e, accion] = useActionState(guardarContacto, {});
  return <form action={accion} onReset={conservar} noValidate><div className="dos">{CAMPOS.map(([n, etiqueta, type]) => <Campo key={n} etiqueta={etiqueta} name={n} type={type} defaultValue={c[n] ?? ""} error={e.errores?.[n]} autoComplete="off" />)}</div><Aviso estado={e} /><div><Enviar esperando="Guardando…">Guardar</Enviar></div></form>;
}
