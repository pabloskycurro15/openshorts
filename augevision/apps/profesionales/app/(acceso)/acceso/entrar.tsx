"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Aviso, Campo, CampoClave, Enviar } from "@/components/formulario";
import { Robots } from "@/components/robots";
import { entrar } from "../acciones";
export function Entrar({ sinCorreo }: { sinCorreo: boolean }) {
  const [e, accion] = useActionState(entrar, {}), [correo, setCorreo] = useState("");
  return (
    <form action={accion} noValidate>
      <Campo etiqueta="Correo electrónico" icono="correo" name="correo" type="email" inputMode="email" autoCapitalize="none" autoComplete="username" autoFocus value={correo} onChange={(x) => setCorreo(x.target.value)} error={e.errores?.correo} />
      <CampoClave name="clave" autoComplete="current-password" error={e.errores?.clave} />
      <Aviso estado={e} />
      <Robots />
      <Enviar clase="boton grande" esperando="Comprobando…">Entrar</Enviar>
      {!sinCorreo && <Link href="/recuperar">He olvidado la contraseña</Link>}
    </form>
  );
}
