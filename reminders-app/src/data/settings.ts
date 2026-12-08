import type { CustomCategory } from '../domain/types';

export type ThemeMode = 'system' | 'light' | 'dark';
export type AiMode = 'disabled' | 'direct' | 'proxy';

export interface AppSettings {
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
  };
  jarvis: {
    enabled: boolean;
    baseUrl: string;
    /** Por defecto JARVIS solo puede leer; escribir requiere activarlo explícitamente. */
    allowWrite: boolean;
    pollSeconds: number;
  };
  customCategories: CustomCategory[];
  onboardingDone: boolean;
}

export const ACCENT_PRESETS = ['#6C5CE7', '#3B82F6', '#06B6D4', '#10B981', '#F59E0B', '#EF4444', '#EC4899', '#8B5CF6'];

// Acceso directo a process.env.EXPO_PUBLIC_*: Expo solo inyecta las variables escritas así.
// Estas variables NO son secretas (acaban dentro de la app compilada).
export const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'system',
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
    mode: 'disabled',
    model: process.env.EXPO_PUBLIC_GEMINI_MODEL || 'gemini-2.5-flash',
    proxyUrl: process.env.EXPO_PUBLIC_GEMINI_PROXY_URL || '',
    privacyAccepted: false,
  },
  jarvis: {
    enabled: false,
    baseUrl: process.env.EXPO_PUBLIC_JARVIS_URL || '',
    allowWrite: false,
    pollSeconds: 60,
  },
  customCategories: [],
  onboardingDone: false,
};

/** Fusiona valores guardados con los predeterminados (tolera versiones antiguas). */
export function mergeSettings(saved: Partial<AppSettings> | null | undefined): AppSettings {
  if (!saved || typeof saved !== 'object') return structuredCloneSafe(DEFAULT_SETTINGS);
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    ai: { ...DEFAULT_SETTINGS.ai, ...(saved.ai ?? {}) },
    jarvis: { ...DEFAULT_SETTINGS.jarvis, ...(saved.jarvis ?? {}) },
    customCategories: Array.isArray(saved.customCategories) ? saved.customCategories : [],
  };
}

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

export const SETTINGS_KEY = 'settings.v1';
