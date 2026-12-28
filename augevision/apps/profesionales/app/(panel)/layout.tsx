import { exigirPersonal } from "@/lib/sesion";
import { Navegacion } from "@/components/navegacion";
import { Iris } from "@/components/iris";
import { Marca } from "@/components/marca";
import { Inactividad } from "@/components/inactividad";

export default async function Panel({ children }: { children: React.ReactNode }) {
  const { yo, admin } = await exigirPersonal();
  return (
    <div className="marco">
      <a className="saltar" href="#contenido">Ir al contenido</a>
      <aside>
        <Marca oscuro />
        <Navegacion admin={admin} nombre={`${yo.nombre} ${yo.apellidos}`} rol={admin ? "Administración" : "Profesional"} />
        <Iris clase="iris-lateral" lado={420} fibras={200} pupila={0.36} oscuro="#A95BA1" claro="#7FA9BF"><g /></Iris>
      </aside>
      <main id="contenido">{children}</main>
      <Inactividad />
    </div>
  );
}
