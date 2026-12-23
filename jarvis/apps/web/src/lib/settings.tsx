import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readStore, writeStore } from './storage';

export const ACCENTS = {
  naranja: { label: 'Naranja', hex: '#ff7a1a', soft: '#ffa552', light: '#c2510a' },
  ambar: { label: 'Ámbar', hex: '#ffb020', soft: '#ffd06b', light: '#946000' },
  cobre: { label: 'Cobre', hex: '#e8633a', soft: '#ff9a76', light: '#b8431f' },
  azul: { label: 'Azul eléctrico', hex: '#2f7bff', soft: '#7fb0ff', light: '#1f5fe0' },
  cian: { label: 'Cian', hex: '#22d3ee', soft: '#8beeff', light: '#0e7490' },
} as const;
export type AccentId = keyof typeof ACCENTS;

export type Theme = 'dark' | 'light' | 'system';

export interface Appearance {
  theme: Theme;
  accent: AccentId;
  grid: boolean;
  /** Intensidad de las animaciones del núcleo: 0 = estático, 1 = normal, 1.5 = intenso. */
  motion: 0 | 0.5 | 1 | 1.5;
  particles: boolean;
}

const DEFAULTS: Appearance = { theme: 'dark', accent: 'naranja', grid: true, motion: 1, particles: true };
const KEY = 'jarvis.appearance';
const ORANGE_KEY = 'jarvis.appearance.naranja';

/** El azul fue el color de serie de la 1.5 y la 1.6, no una elección: al volver al naranja (ADR-039) se cambia una sola vez. */
function load(): Appearance {
  const saved = readStore<Partial<Appearance>>(KEY, {});
  if (saved.accent === 'azul' && !readStore(ORANGE_KEY, false)) saved.accent = 'naranja';
  writeStore(ORANGE_KEY, true);
  return { ...DEFAULTS, ...saved };
}

const wantsLight = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: light)').matches;

function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

const Ctx = createContext<{ appearance: Appearance; light: boolean; update: (p: Partial<Appearance>) => void; reset: () => void } | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearance] = useState<Appearance>(load);
  const [systemLight, setSystemLight] = useState(wantsLight);
  const light = appearance.theme === 'light' || (appearance.theme === 'system' && systemLight);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const on = () => setSystemLight(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);

  useEffect(() => {
    const a = ACCENTS[appearance.accent] ?? ACCENTS.naranja;
    const root = document.documentElement;
    root.style.setProperty('--accent', light ? a.light : a.hex);
    root.style.setProperty('--accent-soft', light ? a.light : a.soft);
    root.style.setProperty('--accent-rgb', hexToRgb(light ? a.light : a.hex));
    root.dataset.theme = light ? 'light' : 'dark';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#eef3fb' : '#050A14');
    root.dataset.motion = appearance.motion === 0 ? 'off' : 'on';
    writeStore(KEY, appearance);
  }, [appearance, light]);

  const value = useMemo(
    () => ({
      appearance,
      light,
      update: (p: Partial<Appearance>) => setAppearance((s) => ({ ...s, ...p })),
      reset: () => setAppearance(DEFAULTS),
    }),
    [appearance, light],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettings() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSettings fuera de SettingsProvider');
  return v;
}

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
