"use client";
/* eslint-disable @next/next/no-img-element */
import { useActionState, useEffect, useState } from "react";
import { Aviso, Campo, Enviar } from "@/components/formulario";
import type { Estado } from "@/lib/resultado";
import { invitacionAceptar, invitacionCorreo, invitacionCuenta, invitacionEntrar, nuevoFactor } from "../acciones";

type Paso = "cuenta" | "entrar" | "correo" | "factor";
export default function Invitacion() {
  const [token, setToken] = useState<string | null>(null);
  const [paso, setPaso] = useState<Paso>("cuenta");
  const [correo, setCorreo] = useState("");
  const [factor, setFactor] = useState<{ id: string; qr: string; secreto: string } | null>(null);

  useEffect(() => {
    // El token viaja en el fragmento (#): no llega al servidor, a los registros ni al Referer.
    const t = new URLSearchParams(location.hash.slice(1)).get("t") ?? "";
    history.replaceState(null, "", location.pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken((previo) => previo || t);
  }, []);

  const seguir = (accion: (e: Estado, f: FormData) => Promise<Estado>, a: Paso) => async (e: Estado, f: FormData) => {
    const r = await accion(e, f);
    if (r.ok) { if (a === "factor") setFactor(await nuevoFactor()); setPaso(a); }
    return r;
  };
  const [e1, crear] = useActionState(seguir(invitacionCuenta, "correo"), {});
  const [e2, entrar] = useActionState(seguir(invitacionEntrar, "factor"), {});
  const [e3, verificar] = useActionState(seguir(invitacionCorreo, "factor"), {});
  const [e4, aceptar] = useActionState(invitacionAceptar, {});
  const campoCorreo = <Campo etiqueta="Correo al que llegó la invitación" name="correo" type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} error={e1.errores?.correo} />;

  if (token === null) return null;
  if (!token) return <><h1>Falta la invitación</h1><p>Abre el enlace completo que te ha enviado administración.</p></>;
  if (paso === "cuenta") return (
    <><h1>Únete al equipo</h1>
      <form action={crear} noValidate>
        <div className="dos"><Campo etiqueta="Nombre" name="nombre" autoComplete="given-name" error={e1.errores?.nombre} /><Campo etiqueta="Apellidos" name="apellidos" autoComplete="family-name" error={e1.errores?.apellidos} /></div>
        {campoCorreo}
        <Campo etiqueta="Contraseña" name="clave" type="password" autoComplete="new-password" ayuda="Al menos 12 caracteres, con letras y números." error={e1.errores?.clave} />
        <Aviso estado={e1} /><Enviar>Continuar</Enviar>
      </form>
      <button className="enlace" onClick={() => setPaso("entrar")}>Ya tenía cuenta en el equipo</button></>
  );
  if (paso === "entrar") return (
    <><h1>Recupera tu acceso</h1>
      <form action={entrar} noValidate>{campoCorreo}<Campo etiqueta="Contraseña" name="clave" type="password" autoComplete="current-password" /><Aviso estado={e2} /><Enviar>Continuar</Enviar></form></>
  );
  if (paso === "correo") return (
    <><h1>Verifica tu correo</h1><p>Hemos enviado un código a {correo}.</p>
      <form action={verificar} noValidate><input type="hidden" name="correo" value={correo} />
        <Campo etiqueta="Código de 6 cifras" name="codigo" className="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={e3.errores?.codigo} />
        <Aviso estado={e3} /><Enviar>Verificar</Enviar></form></>
  );
  return (
    <><h1>Activa el segundo factor</h1>
      {!factor ? <p className="aviso" role="alert">No se ha podido preparar. Recarga el enlace de la invitación.</p> : <>
        <p>Escanea el código con Google Authenticator, 1Password o similar. Lo necesitarás cada vez que entres.</p>
        <img className="qr" src={factor.qr} alt="Código QR para la aplicación de autenticación" width={184} height={184} />
        <details><summary>No puedo escanearlo</summary><code>{factor.secreto}</code></details>
        <form action={aceptar} noValidate>
          <input type="hidden" name="factor" value={factor.id} /><input type="hidden" name="token" value={token} />
          <Campo etiqueta="Código que muestra la aplicación" name="codigo" className="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={e4.errores?.codigo} />
          <Aviso estado={e4} /><Enviar>Activar y entrar</Enviar>
        </form></>}</>
  );
}
