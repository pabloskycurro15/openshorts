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
import { DirectGeminiTransport, ProxyGeminiTransport, type AiTransport, type ChatTurn } from '../ai/GeminiClient';
import { deviceTimeZone } from '../domain/dates';
import { openAppDatabase } from '../data/expoSqlite';
import { DocStore } from '../data/DocStore';
import { KeyValueStore } from '../data/KeyValueStore';
import { SqliteReminderRepository } from '../data/ReminderRepository';
import { secureSecretStore, type SecretStore } from '../data/secrets';
import { DEFAULT_SERVER_URL, mergeSettings, SETTINGS_KEY, type AppSettings } from '../data/settings';
import { toJarvisEvent } from '../integrations/jarvis/events';
import { JarvisCommandHandler } from '../integrations/jarvis/JarvisCommandHandler';
import { JarvisConnector } from '../integrations/jarvis/JarvisConnector';
import type { JarvisEvent } from '../integrations/jarvis/protocol';
import { createExpoGateway, PLATFORM_LIMIT } from '../services/notifications/expoGateway';
import { StoppedAlarms } from '../services/notifications/alarms';
import { NotificationSync } from '../services/notifications/NotificationSync';
import { ReminderService } from '../services/ReminderService';
import { AccountService } from '../services/AccountService';
import { configurePush, registerServiceWorker } from '../services/pwa';
import { SupabaseSyncTransport, SyncService } from '../services/SyncService';
import { AutomationEngine } from '../services/AutomationEngine';
import { BackupService } from '../services/BackupService';
import { Workspace } from '../services/Workspace';
import { memoryContext, newMemories } from '../domain/memory';
import { sha256Hex } from '../utils/hash';
import { getSupabase } from '../services/supabase';
import { AppError, reportError } from '../utils/errors';

export interface Container {
  service: ReminderService;
  kv: KeyValueStore;
  /** Documentos de la app: viajes, memoria, automatizaciones, objetivos… */
  docs: DocStore;
  ws: Workspace;
  automations: AutomationEngine;
  backups: BackupService;
  /** Memorias activas como contexto para la IA ('' si la memoria está desactivada). */
  memoryContext(): Promise<string>;
  /** Token de la sesión (para el escáner), o null. */
  sessionToken(): Promise<string | null>;
  secrets: SecretStore;
  getSettings(): AppSettings;
  saveSettings(next: AppSettings): Promise<void>;
  /** Transporte de IA según ajustes, o null si la IA está desactivada. */
  getAiTransport(): AiTransport | null;
  createAssistant(): AssistantEngine;
  /** Para la alarma de esa aparición: no vuelve a insistir. */
  stopAlarm(reminderId: string, date: string, time: string): Promise<void>;
  jarvis: JarvisConnector;
  sync: SyncService;
  account: AccountService;
  /** URL efectiva del servidor (cuentas, Gemini, copia en la nube). */
  syncServerUrl(): string;
  /** Avisa cuando el servidor rechaza la sesión (cuenta borrada o caducada). */
  onSessionExpired(listener: () => void): () => void;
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
  const stopped = new StoppedAlarms(kv);
  await stopped.load();
  const sync = new NotificationSync(gateway, prefs, { maxTotal: PLATFORM_LIMIT, horizonDays: 60, maxPerReminder: 60, stopped: stopped.keys });
  const repo = new SqliteReminderRepository(db);
  const docs = new DocStore(db);
  const service = new ReminderService(repo, sync, { now: () => new Date() }, () => Crypto.randomUUID());
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  // Servidor: el sitio de Netlify (en la web, el propio sitio).
  const syncServerUrl = () => {
    const url = settings.sync.serverUrl.trim();
    if (url) return url;
    if (typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) return window.location.origin;
    return DEFAULT_SERVER_URL;
  };
  const supabase = getSupabase(secureSecretStore);
  const account = new AccountService(kv, supabase);
  await account.load();
  // Web/PWA: service worker y push (en el móvil nativo no hace nada).
  registerServiceWorker().then(() => configurePush({ serverUrl: syncServerUrl, supabase, signedIn: () => !!account.current() }));
  const expiredListeners = new Set<() => void>();
  const sessionExpired = async () => {
    await account.expire();
    expiredListeners.forEach((l) => l());
  };

  // La configuración de IA se lee en cada uso: cambiar ajustes no requiere reiniciar.
  const getAiTransport = (): AiTransport | null => {
    const ai = settings.ai;
    if (ai.mode === 'account') return account.current() ? new ProxyGeminiTransport(`${syncServerUrl().replace(/\/+$/, '')}/api`, () => account.token()) : null;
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

  // --- Copia de los recordatorios en la cuenta (Supabase) ---
  const syncService = new SyncService(
    repo,
    kv,
    async () => {
      if (!settings.sync.enabled || !account.current()) return null;
      return (await account.token()) ? new SupabaseSyncTransport(supabase) : null;
    },
    (count) => service.afterRemoteChanges(count),
    () => new Date(),
    docs,
  );
  const runSync = () =>
    syncService.syncNow().catch((err) => {
      if (err instanceof AppError && err.code === 'sync_auth') sessionExpired();
      else reportError(err, 'sync');
    });
  let syncTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleSync = () => {
    if (!settings.sync.enabled || !settings.sync.auto) return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(runSync, 2500);
  };
  service.subscribe((e) => {
    if (e.type !== 'synced') scheduleSync();
  });
  docs.subscribe((_kind, origin) => {
    if (origin === 'local') scheduleSync();
  });
  if (settings.sync.enabled && settings.sync.auto && account.current()) runSync();

  const ws = new Workspace(docs, () => Crypto.randomUUID());
  const memoryCtx = async () => (settings.memoryEnabled ? memoryContext(await ws.memories()) : '');
  const automations = new AutomationEngine(service, ws);
  automations.start();

  const saveSettings = async (next: AppSettings) => {
    const soundChanged = next.notificationSound !== settings.notificationSound || next.notificationVibration !== settings.notificationVibration || next.alarmClockDelivery !== settings.alarmClockDelivery;
    settings = next;
    await kv.set(SETTINGS_KEY, next);
    if (soundChanged) await service.syncNotifications();
  };

  // La conversación se queda en este dispositivo, separada por cuenta.
  const historyKey = () => `assistant.history:${account.current()?.id ?? 'local'}`;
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
      memoryContext: memoryCtx,
      agendaConsent: () => settings.ai.shareAgenda,
      grantAgendaConsent: () => {
        saveSettings({ ...settings, ai: { ...settings.ai, shareAgenda: true } }).catch((e) => reportError(e, 'settings'));
      },
      remember: async (raw) => {
        if (!settings.memoryEnabled) return [];
        const saved = [];
        for (const m of newMemories(raw, await ws.memories())) saved.push(await ws.saveMemory({ ...m, source: 'learned' }));
        return saved;
      },
      loadHistory: async () => {
        const turns = await kv.get<ChatTurn[]>(historyKey());
        return Array.isArray(turns) ? turns.filter((t) => (t?.role === 'user' || t?.role === 'model') && typeof t.text === 'string') : [];
      },
      saveHistory: (turns) => kv.set(historyKey(), turns),
      syncNow: async () => {
        if (!settings.sync.enabled) return 'La copia en tu cuenta está desactivada. Actívala en Ajustes → Cuenta.';
        const r = await syncService.syncNow();
        return r.applied > 0 ? `Sincronizado. He traído ${r.applied} ${r.applied === 1 ? 'cambio' : 'cambios'} de tus otros dispositivos.` : 'Sincronizado. Todo estaba al día.';
      },
    });

  const backups = new BackupService(
    service,
    docs,
    kv,
    getSettings,
    (s) => saveSettings(s),
    sha256Hex,
    () => (account.current() ? supabase : null),
    () => new Date(),
    () => Crypto.randomUUID(),
  );
  if (settings.autoBackup) backups.autoDaily().catch((e) => reportError(e, 'backup'));

  return { service, kv, docs, ws, automations, backups, memoryContext: memoryCtx, sessionToken: () => account.token(), secrets: secureSecretStore, getSettings, saveSettings, getAiTransport, createAssistant,
    stopAlarm: async (id, date, time) => {
      await stopped.stop(id, date, time);
      await service.syncNotifications();
    },
    jarvis,
    sync: syncService,
    account,
    syncServerUrl,
    onSessionExpired: (l) => {
      expiredListeners.add(l);
      return () => expiredListeners.delete(l);
    },
    appVersion,
  };
}
