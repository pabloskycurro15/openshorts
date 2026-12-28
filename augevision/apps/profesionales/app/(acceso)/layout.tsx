import { Objetivo } from "@/components/marca";
// El objetivo es el mismo en todas estas páginas: al pasar de una a otra se desplaza en vez de recargarse.
export default function Acceso({ children }: { children: React.ReactNode }) {
  return <div className="acceso"><Objetivo n="foroptero" /><main>{children}</main></div>;
}
