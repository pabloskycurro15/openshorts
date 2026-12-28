import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { clienteServidor } from "./supabase";

/** Personal autenticado con MFA, comprobado en la base de datos. Llamar en cada página y cada acción. */
export const exigirPersonal = cache(async () => {
  const bd = await clienteServidor();
  const { data } = await bd.rpc("mi_perfil_personal");
  const yo = data?.[0];
  if (yo) return { bd, yo, admin: yo.rol === "administrador" };
  const { data: s } = await bd.auth.getUser();
  redirect(s.user ? "/segundo-factor" : "/acceso");
});

export async function exigirAdmin() {
  const s = await exigirPersonal();
  if (!s.admin) notFound();
  return s;
}
