import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { entorno, OPCIONES_COOKIE } from "@/lib/entorno";

const PUBLICAS = ["/bienvenida", "/acceso", "/recuperar", "/invitacion"];

// Aquí solo se renueva la sesión y se redirige por comodidad. La autorización real
// está en lib/sesion.ts y, por debajo, en las políticas de la base de datos.
export async function proxy(req: NextRequest) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString("base64");
  const desarrollo = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'none'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${desarrollo ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' ${desarrollo ? "'unsafe-inline'" : `'nonce-${nonce}'`}`, "img-src 'self' data:", "font-src 'self'",
    `media-src blob: ${entorno.url} ${entorno.videos}`, `connect-src 'self' ${entorno.url} ${entorno.videos}`, "manifest-src 'self'", "worker-src 'self'",
    ...(entorno.captcha ? ["frame-src https://challenges.cloudflare.com"] : []), "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
    ...(entorno.url.startsWith("https:") ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  const cabeceras = new Headers(req.headers);
  cabeceras.set("x-nonce", nonce);
  cabeceras.set("content-security-policy", csp);
  let res = NextResponse.next({ request: { headers: cabeceras } });

  const supabase = createServerClient(entorno.url, entorno.clave, {
    cookieOptions: OPCIONES_COOKIE,
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (lista, extra) => {
        lista.forEach(({ name, value }) => req.cookies.set(name, value));
        cabeceras.set("cookie", req.headers.get("cookie") ?? "");
        res = NextResponse.next({ request: { headers: cabeceras } });
        lista.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        Object.entries(extra ?? {}).forEach(([k, v]) => res.headers.set(k, v));
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const ruta = req.nextUrl.pathname;
  if (!data?.claims && req.method === "GET" && !PUBLICAS.some((p) => ruta.startsWith(p))) {
    const destino = NextResponse.redirect(new URL(ruta === "/" ? "/bienvenida" : "/acceso", req.url));
    res.cookies.getAll().forEach((c) => destino.cookies.set(c));
    return destino;
  }
  res.headers.set("content-security-policy", csp);
  res.headers.set("cache-control", "private, no-store");
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|sw\\.js|sin-conexion\\.|manifest\\.webmanifest|iconos/|marca/|favicon\\.ico).*)"] };
