import Link from "next/link";
import { exigirPersonal } from "@/lib/sesion";
import { Navegacion, Pestanas } from "@/components/navegacion";
import { Iris } from "@/components/iris";
import { Marca } from "@/components/marca";
import { Inactividad } from "@/components/inactividad";
import { Instalar } from "@/components/instalar";

export default async function Panel({ children }: { children: React.ReactNode }) {
  const { bd, yo, admin } = await exigirPersonal();
  const { count } = await bd.from("solicitudes_cita").select("id", { count: "exact", head: true }).eq("estado", "pendiente");
  const menu = { admin, nombre: `${yo.nombre} ${yo.apellidos}`, rol: admin ? "Administración" : "Profesional", pendientes: count ?? 0 };
  return (
    <div className="marco">
      <a className="saltar" href="#contenido">Ir al contenido</a>
      <aside>
        <Link href="/" className="placa" aria-label="Augevisión, ir al panel"><Marca /></Link>
        <Navegacion {...menu} />
        <Iris clase="iris-lateral" lado={420} fibras={200} pupila={0.36} oscuro="#A95BA1" claro="#7FA9BF"><g /></Iris>
      </aside>
      <header className="tope"><Link href="/" aria-label="Augevisión, ir al panel"><Marca /></Link><Instalar /><Link className="inicial" href="/cuenta" aria-label={`Mi cuenta, ${menu.nombre}`}>{yo.nombre[0]}{yo.apellidos[0]}</Link></header>
      <main id="contenido">{children}</main>
      <Pestanas {...menu} />
      <Inactividad />
    </div>
  );
}
