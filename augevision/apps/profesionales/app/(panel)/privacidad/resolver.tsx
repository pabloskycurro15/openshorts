"use client";
import { useActionState } from "react";
import { Aviso, Campo, Enviar } from "@/components/formulario";
import { resolverSolicitud } from "../acciones";
export function Resolver({ id }: { id: string }) {
  const [e, accion] = useActionState(resolverSolicitud, {});
  return <form action={accion} data-edicion noValidate><input type="hidden" name="id" value={id} /><Campo etiqueta="Respuesta para el paciente" error={e.errores?.respuesta}>{(a) => <textarea {...a} name="respuesta" rows={3} maxLength={2000} />}</Campo><Aviso estado={e} />
    <div className="acciones"><Enviar name="estado" value="resuelta">Marcar resuelta</Enviar><Enviar name="estado" value="en_curso" clase="boton suave">En curso</Enviar><Enviar name="estado" value="denegada" clase="boton peligro">Denegar</Enviar></div></form>;
}
