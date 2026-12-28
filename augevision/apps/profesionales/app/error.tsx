"use client";
export default function ErrorPagina({ reset }: { reset: () => void }) {
  return <main className="centro"><h1>Algo no ha funcionado</h1><p>No se ha perdido ningún dato guardado. Vuelve a intentarlo.</p><button className="boton" onClick={reset}>Reintentar</button></main>;
}
