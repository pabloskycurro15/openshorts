/**
 * Cliente de Gemini con dos transportes intercambiables:
 *
 *  - ProxyGeminiTransport (recomendado): la app llama a un pequeño servidor
 *    propio (`server/gemini-proxy.mjs`) que guarda GEMINI_API_KEY en su `.env`.
 *    La clave de Google nunca llega al móvil.
 *  - DirectGeminiTransport: uso personal. El usuario introduce SU clave en la
 *    app y se guarda cifrada en Keystore/Keychain (expo-secure-store). Nunca va
 *    en el código ni en el repositorio.
 *
 * Ambos devuelven texto JSON; el análisis/validación ocurre en `commands.ts`.
 */
import { AppError } from '../utils/errors';

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface GenerateOptions {
  /** Conversación anterior, de más antigua a más reciente. */
  history?: ChatTurn[];
  /** Usa el modelo más capaz (asistente); las tareas sencillas usan el ligero. */
  smart?: boolean;
}

export interface AiTransport {
  readonly kind: 'direct' | 'proxy';
  generateJson(system: string, user: string, opts?: GenerateOptions): Promise<string>;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

const TIMEOUT_MS = 58_000;
/** Solo se reintenta si el fallo fue rápido: tras una espera larga no se hace esperar el doble. */
const RETRY_IF_FASTER_MS = 12_000;
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

async function fetchWithTimeout(fetchImpl: FetchLike, url: string, init: Parameters<FetchLike>[1]) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (e) {
    throw new AppError('ai_network', e instanceof Error ? e.message : 'Fallo de red', e);
  } finally {
    clearTimeout(timer);
  }
}

function mapHttpError(status: number, body: string): AppError {
  if (status === 401 || status === 403 || (status === 400 && /API_KEY|api key/i.test(body))) {
    return new AppError('ai_auth', `Gemini rechazó las credenciales (${status})`);
  }
  if (status === 413) return new AppError('validation', 'El mensaje es demasiado largo. Divídelo en dos, por favor.');
  if (status === 429) return new AppError('ai_rate_limited', 'Límite de uso de Gemini alcanzado');
  if (status >= 500) return new AppError('ai_unavailable', `Servicio de IA no disponible (${status})`);
  return new AppError('ai_bad_response', `Respuesta inesperada de la IA (${status})`);
}

/** Reintenta una vez ante errores transitorios (red o 5xx). */
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  const started = Date.now();
  try {
    return await fn();
  } catch (e) {
    if (Date.now() - started < RETRY_IF_FASTER_MS && e instanceof AppError && (e.code === 'ai_network' || e.code === 'ai_unavailable')) {
      await new Promise((r) => setTimeout(r, 800));
      return fn();
    }
    throw e;
  }
}

export class DirectGeminiTransport implements AiTransport {
  readonly kind = 'direct' as const;
  constructor(
    private readonly getApiKey: () => Promise<string | null>,
    private readonly model: string,
    private readonly fetchImpl: FetchLike = ((url, init) => fetch(url, init)) as FetchLike,
  ) {}

  async generateJson(system: string, user: string, opts: GenerateOptions = {}): Promise<string> {
    const key = await this.getApiKey();
    if (!key) throw new AppError('ai_not_configured', 'Falta la clave de Gemini');
    const url = `${GEMINI_ENDPOINT}/${encodeURIComponent(this.model)}:generateContent`;
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [...(opts.history ?? []).map((t) => ({ role: t.role, parts: [{ text: t.text }] })), { role: 'user', parts: [{ text: user }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
    });
    return withRetry(async () => {
      const res = await fetchWithTimeout(this.fetchImpl, url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body,
      });
      const text = await res.text();
      if (!res.ok) throw mapHttpError(res.status, text);
      return extractGeminiText(text);
    });
  }
}

export class ProxyGeminiTransport implements AiTransport {
  readonly kind = 'proxy' as const;
  constructor(
    private readonly baseUrl: string,
    private readonly getToken: () => Promise<string | null>,
    private readonly fetchImpl: FetchLike = ((url, init) => fetch(url, init)) as FetchLike,
  ) {}

  async generateJson(system: string, user: string, opts: GenerateOptions = {}): Promise<string> {
    if (!/^https?:\/\//.test(this.baseUrl)) throw new AppError('ai_not_configured', 'Falta la URL del proxy');
    const token = await this.getToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return withRetry(async () => {
      const res = await fetchWithTimeout(this.fetchImpl, `${this.baseUrl.replace(/\/+$/, '')}/v1/generate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ system, prompt: user, ...(opts.history?.length ? { history: opts.history } : {}), ...(opts.smart ? { smart: true } : {}) }),
      });
      const text = await res.text();
      if (!res.ok) throw mapHttpError(res.status, text);
      try {
        const data = JSON.parse(text) as { text?: unknown };
        if (typeof data.text !== 'string') throw new Error('sin texto');
        return data.text;
      } catch {
        throw new AppError('ai_bad_response', 'El proxy devolvió un formato no válido');
      }
    });
  }
}

/** Extrae el texto de una respuesta `generateContent` de Gemini. */
export function extractGeminiText(raw: string): string {
  let data: any;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new AppError('ai_bad_response', 'Respuesta de Gemini no es JSON');
  }
  if (data?.promptFeedback?.blockReason) {
    throw new AppError('ai_bad_response', `Petición bloqueada por Gemini: ${data.promptFeedback.blockReason}`);
  }
  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts
        .filter((p: any) => typeof p?.text === 'string' && !p.thought)
        .map((p: any) => p.text)
        .join('')
    : '';
  if (!text) throw new AppError('ai_bad_response', 'Gemini no devolvió contenido');
  return text;
}

/** Analiza JSON tolerando bloques ```json … ``` que a veces añade el modelo. */
export function parseModelJson(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        /* cae al error */
      }
    }
    throw new AppError('ai_bad_response', 'La IA no devolvió JSON válido');
  }
}
