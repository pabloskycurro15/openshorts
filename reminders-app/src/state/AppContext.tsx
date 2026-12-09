import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, useColorScheme } from 'react-native';
import type { AppSettings } from '../data/settings';
import { getNotificationHealth, type NotificationHealth } from '../services/notifications/permissions';
import { buildPalette, type Palette } from '../ui/theme/theme';
import { reportError } from '../utils/errors';
import type { Account } from '../services/AccountService';
import { disablePush, enablePush } from '../services/pwa';
import type { Container } from './container';

interface AppContextValue {
  container: Container;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings> | ((s: AppSettings) => AppSettings)) => Promise<void>;
  /** Se incrementa con cada cambio de datos: las pantallas recargan al cambiar. */
  revision: number;
  health: NotificationHealth | null;
  refreshHealth: () => Promise<void>;
  palette: Palette;
  /** Cuenta con la sesión iniciada (null = pantalla de bienvenida). */
  account: Account | null;
  signIn: (account: Account) => void;
  signOut: (opts?: { alreadyLoggedOut?: boolean }) => Promise<void>;
}

const Ctx = createContext<AppContextValue | null>(null);

export function AppProvider({ container, children }: { container: Container; children: React.ReactNode }) {
  const [settings, setSettings] = useState(container.getSettings());
  const [revision, setRevision] = useState(0);
  const [health, setHealth] = useState<NotificationHealth | null>(null);
  const scheme = useColorScheme();
  const lastDay = useRef(new Date().toDateString());
  const [account, setAccount] = useState<Account | null>(container.account.current());

  useEffect(() => container.onSessionExpired(() => setAccount(null)), [container]);
  // Al abrir: si la cuenta se borró o la sesión caducó en el servidor, se vuelve a la bienvenida.
  useEffect(() => {
    if (!container.account.current()) return;
    container.account.verify().then((ok) => {
      if (!ok) container.account.expire().then(() => setAccount(null));
    });
  }, [container]);

  const signIn = useCallback(
    (a: Account) => {
      setAccount(a);
      enablePush().catch(() => undefined);
      // Cuenta nueva o distinta: se sube y descarga todo desde cero.
      container.sync
        .resetState()
        .then(() => container.sync.syncNow())
        .catch((e) => reportError(e, 'sync'));
    },
    [container],
  );
  const signOut = useCallback(
    async (opts?: { alreadyLoggedOut?: boolean }) => {
      await disablePush().catch(() => undefined);
      if (!opts?.alreadyLoggedOut) await container.account.logout();
      await container.sync.resetState();
      setAccount(null);
    },
    [container],
  );

  useEffect(() => container.service.subscribe(() => setRevision((r) => r + 1)), [container]);
  // Viajes, memoria, reglas, objetivos…: también refrescan las pantallas.
  useEffect(() => container.docs.subscribe(() => setRevision((r) => r + 1)), [container]);

  const refreshHealth = useCallback(async () => {
    try {
      setHealth(await getNotificationHealth());
    } catch (e) {
      reportError(e, 'permissions');
    }
  }, []);

  useEffect(() => {
    getNotificationHealth()
      .then(setHealth)
      .catch((e) => reportError(e, 'permissions'));
    // Al volver a primer plano: rellenar la ventana de avisos, refrescar permisos
    // (pueden cambiarse en Ajustes del sistema) y refrescar "hoy" si cambió el día.
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      container.service.syncNotifications();
      refreshHealth();
      const today = new Date().toDateString();
      if (today !== lastDay.current) {
        lastDay.current = today;
        setRevision((r) => r + 1);
      }
    });
    return () => sub.remove();
  }, [container, refreshHealth]);

  const updateSettings = useCallback<AppContextValue['updateSettings']>(
    async (patch) => {
      const current = container.getSettings();
      const next = typeof patch === 'function' ? patch(current) : { ...current, ...patch };
      setSettings(next);
      try {
        await container.saveSettings(next);
      } catch (e) {
        reportError(e, 'settings');
      }
    },
    [container],
  );

  // JARVIS (si está activo): consulta órdenes mientras la app está en primer plano.
  // En segundo plano no se consulta (ver docs/JARVIS_API.md).
  const jarvisOn = settings.jarvis.enabled;
  const pollMs = Math.max(15, settings.jarvis.pollSeconds) * 1000;
  useEffect(() => {
    if (!jarvisOn) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) return;
      container.jarvis.poll().catch(() => undefined);
      timer = setInterval(() => container.jarvis.poll().catch(() => undefined), pollMs);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', (st) => (st === 'active' ? start() : stop()));
    return () => {
      stop();
      sub.remove();
    };
  }, [container, jarvisOn, pollMs]);

  const dark = settings.themeMode === 'system' ? scheme === 'dark' : settings.themeMode === 'dark';
  const palette = useMemo(() => buildPalette(dark, settings.accentColor), [dark, settings.accentColor]);

  const value = useMemo(
    () => ({ container, settings, updateSettings, revision, health, refreshHealth, palette, account, signIn, signOut }),
    [container, settings, updateSettings, revision, health, refreshHealth, palette, account, signIn, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp fuera de AppProvider');
  return v;
}

export function usePalette(): Palette {
  return useApp().palette;
}

/** Carga datos asíncronos y los recarga cuando cambian los recordatorios. */
export function useLiveQuery<T>(query: (c: Container) => Promise<T>, deps: unknown[] = []): { data: T | undefined; loading: boolean; reload: () => void } {
  const { container, revision } = useApp();
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const queryRef = useRef(query);
  useEffect(() => {
    queryRef.current = query;
  });

  // Mantiene los datos anteriores mientras recarga (sin parpadeos).
  useEffect(() => {
    let alive = true;
    queryRef
      .current(container)
      .then((d) => alive && setData(d))
      .catch((e) => reportError(e, 'query'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [container, revision, tick, ...deps]);

  return { data, loading, reload: () => setTick((t) => t + 1) };
}
