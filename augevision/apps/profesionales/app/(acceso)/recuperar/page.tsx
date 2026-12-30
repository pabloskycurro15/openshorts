"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Aviso, Campo, CampoClave, Enviar } from "@/components/formulario";
import { Marca } from "@/components/marca";
import { Robots } from "@/components/robots";
import { cambiarClaveConCodigo, pedirCodigoClave } from "../acciones";
export default function Recuperar() {
  const [correo, setCorreo] = useState("");
  const [a, pedir] = useActionState(pedirCodigoClave, {});
  const [b, cambiar] = useActionState(cambiarClaveConCodigo, {});
  return (
    <>
      <Marca />
      <h1>Cambiar la contraseña</h1>
      {!a.ok ? (
        <form action={pedir} noValidate>
          <Campo etiqueta="Correo electrónico" icono="correo" name="correo" type="email" inputMode="email" autoCapitalize="none" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} error={a.errores?.correo} />
          <Aviso estado={a} />
          <Robots />
          <Enviar esperando="Enviando…">Enviar código</Enviar>
        </form>
      ) : (
        <form action={cambiar} noValidate>
          <Aviso estado={a} />
          <input type="hidden" name="correo" value={correo} />
          <Campo etiqueta="Código del correo" name="codigo" className="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={b.errores?.codigo} />
          <Campo etiqueta="Código del autenticador" name="factor" className="codigo" inputMode="numeric" autoComplete="off" maxLength={6} error={b.errores?.factor} />
          <CampoClave etiqueta="Contraseña nueva" name="clave" autoComplete="new-password" ayuda="Al menos 8 caracteres, con letras y números." error={b.errores?.clave} />
          <Aviso estado={b} />
          <Enviar>Cambiar contraseña</Enviar>
        </form>
      )}
      <Link href="/acceso">Volver al inicio de sesión</Link>
    </>
  );
}
