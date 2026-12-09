/**
 * Registro de comandos (paleta Ctrl/Cmd+K y atajos de teclado).
 * Cada comando hace algo real en la app: navegar, crear, cambiar un ajuste…
 */
import { router, type Href } from 'expo-router';
import type { AppSettings } from '../data/settings';
import { PROFILES } from '../domain/extras';
import { PROFILE_META } from '../domain/profiles';
import type { Container } from '../state/container';

export interface CommandCtx {
  container: Container;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  toast: (text: string) => void;
}

export interface Command {
  id: string;
  label: string;
  group: 'Ir a' | 'Crear' | 'Acciones' | 'Perfil';
  icon: string;
  keywords?: string;
  /** Atajo por defecto ("mod" = Ctrl en Windows/Linux, ⌘ en Mac). */
  shortcut?: string;
  run: (ctx: CommandCtx) => void | Promise<void>;
}

const go = (href: string) => () => router.push(href as Href);

export const COMMANDS: Command[] = [
  { id: 'palette', label: 'Abrir la paleta de comandos', group: 'Acciones', icon: 'search-outline', shortcut: 'mod+k', run: () => undefined },
  { id: 'new', label: 'Nuevo recordatorio', group: 'Crear', icon: 'add-circle-outline', keywords: 'crear tarea añadir', shortcut: 'alt+n', run: go('/reminder/new') },
  { id: 'nav.home', label: 'Inicio', group: 'Ir a', icon: 'planet-outline', keywords: 'dashboard panel hoy', shortcut: 'alt+1', run: () => router.navigate('/') },
  { id: 'nav.calendar', label: 'Agenda', group: 'Ir a', icon: 'calendar-clear-outline', keywords: 'calendario', shortcut: 'alt+2', run: () => router.navigate('/calendar') },
  { id: 'nav.assistant', label: 'Núcleo (asistente)', group: 'Ir a', icon: 'radio-button-on-outline', keywords: 'ia voz asistente', shortcut: 'alt+3', run: () => router.navigate('/assistant') },
  { id: 'nav.settings', label: 'Ajustes', group: 'Ir a', icon: 'options-outline', keywords: 'configuración', shortcut: 'alt+4', run: () => router.navigate('/settings') },
  { id: 'nav.tools', label: 'Centro de control', group: 'Ir a', icon: 'grid-outline', keywords: 'herramientas funciones', shortcut: 'alt+0', run: go('/tools') },
  { id: 'plan.day', label: 'Reorganizar mi día', group: 'Acciones', icon: 'git-compare-outline', keywords: 'planificar reorganizar solapamientos', shortcut: 'alt+p', run: go('/plan?tab=day') },
  { id: 'plan.decide', label: '¿Qué hago primero?', group: 'Acciones', icon: 'compass-outline', keywords: 'decidir prioridad siguiente', shortcut: 'alt+d', run: go('/plan?tab=decide') },
  { id: 'plan.load', label: 'Ver carga de la semana', group: 'Acciones', icon: 'pulse-outline', keywords: 'sobrecarga semana', run: go('/plan?tab=load') },
  { id: 'nav.profiles', label: 'Perfiles y objetivos', group: 'Ir a', icon: 'people-outline', keywords: 'metas estadísticas', run: go('/profiles') },
  { id: 'nav.trips', label: 'Modo viaje', group: 'Ir a', icon: 'airplane-outline', keywords: 'viajes maleta', run: go('/trips') },
  { id: 'nav.scan', label: 'Escanear un documento', group: 'Crear', icon: 'scan-outline', keywords: 'foto pdf ocr', run: go('/scan') },
  { id: 'nav.import', label: 'Importar archivo (CSV, JSON, ICS)', group: 'Crear', icon: 'download-outline', keywords: 'calendario google outlook', run: go('/import') },
  { id: 'nav.automations', label: 'Automatizaciones', group: 'Ir a', icon: 'flash-outline', keywords: 'reglas', run: go('/automations') },
  { id: 'nav.memory', label: 'Memoria', group: 'Ir a', icon: 'bulb-outline', keywords: 'preferencias', run: go('/memory') },
  { id: 'nav.backups', label: 'Copias de seguridad', group: 'Ir a', icon: 'shield-checkmark-outline', keywords: 'backup restaurar', run: go('/backups') },
  { id: 'nav.shortcuts', label: 'Guía de comandos y atajos', group: 'Ir a', icon: 'keypad-outline', keywords: 'teclado ayuda', shortcut: 'alt+slash', run: go('/shortcuts') },
  {
    id: 'theme.toggle',
    label: 'Cambiar tema claro/oscuro',
    group: 'Acciones',
    icon: 'contrast-outline',
    keywords: 'modo oscuro claro',
    shortcut: 'alt+t',
    run: ({ settings, updateSettings, toast }) => {
      const next = settings.themeMode === 'light' ? 'dark' : 'light';
      updateSettings({ themeMode: next });
      toast(next === 'dark' ? 'Tema oscuro' : 'Tema claro');
    },
  },
  {
    id: 'sync.now',
    label: 'Sincronizar ahora',
    group: 'Acciones',
    icon: 'sync-outline',
    keywords: 'nube cuenta',
    run: async ({ container, toast }) => {
      try {
        const r = await container.sync.syncNow();
        toast(r.applied ? `Sincronizado: ${r.applied} cambios recibidos` : 'Sincronizado: todo al día');
      } catch {
        toast('No se pudo sincronizar ahora');
      }
    },
  },
  {
    id: 'backup.now',
    label: 'Crear copia de seguridad ahora',
    group: 'Acciones',
    icon: 'save-outline',
    run: async ({ container, toast }) => {
      try {
        await container.backups.createLocal('manual', 'Desde la paleta');
        toast('Copia guardada en este dispositivo');
      } catch {
        toast('No se pudo crear la copia');
      }
    },
  },
  { id: 'profile.all', label: 'Ver todos los perfiles', group: 'Perfil', icon: 'albums-outline', run: ({ updateSettings, toast }) => (updateSettings({ activeProfile: 'all' }), toast('Viendo todos los perfiles')) },
  ...PROFILES.map(
    (p, i): Command => ({
      id: `profile.${p}`,
      label: `Cambiar al perfil ${PROFILE_META[p].label}`,
      group: 'Perfil',
      icon: PROFILE_META[p].icon,
      shortcut: `alt+shift+${i + 1}`,
      run: ({ updateSettings, toast }) => {
        updateSettings({ activeProfile: p });
        toast(`Perfil: ${PROFILE_META[p].label}`);
      },
    }),
  ),
];

// ------------------------------------------------------------ Atajos

export function effectiveShortcuts(custom: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of COMMANDS) {
    const s = custom[c.id] ?? c.shortcut;
    if (s) out[c.id] = s;
  }
  return out;
}

const KEY_NAMES: Record<string, string> = { '/': 'slash', ' ': 'space', escape: 'esc', arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right' };

/** Combinación normalizada de un evento de teclado: "mod+shift+k", "alt+1"… */
export function comboFromEvent(e: { key: string; code?: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): string | null {
  // Con Alt/Mayús, `key` cambia según el teclado (p. ej. Alt+1 = "¡" en Mac): se usa `code`.
  let key = e.key.toLowerCase();
  if (e.code?.startsWith('Digit')) key = e.code.slice(5);
  else if (e.code?.startsWith('Key')) key = e.code.slice(3).toLowerCase();
  else if (e.code === 'Slash') key = '/';
  key = KEY_NAMES[key] ?? key;
  if (['control', 'meta', 'alt', 'shift', 'os'].includes(key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('mod');
  if (e.altKey) parts.push('alt');
  if (e.shiftKey) parts.push('shift');
  if (!parts.length || (parts.length === 1 && parts[0] === 'shift')) return null; // sin modificador no es atajo
  return [...parts, key].join('+');
}

export function formatShortcut(s: string, mac: boolean): string {
  return s
    .split('+')
    .map((k) => (k === 'mod' ? (mac ? '⌘' : 'Ctrl') : k === 'alt' ? (mac ? '⌥' : 'Alt') : k === 'shift' ? (mac ? '⇧' : 'Mayús') : k === 'slash' ? '/' : k.length === 1 ? k.toUpperCase() : k))
    .join(mac ? '' : '+');
}

export function isMac(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
}

// Apertura de la paleta desde cualquier parte (botones en móvil).
let opener: (() => void) | null = null;
export function setPaletteOpener(fn: (() => void) | null) {
  opener = fn;
}
export function openPalette() {
  opener?.();
}
