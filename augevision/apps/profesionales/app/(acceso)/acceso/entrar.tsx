"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Aviso, Campo, Enviar } from "@/components/formulario";
import { entrar } from "../acciones";
export function Entrar() {
  const [e, accion] = useActionState(entrar, {});
  return (
    <form action={accion} noValidate>
      <Campo etiqueta="Correo electrónico" name="correo" type="email" autoComplete="username" autoFocus error={e.errores?.correo} />
      <Campo etiqueta="Contraseña" name="clave" type="password" autoComplete="current-password" error={e.errores?.clave} />
      <Aviso estado={e} />
      <Enviar>Entrar</Enviar>
      <Link href="/recuperar">He olvidado la contraseña</Link>
    </form>
  );
}
