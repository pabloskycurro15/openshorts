// Vacía la bandeja de avisos hacia Expo Push. El texto es genérico a propósito:
// en una pantalla bloqueada no debe leerse ningún dato clínico.
const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRETO = Deno.env.get("AVISOS_SECRETO") ?? "";
const EXPO_TOKEN = Deno.env.get("EXPO_ACCESS_TOKEN");
const EXPO_URL = Deno.env.get("EXPO_PUSH_URL") ?? "https://exp.host/--/api/v2/push/send";

const TEXTOS: Record<string, string> = {
  tratamiento_nuevo: "Tienes novedades en tu plan. Ábrelo para verlas.",
  tratamiento_modificado: "Tu plan se ha actualizado. Ábrelo para verlo.",
};

async function coincide(a: string, b: string) {
  const huella = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = [await huella(a), await huella(b)];
  return x.reduce((d, v, i) => d | (v ^ y[i]), 0) === 0;
}
const rpc = async (nombre: string, cuerpo: unknown) => {
  const r = await fetch(`${URL_BASE}/rest/v1/rpc/${nombre}`, {
    method: "POST", headers: { apikey: SERVICIO, authorization: `Bearer ${SERVICIO}`, "content-type": "application/json" }, body: JSON.stringify(cuerpo),
  });
  if (!r.ok) throw new Error(`${nombre} ${r.status}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  if (SECRETO.length < 32 || !(await coincide(req.headers.get("x-avisos-secreto") ?? "", SECRETO))) return new Response(null, { status: 401 });
  try {
    const avisos: { id: number; tipo: string; tokens: string[] }[] = await rpc("reservar_avisos", { p_limite: 100 });
    const mensajes = avisos.flatMap((a) => a.tokens.map((to) => ({
      aviso: a.id, to, title: "Augevisión", body: TEXTOS[a.tipo], sound: "default", channelId: "plan", data: { destino: "ejercicios" },
    })));
    const fallidos = new Set<number>(), invalidos: string[] = [];
    for (let i = 0; i < mensajes.length; i += 100) {
      const lote = mensajes.slice(i, i + 100);
      const r = await fetch(EXPO_URL, {
        method: "POST",
        headers: { "content-type": "application/json", ...(EXPO_TOKEN ? { authorization: `Bearer ${EXPO_TOKEN}` } : {}) },
        body: JSON.stringify(lote.map(({ aviso: _, ...m }) => m)),
      }).catch(() => null);
      const recibos = r?.ok ? (await r.json()).data : null;
      lote.forEach((m, j) => {
        const recibo = recibos?.[j];
        if (recibo?.details?.error === "DeviceNotRegistered") invalidos.push(m.to);
        else if (recibo?.status !== "ok") fallidos.add(m.aviso);
      });
    }
    // Los fallidos no se cierran: se reintentan pasados cinco minutos, hasta cinco veces.
    await rpc("cerrar_avisos", { p_ids: avisos.map((a) => a.id).filter((id) => !fallidos.has(id)), p_tokens_invalidos: invalidos });
    return Response.json({ enviados: mensajes.length - fallidos.size, pendientes: fallidos.size });
  } catch (e) {
    console.error("enviar-avisos", e instanceof Error ? e.message : "error");
    return new Response(null, { status: 500 });
  }
});
