import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@augevision/core";
import { entorno, OPCIONES_COOKIE } from "./entorno";

export async function clienteServidor() {
  const almacen = await cookies();
  return createServerClient<Database>(entorno.url, entorno.clave, {
    cookieOptions: OPCIONES_COOKIE,
    cookies: {
      getAll: () => almacen.getAll(),
      setAll: (lista) => {
        // En un componente de servidor no se pueden escribir cookies; ya las renueva proxy.ts.
        try { lista.forEach(({ name, value, options }) => almacen.set(name, value, options)); } catch {}
      },
    },
  });
}
