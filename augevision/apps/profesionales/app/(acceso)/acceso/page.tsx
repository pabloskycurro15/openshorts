import type { Metadata } from "next";
import { Entrar } from "./entrar";
export const metadata: Metadata = { title: "Entrar" };
export default async function Pagina({ searchParams }: PageProps<"/acceso">) {
  const { clave, motivo } = await searchParams;
  return (
    <>
      <h1>Área de profesionales</h1>
      {clave === "cambiada" && <p className="aviso bien" role="status">Contraseña cambiada. Entra con la nueva.</p>}
      {motivo === "inactividad" && <p className="aviso bien" role="status">Hemos cerrado la sesión tras 15 minutos sin actividad.</p>}
      <Entrar />
    </>
  );
}
