"use client";
import { useActionState } from "react";
import { Aviso, Campo, conservar, Enviar } from "@/components/formulario";
import { responderCita } from "../clinica/acciones";
export function Responder({ id, minimo }: { id: string; minimo: string }) {
  const [e, accion] = useActionState(responderCita, {});
  return (
    <form action={accion} onReset={conservar} noValidate><input type="hidden" name="id" value={id} />
      <Campo etiqueta="Día y hora" name="cuando" type="datetime-local" min={minimo} step={300} error={e.errores?.cuando} />
      <Campo etiqueta="Mensaje para el paciente (opcional)" error={e.errores?.respuesta}>{(a) => <textarea {...a} name="respuesta" rows={2} maxLength={500} />}</Campo>
      <Aviso estado={e} /><div className="acciones"><Enviar name="estado" value="confirmada">Confirmar cita</Enviar><Enviar name="estado" value="descartada" clase="boton suave">No disponible</Enviar></div></form>
  );
}
