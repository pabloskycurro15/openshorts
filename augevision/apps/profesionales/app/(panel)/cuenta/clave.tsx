"use client";
import { useActionState } from "react";
import { Aviso, Campo, CampoClave, Enviar } from "@/components/formulario";
import { Robots } from "@/components/robots";
import { cambiarClave } from "../acciones";
export function Clave() {
  const [e, accion] = useActionState(cambiarClave, {});
  return <form action={accion} noValidate>
    <CampoClave etiqueta="Contraseña actual" name="actual" autoComplete="current-password" error={e.errores?.actual} />
    <Campo etiqueta="Código del autenticador" name="codigo" className="codigo" inputMode="numeric" maxLength={6} autoComplete="one-time-code" error={e.errores?.codigo} />
    <CampoClave etiqueta="Contraseña nueva" name="nueva" autoComplete="new-password" ayuda="Al menos 8 caracteres, con letras y números." error={e.errores?.nueva} />
    <Aviso estado={e} /><Robots /><Enviar>Cambiar contraseña</Enviar></form>;
}
