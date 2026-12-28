"use client";
export default function GlobalError({ reset }: { reset: () => void }) {
  return <html lang="es"><body><h1>Algo no ha funcionado</h1><button onClick={reset}>Reintentar</button></body></html>;
}
