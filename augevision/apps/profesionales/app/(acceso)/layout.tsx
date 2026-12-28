import { Iris } from "@/components/iris";
import { Marca } from "@/components/marca";

export default function Acceso({ children }: { children: React.ReactNode }) {
  return (
    <div className="acceso">
      <div className="acceso-imagen"><Marca oscuro /><Iris clase="iris-grande" lado={900} fibras={420} pupila={0.34} semilla={11} oscuro="#C077B8" claro="#9CC6DB" /></div>
      <main>{children}</main>
    </div>
  );
}
