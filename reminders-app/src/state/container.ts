/**
 * Raíz de composición: construye y conecta todas las capas una sola vez.
 * La usan tanto la interfaz como la tarea en segundo plano.
 *
 *   UI ─┬─> ReminderService ──> SqliteReminderRepository ──> SQLite
 *       │         └──────────> NotificationSync ──> expo-notifications
 *       ├─> AssistantEngine ──> GeminiClient (directo/proxy)
 *       ├─> voz (expo-speech-recognition / expo-speech)
 *       └─> JarvisConnector ──> JarvisCommandHandler ──> ReminderService
 */
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { AssistantEngine } from '../ai/AssistantEngine';
import { DirectGeminiTransport, ProxyGeminiTransport, type AiTransport } from '../ai/GeminiClient';
import { deviceTimeZone } from '../domain/dates';
import { openAppDatabase } from '../data/expoSqlite';
import { KeyValueStore } from '../data/KeyValueStore';
import { SqliteReminderRepository } from '../data/ReminderRepository';
import { secureSecretStore, type SecretStore } from '../data/secrets';
import { mergeSettings, SETTINGS_KEY, type AppSettings } from '../data/settings';
import { toJarvisEvent } from '../integrations/jarvis/events';
import { JarvisCommandHandler } from '../integrations/jarvis/JarvisCommandHandler';
import { JarvisConnector } from '../integrations/jarvis/JarvisConnector';
import type { JarvisEvent } from '../integrations/jarvis/protocol';
import { createExpoGateway, PLATFORM_LIMIT } from '../services/notifications/expoGateway';
import { NotificationSync } from '../services/notifications/NotificationSync';
import { ReminderService } from '../services/ReminderService';
import { HttpSyncTransport, SyncService } from '../services/SyncService';
import { reportError } from '../utils/errors';

export interface Container {
  service: ReminderService;
  kv: KeyValueStore;
  secrets: SecretStore;
  getSettings(): AppSettings;
  saveSettings(next: AppSettings): Promise<void>;
  /** Transporte de IA según ajustes, o null si la IA está desactivada. */
  getAiTransport(): AiTransport | null;
  createAssistant(): AssistantEngine;
  jarvis: JarvisConnector;
  sync: SyncService;
  /** URL efectiva del servidor de sincronización ('' si no hay). */
  syncServerUrl(): string;
  appVersion: string;
}

let containerPromise: Promise<Container> | null = null;

export function getContainer(): Promise<Container> {
  if (!containerPromise) {
    containerPromise = build().catch((e) => {
      containerPromise = null;
      throw e;
    });
  }
  return containerPromise;
}

async function build(): Promise<Container> {
  const db = await openAppDatabase();
  const kv = new KeyValueStore(db);
  let settings = mergeSettings(await kv.get<Partial<AppSettings>>(SETTINGS_KEY));
  const getSettings = () => settings;
  const prefs = () => ({ sound: settings.notificationSound, vibration: settings.notificationVibration });

  const gateway = createExpoGateway(prefs, () => settings.alarmClockDelivery);
  const sync = new NotificationSync(gateway, prefs, { maxTotal: PLATFORM_LIMIT, horizonDays: 60, maxPerReminder: 60 });
  const repo = new SqliteReminderRepository(db);
  const service = new ReminderService(repo, sync, { now: () => new Date() }, () => Crypto.randomUUID());
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  // La configuración de IA se lee en cada uso: cambiar ajustes no requiere reiniciar.
  const getAiTransport = (): AiTransport | null => {
    const ai = settings.ai;
    if (ai.mode === 'direct') return new DirectGeminiTransport(() => secureSecretStore.get('gemini_api_key'), ai.model);
    if (ai.mode === 'proxy' && ai.proxyUrl) return new ProxyGeminiTransport(ai.proxyUrl, () => secureSecretStore.get('gemini_proxy_token'));
    return null;
  };

  const deviceId = async () => {
    let id = await kv.get<string>('device.id');
    if (!id) {
      id = Crypto.randomUUID();
      await kv.set('device.id', id);
    }
    return id;
  };

  const jarvisHandler = new JarvisCommandHandler(service, () => ({ allowWrite: settings.jarvis.allowWrite }), deviceTimeZone);
  const jarvis = new JarvisConnector(
    () => ({ enabled: settings.jarvis.enabled, baseUrl: settings.jarvis.baseUrl }),
    () => secureSecretStore.get('jarvis_token'),
    deviceId,
    jarvisHandler,
    {
      load: async () => (await kv.get<JarvisEvent[]>('jarvis.outbox')) ?? [],
      save: (events) => kv.set('jarvis.outbox', events),
    },
    appVersion,
  );

  // Propaga cambios a JARVIS (solo si está activado; nunca bloquea la app).
  service.subscribe((e) => {
    if (!settings.jarvis.enabled) return;
    jarvis.publish(toJarvisEvent(e, Crypto.randomUUID(), new Date(), deviceTimeZone())).catch((err) => reportError(err, 'jarvis'));
  });

  // --- Sincronización con Netlify Database (opcional) ---
  const syncServerUrl = () => {
    const url = settings.sync.serverUrl.trim();
    if (url) return url;
    // En la web, el propio sitio de Netlify sirve la API.
    return typeof window !== 'undefined' && window.location?.origin?.startsWith('http') ? window.location.origin : '';
  };
  const syncService = new SyncService(
    repo,
    kv,
    async () => {
      if (!settings.sync.enabled) return null;
      const url = syncServerUrl();
      const code = await secureSecretStore.get('sync_code');
      return url && code ? new HttpSyncTransport(url, code) : null;
    },
    (count) => service.afterRemoteChanges(count),
  );
  let syncTimer: ReturnType<typeof setTimeout> | null = null;
  service.subscribe((e) => {
    if (e.type === 'synced' || !settings.sync.enabled || !settings.sync.auto) return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncService.syncNow().catch((err) => reportError(err, 'sync'));
    }, 2500);
  });
  if (settings.sync.enabled && settings.sync.auto) {
    syncService.syncNow().catch((err) => reportError(err, 'sync'));
  }

  const saveSettings = async (next: AppSettings) => {
    const soundChanged = next.notificationSound !== settings.notificationSound || next.notificationVibration !== settings.notificationVibration || next.alarmClockDelivery !== settings.alarmClockDelivery;
    settings = next;
    await kv.set(SETTINGS_KEY, next);
    if (soundChanged) await service.syncNotifications();
  };

  const createAssistant = () =>
    new AssistantEngine({
      service,
      getTransport: getAiTransport,
      now: () => new Date(),
      timeZone: deviceTimeZone,
      defaultTime: () => settings.defaultTime,
      organizerConsent: () => settings.ai.privacyAccepted,
      grantOrganizerConsent: () => {
        saveSettings({ ...settings, ai: { ...settings.ai, privacyAccepted: true } }).catch((e) => reportError(e, 'settings'));
      },
      syncNow: async () => {
        if (!settings.sync.enabled) return 'La sincronización está desactivada. Actívala en Ajustes → Sincronización.';
        const r = await syncService.syncNow();
        return r.applied > 0 ? `Sincronizado. He traído ${r.applied} ${r.applied === 1 ? 'cambio' : 'cambios'} de tus otros dispositivos.` : 'Sincronizado. Todo estaba al día.';
      },
    });

  return { service, kv, secrets: secureSecretStore, getSettings, saveSettings, getAiTransport, createAssistant, jarvis, sync: syncService, syncServerUrl, appVersion };
}
