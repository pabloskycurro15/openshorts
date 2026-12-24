import type { ProfileId } from '../domain/extras';
import { isActiveProfile } from '../domain/profiles';
import { DEFAULT_WORKDAY, type Workday } from '../domain/planning';
import type { CustomCategory } from '../domain/types';

export type ThemeMode = 'system' | 'light' | 'dark';
export type AiMode = 'disabled' | 'account' | 'direct' | 'proxy';

export interface AppSettings {
  /** Versión del formato de ajustes (para migraciones). */
  settingsVersion: number;
  themeMode: ThemeMode;
  accentColor: string;
  notificationSound: boolean;
  notificationVibration: boolean;
  /** Android: usa `setAlarmClock` (máxima puntualidad; muestra icono de alarma). */
  alarmClockDelivery: boolean;
  defaultTime: string;
  voiceEnabled: boolean;
  voiceLanguage: string;
  voiceRate: number;
  voiceId: string | null;
  speakResponses: boolean;
  ai: {
    mode: AiMode;
    model: string;
    proxyUrl: string;
    /** El usuario ha leído y aceptado el aviso de privacidad de la IA. */
    privacyAccepted: boolean;
    /** Permiso para que el asistente lea los próximos recordatorios (sin notas) al conversar. */
    shareAgenda: boolean;
  };
  jarvis: {
    enabled: boolean;
    baseUrl: string;
    /** Por defecto JARVIS solo puede leer; escribir requiere activarlo explícitamente. */
    allowWrite: boolean;
    pollSeconds: number;
  };
  /** Copia de tus recordatorios en tu cuenta (base de datos de Supabase). */
  sync: {
    enabled: boolean;
    /** URL del servidor de cuentas (sitio de Netlify), p. ej. https://mi-sitio.netlify.app */
    serverUrl: string;
    /** Sincroniza sola tras cada cambio y al abrir la app. */
    auto: boolean;
  };
  customCategories: CustomCategory[];
  onboardingDone: boolean;
  /** Perfil que se está viendo ('all' = todos). Por dispositivo. */
  activeProfile: ProfileId | 'all';
  /** Usar las memorias activas como contexto en las peticiones de IA. */
  memoryEnabled: boolean;
  /** Jornada para el planificador y la predicción de sobrecarga. */
  workday: Workday;
  /** Atajos de teclado personalizados: id de comando -> combinación (p. ej. "mod+shift+n"). */
  shortcuts: Record<string, string>;
  /** Copia local automática una vez al día. */
  autoBackup: boolean;
}

/** Verde "fósforo" por defecto; el ámbar es el color secundario fijo de la identidad. */
export const ACCENT_PRESETS = ['#34E89E', '#5CF2D6', '#B8F35A', '#4FC3F7', '#FF8A5C', '#FF5C8A', '#E8E46A', '#C3A6FF'];
const LEGACY_DEFAULT_ACCENT = '#6C5CE7';

// Acceso directo a process.env.EXPO_PUBLIC_*: Expo solo inyecta las variables escritas así.
// Estas variables NO son secretas (acaban dentro de la app compilada).
export const SETTINGS_VERSION = 2;
/**
 * Servidor de Órbita (IA y avisos). En la web publicada se usa el propio sitio
 * (así funciona en cualquier dominio de Netlify sin configurar nada); en el
 * móvil, la variable EXPO_PUBLIC_SYNC_URL o el sitio por defecto.
 */
function hostedOrigin(): string | null {
  const loc = (globalThis as { location?: { protocol?: string; hostname?: string; origin?: string } }).location;
  if (!loc?.origin || loc.protocol !== 'https:' || loc.hostname === 'localhost') return null;
  return loc.origin;
}
export const DEFAULT_SERVER_URL = process.env.EXPO_PUBLIC_SYNC_URL || hostedOrigin() || 'https://recordatorios-ia-2.netlify.app';

export const DEFAULT_SETTINGS: AppSettings = {
  settingsVersion: SETTINGS_VERSION,
  themeMode: 'dark',
  accentColor: ACCENT_PRESETS[0],
  notificationSound: true,
  notificationVibration: true,
  alarmClockDelivery: false,
  defaultTime: '09:00',
  voiceEnabled: true,
  voiceLanguage: 'es-ES',
  voiceRate: 1.0,
  voiceId: null,
  speakResponses: true,
  ai: {
    // Gemini a través de tu cuenta: la clave vive en el servidor, nunca en el móvil.
    mode: 'account',
    model: process.env.EXPO_PUBLIC_GEMINI_MODEL || 'gemini-3.5-flash-lite',
    proxyUrl: process.env.EXPO_PUBLIC_GEMINI_PROXY_URL || '',
    privacyAccepted: false,
    shareAgenda: false,
  },
  jarvis: {
    enabled: false,
    baseUrl: process.env.EXPO_PUBLIC_JARVIS_URL || '',
    allowWrite: false,
    pollSeconds: 60,
  },
  sync: {
    enabled: true,
    serverUrl: '',
    auto: true,
  },
  customCategories: [],
  onboardingDone: false,
  activeProfile: 'all',
  memoryEnabled: true,
  workday: { ...DEFAULT_WORKDAY },
  shortcuts: {},
  autoBackup: true,
};

/** Fusiona valores guardados con los predeterminados (tolera versiones antiguas). */
export function mergeSettings(saved: Partial<AppSettings> | null | undefined): AppSettings {
  if (!saved || typeof saved !== 'object') return structuredCloneSafe(DEFAULT_SETTINGS);
  const merged: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...saved,
    // El violeta del diseño anterior pasa al nuevo verde por defecto.
    accentColor: !saved.accentColor || saved.accentColor === LEGACY_DEFAULT_ACCENT ? DEFAULT_SETTINGS.accentColor : saved.accentColor,
    ai: { ...DEFAULT_SETTINGS.ai, ...(saved.ai ?? {}) },
    jarvis: { ...DEFAULT_SETTINGS.jarvis, ...(saved.jarvis ?? {}) },
    sync: { ...DEFAULT_SETTINGS.sync, ...(saved.sync ?? {}) },
    customCategories: Array.isArray(saved.customCategories) ? saved.customCategories : [],
    activeProfile: isActiveProfile(saved.activeProfile) ? saved.activeProfile : 'all',
    workday: { ...DEFAULT_WORKDAY, ...(saved.workday ?? {}) },
    shortcuts: saved.shortcuts && typeof saved.shortcuts === 'object' ? Object.fromEntries(Object.entries(saved.shortcuts).filter(([k, v]) => typeof k === 'string' && typeof v === 'string').slice(0, 60)) : {},
  };
  // v1 → v2: llegan las cuentas. La IA pasa a ir por la cuenta y la copia en la nube se activa.
  if ((saved.settingsVersion ?? 1) < 2) {
    if (merged.ai.mode === 'disabled') merged.ai = { ...merged.ai, mode: 'account' };
    merged.sync = { ...merged.sync, enabled: true };
  }
  merged.settingsVersion = SETTINGS_VERSION;
  return merged;
}

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

export const SETTINGS_KEY = 'settings.v1';
