/**
 * Escáner de documentos: POST /api/v1/extract
 *   { mime: 'image/jpeg'|'image/png'|'application/pdf', data: <base64>, today: 'YYYY-MM-DD', timeZone }
 *   -> { items: [{ title, date, time, kind, notes, confidence }] }
 *
 * - Requiere la sesión de una cuenta (cuenta en la cuota de IA por hora).
 * - Comprueba el tipo REAL del archivo por su firma de bytes y el tamaño (≤ 4 MB).
 * - El documento solo pasa por memoria hacia Gemini: no se guarda ni se registra.
 * - Gemini propone; la app muestra una vista previa y el usuario elige qué crear.
 */
import type { Config } from '@netlify/functions';
import { Buffer } from 'node:buffer';
import { bearer, json } from '../lib/http';
import { rpc } from '../lib/supabase';

const HOURLY_LIMIT = Number(process.env.AI_HOURLY_LIMIT || 120);
const MAX_FILE = 4 * 1024 * 1024;
const MAX_BODY = Math.ceil((MAX_FILE * 4) / 3) + 4096;
const MIMES = ['image/jpeg', 'image/png', 'application/pdf'];

function sniff(buf: Buffer): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}

const SYSTEM = `Lees documentos (fotos, capturas o PDF: citas médicas, convocatorias, facturas, horarios, billetes, circulares…) y extraes fechas accionables.
Responde SOLO con JSON: {"items":[{"title":"...","date":"YYYY-MM-DD"|"","time":"HH:MM"|"","kind":"appointment"|"deadline"|"event"|"task","notes":"...","confidence":0.0-1.0}]}
Reglas:
- Extrae SOLO lo que aparece en el documento. No inventes fechas, horas, lugares ni nombres.
- Si una fecha no tiene año, usa el año más próximo a partir de la fecha de hoy indicada. Si no hay fecha clara, deja "date" vacío.
- "title" breve (máx. 10 palabras) y en español. En "notes" pon el lugar o referencia si aparece (máx. 200 caracteres).
- No copies datos sensibles innecesarios (números de tarjeta, DNI completos, cuentas bancarias).
- Como mucho 20 elementos. Si no hay nada accionable, devuelve {"items":[]}.`;

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const apiKey = process.env.GEMINI_API_KEY ?? '';
  if (!apiKey) return json({ error: 'not_configured' }, 503);
  const token = bearer(req);
  if (!token || token.length > 4096) return json({ error: 'unauthorized' }, 401);

  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_BODY) return json({ error: 'too_large' }, 413);

  // Sesión válida + cuota en un solo paso.
  const quota = await rpc<boolean>('use_ai_quota', { p_limit: HOURLY_LIMIT }, token);
  if (quota.status === 401 || quota.status === 403) return json({ error: 'unauthorized' }, 401);
  if (!quota.ok) return json({ error: 'server_error' }, 503);
  if (quota.data !== true) return json({ error: 'rate_limited' }, 429);

  let body: { mime?: unknown; data?: unknown; today?: unknown; timeZone?: unknown };
  try {
    const text = await req.text();
    if (text.length > MAX_BODY) return json({ error: 'too_large' }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  if (typeof body.mime !== 'string' || !MIMES.includes(body.mime) || typeof body.data !== 'string') return json({ error: 'unsupported_type' }, 415);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body.data)) return json({ error: 'bad_request' }, 400);
  const buf = Buffer.from(body.data, 'base64');
  if (buf.length === 0) return json({ error: 'bad_request' }, 400);
  if (buf.length > MAX_FILE) return json({ error: 'too_large' }, 413);
  const real = sniff(buf);
  if (!real || real !== body.mime) return json({ error: 'unsupported_type' }, 415);

  const today = typeof body.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : new Date().toISOString().slice(0, 10);
  const tz = typeof body.timeZone === 'string' && body.timeZone.length < 64 ? body.timeZone : 'Europe/Madrid';
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

  const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: `Hoy es ${today} (zona ${tz}).` }, { inline_data: { mime_type: real, data: body.data } }] }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
    }),
    signal: AbortSignal.timeout(9_000),
  }).catch(() => null);
  if (!upstream) return json({ error: 'upstream_unreachable' }, 502);
  if (!upstream.ok) {
    const err = (await upstream.json().catch(() => null)) as { error?: { status?: string } } | null;
    console.error('gemini extract error', upstream.status, err?.error?.status ?? '');
    return json({ error: 'upstream_error' }, upstream.status === 429 ? 429 : 502);
  }
  const data = (await upstream.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] } | null;
  const text = (data?.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    const parsed = JSON.parse(text) as { items?: unknown };
    return json({ items: Array.isArray(parsed.items) ? parsed.items.slice(0, 30) : [] });
  } catch {
    return json({ error: 'bad_model_output' }, 502);
  }
};

export const config: Config = { path: '/api/v1/extract' };
