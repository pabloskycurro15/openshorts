// Comprueba en el servidor que el archivo subido es de verdad un vídeo antes de
// que cualquier paciente pueda verlo. Un archivo que no pasa se borra.
import { comprobarArchivo } from "./firma.ts";

const URL_BASE = Deno.env.get("SUPABASE_URL")!;
// Claves nuevas de Supabase; las antiguas solo sirven de respaldo hasta que se retiren.
const clave = (nueva: string, antigua: string): string => {
  const juego = Deno.env.get(nueva);
  return (juego ? JSON.parse(juego).default : undefined) ?? Deno.env.get(antigua)!;
};
const SERVICIO = clave("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
const ANON = clave("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Las nuevas no son un pase (JWT): van solo en `apikey`.
const servicio: Record<string, string> = { apikey: SERVICIO, ...(SERVICIO.startsWith("sb_") ? {} : { authorization: `Bearer ${SERVICIO}` }) };
const responder = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { "content-type": "application/json", "cache-control": "no-store" } });

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return responder(405, { error: "Método no permitido" });
    const autorizacion = req.headers.get("authorization") ?? "";
    const { id } = await req.json().catch(() => ({}));
    if (typeof id !== "string" || !UUID.test(id)) return responder(400, { error: "Petición no válida" });

    // La base de datos decide si quien llama es personal activo con MFA.
    const perfil = await fetch(`${URL_BASE}/rest/v1/rpc/mi_perfil_personal`, {
      method: "POST", headers: { apikey: ANON, authorization: autorizacion, "content-type": "application/json" }, body: "{}",
    });
    const filas = perfil.ok ? await perfil.json() : [];
    if (!Array.isArray(filas) || filas.length !== 1) return responder(403, { error: "No autorizado" });

    const consulta = await fetch(`${URL_BASE}/rest/v1/videos?id=eq.${id}&estado=eq.pendiente&select=ruta,tipo_mime,tamano_bytes,almacen`, { headers: servicio });
    const [video] = consulta.ok ? await consulta.json() : [];
    if (!video) return responder(404, { error: "Vídeo no encontrado" });

    // En R2, los enlaces los firma la base de datos con los permisos de quien llama.
    const enR2 = video.almacen === "r2";
    const enlace = async (funcion: string): Promise<string> => {
      const r = await fetch(`${URL_BASE}/rest/v1/rpc/${funcion}`, {
        method: "POST", headers: { apikey: ANON, authorization: autorizacion, "content-type": "application/json" }, body: JSON.stringify({ p_ruta: video.ruta }),
      });
      const url = r.ok ? await r.json() : null;
      if (!url) throw new Error(`${funcion} ${r.status}`);
      return url;
    };
    const objeto = enR2 ? await enlace("enlace_video") : `${URL_BASE}/storage/v1/object/authenticated/videos/${video.ruta}`;
    const trozo = await fetch(objeto, { headers: { ...(enR2 ? {} : servicio), range: "bytes=0-4095" } });
    if (!trozo.ok) { await trozo.body?.cancel(); return responder(409, { error: "El archivo todavía no se ha subido" }); }
    const rango = trozo.headers.get("content-range");
    const total = Number(rango ? rango.split("/")[1] : trozo.headers.get("content-length"));
    // Lee solo el principio aunque el almacenamiento ignore la cabecera Range.
    const lector = trozo.body!.getReader();
    const { value } = await lector.read();
    await lector.cancel();
    const valido = comprobarArchivo(value ?? new Uint8Array(), video.tipo_mime) && total === Number(video.tamano_bytes);

    const cambio = await fetch(`${URL_BASE}/rest/v1/videos?id=eq.${id}`, {
      method: "PATCH", headers: { ...servicio, "content-type": "application/json", prefer: "return=minimal" },
      body: JSON.stringify({ estado: valido ? "listo" : "rechazado" }),
    });
    if (!cambio.ok) throw new Error(`estado ${cambio.status}`);
    if (!valido) {
      if (enR2) await fetch(await enlace("enlace_borrar_video"), { method: "DELETE" });
      else await fetch(`${URL_BASE}/storage/v1/object/videos/${video.ruta}`, { method: "DELETE", headers: servicio });
      return responder(422, { error: "El archivo no es un vídeo válido" });
    }
    return responder(200, { estado: "listo" });
  } catch (e) {
    console.error("validar-video", e instanceof Error ? e.message : "error");
    return responder(500, { error: "No se ha podido validar el vídeo" });
  }
});
