"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Aviso, Campo, Enviar } from "@/components/formulario";
import { cambiarClaveConCodigo, pedirCodigoClave } from "../acciones";
export default function Recuperar() {
  const [correo, setCorreo] = useState("");
  const [a, pedir] = useActionState(pedirCodigoClave, {});
  const [b, cambiar] = useActionState(cambiarClaveConCodigo, {});
  return (
    <>
      <h1>Cambiar la contraseña</h1>
      {!a.ok ? (
        <form action={pedir} noValidate>
          <Campo etiqueta="Correo electrónico" name="correo" type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} error={a.errores?.correo} />
          <Aviso estado={a} />
          <Enviar>Enviar código</Enviar>
        </form>
      ) : (
        <form action={cambiar} noValidate>
          <Aviso estado={a} />
          <input type="hidden" name="correo" value={correo} />
          <Campo etiqueta="Código del correo" name="codigo" className="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={b.errores?.codigo} />
          <Campo etiqueta="Código del autenticador" name="factor" className="codigo" inputMode="numeric" autoComplete="off" maxLength={6} error={b.errores?.factor} />
          <Campo etiqueta="Contraseña nueva" name="clave" type="password" autoComplete="new-password" ayuda="Al menos 12 caracteres, con letras y números." error={b.errores?.clave} />
          <Aviso estado={b} />
          <Enviar>Cambiar contraseña</Enviar>
        </form>
      )}
      <Link href="/acceso">Volver</Link>
    </>
  );
}
