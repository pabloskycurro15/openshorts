/**
 * PWA en la web: service worker, suscripción a push y subida del plan de
 * avisos a Supabase. Una función programada de Netlify los envía a su hora
 * aunque la app esté cerrada (precisión ~1 minuto), como en Calma.
 *
 * Requisitos reales: Android (Chrome/Edge/Firefox) y escritorio funcionan;
 * en iPhone solo con la web añadida a la pantalla de inicio (iOS 16.4+).
 */
import { reportError } from '../utils/errors';

export interface PushItem {
  id: string;
  fireAt: string;
  title: string;
  body: string;
  /** Pantalla que se abre al tocar el aviso. */
  url?: string;
}
import type { SupabaseClient } from '@supabase/supabase-js';
export interface PushApi {
  serverUrl: () => string;
  supabase: SupabaseClient;
  signedIn: () => boolean;
}

let api: PushApi | null = null;
let active = false;
let pending: PushItem[] | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

const swSupported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
const pushSupported = () => swSupported() && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export async function registerServiceWorker(): Promise<void> {
  if (!swSupported()) return;
  try {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch (e) {
    reportError(e, 'service-worker');
  }
}

export function configurePush(a: PushApi): void {
  api = a;
  // Si el permiso ya estaba concedido, se renueva la suscripción en silencio.
  if (pushSupported() && Notification.permission === 'granted') enablePush().catch(() => undefined);
}

export function pushActive(): boolean {
  return active;
}

/** Resultado de una llamada a Supabase: ok, o si merece la pena reintentar. */
type CallResult = { ok: boolean; retryable: boolean };

async function rpc(fn: string, args: Record<string, unknown>): Promise<CallResult> {
  if (!api || !api.signedIn()) return { ok: false, retryable: false };
  const { error } = await api.supabase.rpc(fn, args);
  if (!error) return { ok: true, retryable: false };
  // Sin sesión o datos rechazados: reintentar no lo arregla.
  const retryable = !(error.code === '42501' || error.code?.startsWith('22') || error.code?.startsWith('P0'));
  return { ok: false, retryable };
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/**
 * Suscribe este navegador a push (el permiso debe estar ya concedido).
 * Devuelve true si el servidor guardó la suscripción.
 */
export async function enablePush(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== 'granted' || !api) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const res = await fetch(`${api.serverUrl().replace(/\/+$/, '')}/api/v1/push/key`);
      if (!res.ok) return false; // push sin configurar en el servidor
      const { publicKey } = (await res.json()) as { publicKey: string };
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
    }
    const json = sub.toJSON();
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const saved = await rpc('register_push', { p_endpoint: json.endpoint, p_p256dh: json.keys?.p256dh ?? '', p_auth: json.keys?.auth ?? '', p_tz: tz, p_ua: navigator.userAgent });
    active = saved.ok;
    if (active && pending) flush();
    return active;
  } catch (e) {
    reportError(e, 'push');
    return false;
  }
}

export async function disablePush(): Promise<void> {
  active = false;
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    if (api?.signedIn()) await api.supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint).then(() => undefined, () => undefined);
    await sub.unsubscribe().catch(() => undefined);
  }
}

/** Si la subida falla, se reintenta con espera creciente (30 s … 5 min). */
let retryDelay = 30_000;

function flush(delay = 1500) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    timer = null;
    const items = pending;
    if (!items || !active) return;
    let ok = false;
    let retryable = true;
    try {
      const res = await rpc('replace_push_schedule', {
        p_items: items.slice(0, 200).map((i) => ({ id: i.id, at: i.fireAt, title: i.title, body: i.body, url: i.url ?? '/' })),
      });
      ok = res.ok;
      retryable = res.retryable;
    } catch (e) {
      reportError(e, 'push-schedule');
    }
    if (ok) {
      if (pending === items) pending = null;
      retryDelay = 30_000;
    } else if (retryable && pending === items) {
      flush(retryDelay);
      retryDelay = Math.min(retryDelay * 2, 5 * 60_000);
    }
  }, delay);
}

/** Guarda el plan de avisos para subirlo (se agrupan los cambios seguidos). */
export function queuePushSchedule(items: PushItem[]): void {
  pending = items;
  if (active) flush();
}

/** En Android, las notificaciones de una web solo se pueden mostrar desde el service worker. */
export async function showViaServiceWorker(title: string, options: NotificationOptions): Promise<boolean> {
  if (!swSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return false;
    await reg.showNotification(title, options);
    return true;
  } catch {
    return false;
  }
}
