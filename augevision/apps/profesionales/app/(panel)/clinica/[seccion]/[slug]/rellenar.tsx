"use client";
import { useActionState, useState } from "react";
import { Aviso, Campo, conservar, Enviar } from "@/components/formulario";
import { guardarCuestionario } from "../../acciones";
type P = { id: string | null; nombre: string | null; apellidos: string | null; numero: string | null };
export function Rellenar({ id, grupos, orientacion, total, pacientes, elegido }: { id: string; grupos: { titulo: string; opciones: string[] }[]; orientacion: string; total: number; pacientes: P[]; elegido: string }) {
  const [e, accion] = useActionState(guardarCuestionario, {}), [marcados, setMarcados] = useState<Set<string>>(new Set()), [paciente, setPaciente] = useState(elegido);
  const alternar = (o: string) => setMarcados((m) => { const n = new Set(m); if (!n.delete(o)) n.add(o); return n; });
  return (
    <form action={accion} className="rellenar" onReset={conservar}>
      <input type="hidden" name="contenido" value={id} />
      <div className="grupos">{grupos.map((g) => (
        <fieldset key={g.titulo}><legend>{g.titulo}</legend>{g.opciones.map((o) => <label key={o} className="signo"><input type="checkbox" name="marcado" value={o} checked={marcados.has(o)} onChange={() => alternar(o)} /><span>{o}</span></label>)}</fieldset>))}</div>
      <div className="hoja resumen-test">
        <p className="cuenta" aria-live="polite"><b>{marcados.size}</b> de {total} signos marcados</p>
        {orientacion && <p>{orientacion}</p>}
        <p className="tenue">Es una orientación para decidir si conviene una evaluación. No es un diagnóstico.</p>
        {pacientes.length ? <Campo etiqueta="Guardar en la ficha de" error={e.errores?.paciente}>{(a) => <select {...a} name="paciente" value={paciente} onChange={(x) => setPaciente(x.target.value)}><option value="">Elige un paciente</option>{pacientes.map((p) => <option key={p.id} value={p.id!}>{p.nombre} {p.apellidos}, {p.numero}</option>)}</select>}</Campo>
          : <p className="tenue">Para guardar el resultado, primero tienes que atender a algún paciente.</p>}
        <Aviso estado={e} />{pacientes.length > 0 && <Enviar esperando="Guardando…">Guardar en la ficha</Enviar>}
      </div>
    </form>
  );
}
