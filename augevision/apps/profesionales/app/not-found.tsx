import Link from "next/link";
import { Marca } from "@/components/marca";
export default function NoEncontrada() { return <main className="centro"><Marca /><h1>No encontramos esta página</h1><p>Puede que ya no exista o que no tengas acceso.</p><Link className="boton" href="/">Ir al panel</Link></main>; }
