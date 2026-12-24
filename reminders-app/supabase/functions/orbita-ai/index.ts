/**
 * IA de Órbita en Supabase (Edge Function). Sustituye a las funciones de Netlify
 * con el mismo protocolo:
 *   POST /functions/v1/orbita-ai/generate  { system, prompt, history?, smart? } -> { text }
 *   POST /functions/v1/orbita-ai/extract   { mime, data, today, timeZone } -> { items }
 *
 * - La clave de Gemini vive SOLO en los secretos de Supabase (GEMINI_API_KEY).
 * - Acceso: sesión de una cuenta de Órbita. La base valida el token y cuenta el
 *   uso por hora (use_ai_quota) en un solo paso.
 * - No se guarda ni se registra el contenido; el escáner comprueba el tipo real
 *   del archivo por sus bytes y el tamaño (≤ 4 MB).
 */
const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? 'https://idkwbdiedsktfqgehowr.supabase.co').replace(/\/+$/, '');
const SUPABASE_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? 'sb_publishable_ndWxwg_dNTxomzDIK1O4LQ_OdAPVRne';
const HOURLY_LIMIT = Number(Deno.env.get('AI_HOURLY_LIMIT') ?? 120);
const MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';

/** Modelos del asistente, del mejor al más ligero: si uno falla o agota su cuota, responde el siguiente. */
const SMART_MODELS = (Deno.env.get('GEMINI_SMART_MODELS') ?? 'gemini-3.8-flash,gemini-3.6-flash').split(',').map((m) => m.trim()).filter(Boolean);

/** Modelos ligeros de reserva. */
const LIGHT_MODELS = [...new Set([MODEL, 'gemini-3.1-flash-lite'])];
/** Tiempo sin respuesta tras el que se pregunta también al siguiente modelo. */
const HEDGE_MS = 9000;

const MAX_FIELD = 120_000;
const MAX_HISTORY_TURNS = 60;
const MAX_HISTORY_CHARS = 120_000;
const MAX_FILE = 4 * 1024 * 1024;
const MAX_BODY = Math.ceil((MAX_FILE * 4) / 3) + 4096;
const MIMES = ['image/jpeg', 'image/png', 'application/pdf'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });

const SCAN_SYSTEM = `Lees documentos (fotos, capturas o PDF: citas médicas, convocatorias, facturas, horarios, billetes, circulares…) y extraes fechas accionables.
Responde SOLO con JSON: {"items":[{"title":"...","date":"YYYY-MM-DD"|"","time":"HH:MM"|"","kind":"appointment"|"deadline"|"event"|"task","notes":"...","confidence":0.0-1.0}]}
Reglas:
- Extrae SOLO lo que aparece en el documento. No inventes fechas, horas, lugares ni nombres.
- Si una fecha no tiene año, usa el año más próximo a partir de la fecha de hoy indicada. Si no hay fecha clara, deja "date" vacío.
- "title" breve (máx. 10 palabras) y en español. En "notes" pon el lugar o referencia si aparece (máx. 200 caracteres).
- No copies datos sensibles innecesarios (números de tarjeta, DNI completos, cuentas bancarias).
- Como mucho 20 elementos. Si no hay nada accionable, devuelve {"items":[]}.`;

/** Sesión válida + cuota por hora (la base sabe quién es por el token). */
async function checkQuota(token: string): Promise<Response | null> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/use_ai_quota`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_limit: HOURLY_LIMIT }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res) return json({ error: 'server_error' }, 503);
  if (res.status === 401 || res.status === 403) return json({ error: 'unauthorized' }, 401);
  if (!res.ok) return json({ error: 'server_error' }, 503);
  const ok = await res.json().catch(() => null);
  return ok === true ? null : json({ error: 'rate_limited' }, 429);
}

async function gemini(apiKey: string, payload: unknown, timeoutMs: number, model = MODEL, cancel?: AbortSignal): Promise<Response | null> {
  return await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(payload),
    signal: cancel ? AbortSignal.any([cancel, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
  }).catch(() => null);
}

async function textOf(upstream: Response): Promise<string> {
  const data = (await upstream.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] } | null;
  return (data?.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('');
}

async function upstreamError(upstream: Response): Promise<Response> {
  // Solo el motivo que da Google (nunca la clave ni el contenido del usuario).
  const err = (await upstream.json().catch(() => null)) as { error?: { status?: string } } | null;
  console.error('gemini error', upstream.status, err?.error?.status ?? '');
  return json({ error: 'upstream_error', status: upstream.status }, upstream.status === 429 ? 429 : 502);
}

type Turn = { role: 'user' | 'model'; parts: { text: string }[] };

/** Conversación previa validada: solo texto, los turnos más recientes y empezando por el usuario. */
function parseHistory(raw: unknown): Turn[] {
  if (!Array.isArray(raw)) return [];
  const out: Turn[] = [];
  let size = 0;
  for (const t of raw.slice(-MAX_HISTORY_TURNS).reverse()) {
    if (!t || typeof t.text !== 'string' || !t.text.trim() || (t.role !== 'user' && t.role !== 'model')) continue;
    size += t.text.length;
    if (size > MAX_HISTORY_CHARS) break;
    out.unshift({ role: t.role, parts: [{ text: t.text }] });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

async function generate(apiKey: string, raw: string): Promise<Response> {
  let body: { system?: unknown; prompt?: unknown; history?: unknown; smart?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const { system, prompt } = body ?? {};
  if (typeof system !== 'string' || typeof prompt !== 'string' || !prompt.trim()) return json({ error: 'bad_request' }, 400);
  if (system.length > MAX_FIELD || prompt.length > MAX_FIELD) return json({ error: 'too_large' }, 413);
  const payload = (thinking: boolean) => ({
    systemInstruction: { parts: [{ text: system }] },
    contents: [...parseHistory(body.history), { role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: body.smart === true ? 0.4 : 0.2,
      responseMimeType: 'application/json',
      maxOutputTokens: 16_384,
      ...(thinking ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
    },
  });
  // El asistente empieza por los modelos buenos; lo demás, directamente por el ligero.
  const ladder = [...(body.smart === true ? SMART_MODELS.map((model) => ({ model, thinking: true })) : []), ...LIGHT_MODELS.map((model) => ({ model, thinking: false }))];
  return await firstAnswer(apiKey, [...ladder, ...ladder.slice(-LIGHT_MODELS.length)], payload);
}

/**
 * Google responde a menudo "mucha demanda" (503) o tarda. Se empieza por el primer
 * modelo y se lanza el siguiente en cuanto falla uno o pasan HEDGE_MS sin
 * respuesta; gana el primero que conteste y los demás se cancelan.
 */
function firstAnswer(apiKey: string, attempts: { model: string; thinking: boolean }[], payload: (thinking: boolean) => unknown): Promise<Response> {
  return new Promise((resolve) => {
    const cancel = new AbortController();
    let next = 0;
    let running = 0;
    let finished = false;
    let last: Response | null = null;
    let hedge: ReturnType<typeof setTimeout> | undefined;
    const finish = (r: Response | Promise<Response>) => {
      if (finished) return;
      finished = true;
      clearTimeout(hedge);
      clearTimeout(limit);
      resolve(r);
      cancel.abort();
    };
    const fail = () => finish(last ? upstreamError(last) : json({ error: 'upstream_unreachable' }, 502));
    const limit = setTimeout(fail, 48_000);
    const launch = async () => {
      clearTimeout(hedge);
      if (finished) return;
      const a = attempts[next++];
      if (!a) {
        if (running === 0) fail();
        return;
      }
      running++;
      if (next < attempts.length) hedge = setTimeout(launch, HEDGE_MS);
      const res = await gemini(apiKey, payload(a.thinking), 45_000, a.model, cancel.signal);
      const text = res?.ok ? await textOf(res) : '';
      running--;
      if (finished) return;
      if (text) return finish(json({ text, model: a.model }));
      if (res && !res.ok) {
        last = res;
        console.warn('gemini retry', a.model, res.status);
        if (res.status === 401) return fail(); // la clave no vale: ningún modelo irá
      }
      // En la segunda vuelta, una pausa corta por si era un pico de demanda.
      if (next >= attempts.length - LIGHT_MODELS.length) await new Promise((r) => setTimeout(r, 800));
      launch();
    };
    launch();
  });
}

function sniff(b: Uint8Array): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length >= 8 && png.every((v, i) => b[i] === v)) return 'image/png';
  if (b.length >= 5 && String.fromCharCode(...b.subarray(0, 5)) === '%PDF-') return 'application/pdf';
  return null;
}

async function extract(apiKey: string, raw: string): Promise<Response> {
  let body: { mime?: unknown; data?: unknown; today?: unknown; timeZone?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  if (typeof body.mime !== 'string' || !MIMES.includes(body.mime) || typeof body.data !== 'string') return json({ error: 'unsupported_type' }, 415);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body.data)) return json({ error: 'bad_request' }, 400);
  let bytes: Uint8Array;
  try {
    // Solo hacen falta los primeros bytes para la firma; el tamaño se calcula del base64.
    bytes = Uint8Array.from(atob(body.data.slice(0, 64)), (c) => c.charCodeAt(0));
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const size = Math.floor((body.data.length * 3) / 4) - (body.data.endsWith('==') ? 2 : body.data.endsWith('=') ? 1 : 0);
  if (size <= 0) return json({ error: 'bad_request' }, 400);
  if (size > MAX_FILE) return json({ error: 'too_large' }, 413);
  const real = sniff(bytes);
  if (!real || real !== body.mime) return json({ error: 'unsupported_type' }, 415);

  const today = typeof body.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : new Date().toISOString().slice(0, 10);
  const tz = typeof body.timeZone === 'string' && body.timeZone.length < 64 ? body.timeZone : 'Europe/Madrid';
  const upstream = await gemini(
    apiKey,
    {
      systemInstruction: { parts: [{ text: SCAN_SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: `Hoy es ${today} (zona ${tz}).` }, { inline_data: { mime_type: real, data: body.data } }] }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
    },
    40_000,
  );
  if (!upstream) return json({ error: 'upstream_unreachable' }, 502);
  if (!upstream.ok) return upstreamError(upstream);
  const text = (await textOf(upstream)).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const parsed = JSON.parse(text) as { items?: unknown };
    return json({ items: Array.isArray(parsed.items) ? parsed.items.slice(0, 30) : [] });
  } catch {
    return json({ error: 'bad_model_output' }, 502);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const route = new URL(req.url).pathname.split('/').filter(Boolean).pop();
  if (route !== 'generate' && route !== 'extract') return json({ error: 'not_found' }, 404);
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const apiKey = Deno.env.get('GEMINI_API_KEY') ?? '';
  if (!apiKey) return json({ error: 'not_configured', message: 'Falta GEMINI_API_KEY en los secretos de Supabase' }, 503);
  const m = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '');
  const token = m?.[1].trim() ?? '';
  if (!token || token.length > 4096) return json({ error: 'unauthorized' }, 401);

  const max = route === 'extract' ? MAX_BODY : 1024 * 1024;
  if (Number(req.headers.get('content-length') || 0) > max) return json({ error: 'too_large' }, 413);
  const denied = await checkQuota(token);
  if (denied) return denied;
  const raw = await req.text();
  if (raw.length > max) return json({ error: 'too_large' }, 413);
  return route === 'generate' ? generate(apiKey, raw) : extract(apiKey, raw);
});
