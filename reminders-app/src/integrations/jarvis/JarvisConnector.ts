/**
 * Adaptador de red hacia JARVIS (HTTP + JSON, versión 1).
 *
 * IMPORTANTE: JARVIS todavía no existe como servidor. Este conector está
 * desactivado por defecto y no realiza ninguna petición hasta que el usuario
 * configure URL + token y lo active. La app funciona igual sin él.
 *
 * Modelo "pull": el móvil no puede actuar como servidor fiable, así que:
 *  1. Envía eventos (cambios en recordatorios) → POST /api/v1/events
 *  2. Pregunta por órdenes pendientes          → GET  /api/v1/commands
 *  3. Devuelve el resultado de cada orden      → POST /api/v1/commands/{id}/result
 * Los eventos que no se pueden enviar se guardan en una cola local (máx. 200).
 */
import { AppError } from '../../utils/errors';
import type { JarvisCommandHandler } from './JarvisCommandHandler';
import {
  JARVIS_API_MAJOR,
  JARVIS_API_PREFIX,
  JARVIS_API_VERSION,
  JARVIS_OPERATIONS,
  type HealthResponse,
  type JarvisCommand,
  type JarvisEvent,
} from './protocol';

export type JarvisState = 'disabled' | 'not_configured' | 'idle' | 'connected' | 'error';

export interface JarvisConfig {
  enabled: boolean;
  baseUrl: string;
}

export interface JarvisStatus {
  state: JarvisState;
  lastError: string | null;
  lastContactAt: string | null;
  queued: number;
  serverName: string | null;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

export interface OutboxStore {
  load(): Promise<JarvisEvent[]>;
  save(events: JarvisEvent[]): Promise<void>;
}

const MAX_QUEUE = 200;
const TIMEOUT_MS = 15_000;

/** Solo HTTPS, salvo localhost / red local (para desarrollo en casa). */
export function validateJarvisUrl(url: string): { ok: true; url: string } | { ok: false; reason: string } {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return { ok: false, reason: 'La URL no es válida' };
  }
  const host = u.hostname;
  const isLocal =
    host === 'localhost' || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host.endsWith('.local');
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLocal)) {
    return { ok: false, reason: 'Usa HTTPS (HTTP solo se permite en la red local)' };
  }
  return { ok: true, url: `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}` };
}

export class JarvisConnector {
  private status: JarvisStatus = { state: 'disabled', lastError: null, lastContactAt: null, queued: 0, serverName: null };
  private listeners = new Set<(s: JarvisStatus) => void>();
  private busy = false;

  constructor(
    private readonly getConfig: () => JarvisConfig,
    private readonly getToken: () => Promise<string | null>,
    private readonly deviceId: () => Promise<string>,
    private readonly handler: JarvisCommandHandler,
    private readonly outbox: OutboxStore,
    private readonly appVersion: string,
    private readonly fetchImpl: FetchLike = ((url, init) => fetch(url, init)) as FetchLike,
    private readonly now: () => Date = () => new Date(),
  ) {}

  getStatus(): JarvisStatus {
    return this.status;
  }

  onStatus(l: (s: JarvisStatus) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private setStatus(patch: Partial<JarvisStatus>) {
    this.status = { ...this.status, ...patch };
    this.listeners.forEach((l) => l(this.status));
  }

  /** Comprueba configuración; no hace peticiones. */
  private async ready(): Promise<{ base: string; token: string } | null> {
    const cfg = this.getConfig();
    if (!cfg.enabled) {
      this.setStatus({ state: 'disabled' });
      return null;
    }
    const v = validateJarvisUrl(cfg.baseUrl);
    const token = await this.getToken();
    if (!v.ok || !token) {
      this.setStatus({ state: 'not_configured', lastError: v.ok ? 'Falta el token' : v.reason });
      return null;
    }
    return { base: v.url, token };
  }

  private async request<T>(base: string, token: string, method: string, path: string, body?: unknown): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res;
    try {
      res = await this.fetchImpl(`${base}${JARVIS_API_PREFIX}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Api-Version': JARVIS_API_VERSION,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (e) {
      throw new AppError('jarvis_network', e instanceof Error ? e.message : 'Sin conexión', e);
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    if (res.status === 401 || res.status === 403) throw new AppError('jarvis_auth', `JARVIS respondió ${res.status}`);
    if (!res.ok) throw new AppError(res.status >= 500 ? 'jarvis_network' : 'jarvis_protocol', `JARVIS respondió ${res.status}`);
    if (!text) return undefined as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new AppError('jarvis_protocol', 'Respuesta no JSON');
    }
  }

  private fail(e: unknown) {
    const err = e instanceof AppError ? e : new AppError('jarvis_network', String(e));
    this.setStatus({ state: 'error', lastError: err.message });
    return err;
  }

  /** Prueba de conexión: salud + compatibilidad de versión + registro del dispositivo. */
  async testConnection(): Promise<HealthResponse> {
    const r = await this.ready();
    if (!r) throw new AppError(this.getConfig().enabled ? 'jarvis_not_configured' : 'jarvis_disabled', this.status.lastError ?? 'JARVIS no está activo');
    try {
      const health = await this.request<HealthResponse>(r.base, r.token, 'GET', '/health');
      const major = Number(String(health?.apiVersion ?? '').split('.')[0]);
      if (health?.status !== 'ok' || major !== JARVIS_API_MAJOR) {
        throw new AppError('jarvis_protocol', `Versión de API incompatible: ${health?.apiVersion ?? 'desconocida'}`);
      }
      await this.request(r.base, r.token, 'POST', '/devices/register', {
        deviceId: await this.deviceId(),
        app: 'recordatorios-ia',
        appVersion: this.appVersion,
        apiVersion: JARVIS_API_VERSION,
        capabilities: JARVIS_OPERATIONS,
      });
      this.setStatus({ state: 'connected', lastError: null, lastContactAt: this.now().toISOString(), serverName: health.name ?? null });
      return health;
    } catch (e) {
      throw this.fail(e);
    }
  }

  /** Encola un evento y trata de enviar la cola. Nunca lanza: JARVIS es opcional. */
  async publish(event: JarvisEvent): Promise<void> {
    if (!this.getConfig().enabled) return;
    const queue = [...(await this.outbox.load()), event].slice(-MAX_QUEUE);
    await this.outbox.save(queue);
    this.setStatus({ queued: queue.length });
    await this.flush().catch(() => undefined);
  }

  async flush(): Promise<number> {
    const r = await this.ready();
    if (!r) return 0;
    const queue = await this.outbox.load();
    if (queue.length === 0) return 0;
    try {
      await this.request(r.base, r.token, 'POST', '/events', { deviceId: await this.deviceId(), events: queue });
      await this.outbox.save([]);
      this.setStatus({ state: 'connected', queued: 0, lastError: null, lastContactAt: this.now().toISOString() });
      return queue.length;
    } catch (e) {
      throw this.fail(e);
    }
  }

  /** Descarga órdenes pendientes, las ejecuta y devuelve resultados. */
  async poll(): Promise<number> {
    if (this.busy) return 0;
    const r = await this.ready();
    if (!r) return 0;
    this.busy = true;
    try {
      const deviceId = await this.deviceId();
      const res = await this.request<{ commands?: JarvisCommand[] }>(r.base, r.token, 'GET', `/commands?deviceId=${encodeURIComponent(deviceId)}`);
      const commands = Array.isArray(res?.commands) ? res.commands.slice(0, 20) : [];
      for (const cmd of commands) {
        const result = await this.handler.handle(cmd);
        await this.request(r.base, r.token, 'POST', `/commands/${encodeURIComponent(result.id || 'unknown')}/result`, { deviceId, ...result });
      }
      this.setStatus({ state: 'connected', lastError: null, lastContactAt: this.now().toISOString() });
      await this.flush().catch(() => undefined);
      return commands.length;
    } catch (e) {
      throw this.fail(e);
    } finally {
      this.busy = false;
    }
  }
}
