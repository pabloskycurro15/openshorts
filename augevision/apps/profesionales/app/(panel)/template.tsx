// Se vuelve a montar en cada cambio de página: de ahí sale la transición de entrada.
export default function Pagina({ children }: { children: React.ReactNode }) { return <div className="pagina">{children}</div>; }
