"use client";
import { useActionState } from "react";
import { Aviso, Campo, Enviar } from "@/components/formulario";
import { cambiarClave } from "../acciones";
export function Clave() {
  const [e, accion] = useActionState(cambiarClave, {});
  return <form action={accion} noValidate>
    <Campo etiqueta="Contraseña actual" name="actual" type="password" autoComplete="current-password" error={e.errores?.actual} />
    <Campo etiqueta="Código del autenticador" name="codigo" className="codigo" inputMode="numeric" maxLength={6} autoComplete="one-time-code" error={e.errores?.codigo} />
    <Campo etiqueta="Contraseña nueva" name="nueva" type="password" autoComplete="new-password" ayuda="Al menos 12 caracteres, con letras y números." error={e.errores?.nueva} />
    <Aviso estado={e} /><Enviar>Cambiar contraseña</Enviar></form>;
}
