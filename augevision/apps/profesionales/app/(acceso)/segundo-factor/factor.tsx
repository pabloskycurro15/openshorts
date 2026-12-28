"use client";
import { useActionState } from "react";
import { Aviso, Campo, Enviar } from "@/components/formulario";
import { salir, verificarFactor } from "../acciones";
export function Factor() {
  const [e, accion] = useActionState(verificarFactor, {});
  return (
    <>
      <form action={accion} noValidate>
        <Campo etiqueta="Código de 6 cifras" name="codigo" className="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus error={e.errores?.codigo} />
        <Aviso estado={e} />
        <Enviar clase="boton grande" esperando="Verificando…">Verificar</Enviar>
      </form>
      <form action={salir}><button className="enlace">Entrar con otra cuenta</button></form>
    </>
  );
}
