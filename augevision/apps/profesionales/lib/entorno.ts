import type { CookieOptionsWithName } from "@supabase/ssr";

function exigir(nombre: string): string {
  const v = process.env[nombre];
  if (!v) throw new Error(`Falta la variable de entorno ${nombre}`);
  return v;
}
// Solo la clave publicable: esta aplicación no conoce ninguna clave con privilegios.
export const entorno = {
  get url() { return exigir("SUPABASE_URL").replace(/\/$/, ""); },
  get clave() { return exigir("SUPABASE_PUBLISHABLE_KEY"); },
  /** Origen de los vídeos cuando están en Cloudflare R2; vacío si siguen en Supabase. */
  get videos() { return process.env.ORIGEN_VIDEOS?.replace(/\/$/, "") ?? ""; },
  /** Clave pública de Cloudflare Turnstile; vacía si el captcha está apagado. */
  get captcha() { return process.env.CLAVE_CAPTCHA ?? ""; },
};
const segura = process.env.NODE_ENV === "production" && !process.env.URL_PUBLICA?.startsWith("http://localhost");
export const OPCIONES_COOKIE: CookieOptionsWithName = {
  name: segura ? "__Host-av" : "av", httpOnly: true, secure: segura, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12,
};
