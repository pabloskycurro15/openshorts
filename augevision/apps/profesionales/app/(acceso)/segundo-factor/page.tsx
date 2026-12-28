import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { clienteServidor } from "@/lib/supabase";
import { Marca } from "@/components/marca";
import { Factor } from "./factor";
export const metadata: Metadata = { title: "Segundo factor" };
export default async function Pagina() {
  const bd = await clienteServidor();
  if (!(await bd.auth.getUser()).data.user) redirect("/acceso");
  if ((await bd.rpc("mi_perfil_personal")).data?.length) redirect("/");
  return <><Marca /><h1>Confirma que eres tú</h1><p>Abre tu aplicación de autenticación y escribe el código de Augevisión.</p><Factor /></>;
}
