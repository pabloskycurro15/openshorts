"use client";
import { useActionState, useState } from "react";
import { crearCategoria } from "../acciones";
export function Categoria() {
  const [abierta, setAbierta] = useState(false);
  const [e, accion] = useActionState(async (p: Awaited<ReturnType<typeof crearCategoria>>, f: FormData) => { const r = await crearCategoria(p, f); if (r.ok) setAbierta(false); return r; }, {});
  if (!abierta) return <button className="enlace" onClick={() => setAbierta(true)}>Nueva categoría</button>;
  return <form action={accion} className="en-linea"><input name="nombre" aria-label="Nombre de la categoría" maxLength={60} autoFocus /><button className="boton suave">Crear</button>{(e.mensaje || e.errores?.nombre) && <small className="mal">{e.mensaje ?? e.errores?.nombre}</small>}</form>;
}
