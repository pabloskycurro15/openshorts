/**
 * Identidad visual "Órbita": fondo de espacio profundo, verde fósforo como
 * color principal y ámbar como secundario (horas, cuentas atrás, avisos).
 * Tipografías: Space Grotesk (texto) y JetBrains Mono (cifras y etiquetas HUD).
 */
export interface Palette {
  dark: boolean;
  bg: string;
  bgDeep: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  textFaint: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  /** Color secundario de la identidad (ámbar). */
  secondary: string;
  secondarySoft: string;
  danger: string;
  success: string;
  warning: string;
  shadow: string;
}

export const AMBER = '#FFB648';
export const AMBER_DARK = '#B86E00';

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 14, lg: 22, xl: 30, pill: 999 } as const;

/** Familias cargadas en app/_layout.tsx con expo-font. */
export const families = {
  regular: 'SpaceGrotesk_400Regular',
  medium: 'SpaceGrotesk_500Medium',
  semibold: 'SpaceGrotesk_600SemiBold',
  bold: 'SpaceGrotesk_700Bold',
  mono: 'JetBrainsMono_500Medium',
  monoBold: 'JetBrainsMono_700Bold',
} as const;

export const font = {
  display: { fontFamily: families.bold, fontSize: 44, lineHeight: 46, letterSpacing: -1.6 },
  title: { fontFamily: families.bold, fontSize: 30, lineHeight: 34, letterSpacing: -0.9 },
  h2: { fontFamily: families.semibold, fontSize: 21, lineHeight: 26, letterSpacing: -0.4 },
  h3: { fontFamily: families.semibold, fontSize: 16, lineHeight: 21, letterSpacing: -0.1 },
  body: { fontFamily: families.regular, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: families.regular, fontSize: 13, lineHeight: 18 },
  tiny: { fontFamily: families.mono, fontSize: 10.5, lineHeight: 14, letterSpacing: 1.4, textTransform: 'uppercase' as const },
  mono: { fontFamily: families.mono, fontSize: 14, lineHeight: 18, letterSpacing: 0.2 },
  monoBig: { fontFamily: families.monoBold, fontSize: 34, lineHeight: 38, letterSpacing: -1 },
};

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function isValidHex(hex: string): boolean {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex);
}

/** Color con transparencia (0-1) a partir de un hex. */
export function alpha(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** Oscurece (amount < 0) o aclara (amount > 0) un hex. */
export function shade(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (c: number) => Math.round(Math.max(0, Math.min(255, amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)));
  return `#${[f(r), f(g), f(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Luminancia relativa WCAG para elegir texto claro u oscuro con contraste suficiente. */
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function readableOn(hex: string): string {
  return luminance(hex) > 0.45 ? '#04140C' : '#FFFFFF';
}

export function buildPalette(dark: boolean, accent: string): Palette {
  const base = isValidHex(accent) ? accent : '#34E89E';
  if (dark) {
    return {
      dark,
      bg: '#070A12',
      bgDeep: '#03050A',
      surface: '#0E1420',
      surfaceAlt: '#151D2C',
      border: '#1E2A3D',
      text: '#E9F1EC',
      textMuted: '#93A3B5',
      textFaint: '#5A6B80',
      primary: base,
      primarySoft: alpha(base, 0.14),
      onPrimary: readableOn(base),
      secondary: AMBER,
      secondarySoft: alpha(AMBER, 0.14),
      danger: '#FF6B6B',
      success: base,
      warning: AMBER,
      shadow: '#000000',
    };
  }
  // En claro, el verde y el ámbar se oscurecen para mantener contraste AA sobre blanco.
  const primary = luminance(base) > 0.35 ? shade(base, -0.42) : base;
  return {
    dark,
    bg: '#F3F6F2',
    bgDeep: '#E7EDE8',
    surface: '#FFFFFF',
    surfaceAlt: '#EBF0EC',
    border: '#D9E2DC',
    text: '#0B1A12',
    textMuted: '#4A5B52',
    textFaint: '#7F8F86',
    primary,
    primarySoft: alpha(primary, 0.12),
    onPrimary: readableOn(primary),
    secondary: AMBER_DARK,
    secondarySoft: alpha(AMBER_DARK, 0.12),
    danger: '#D63A3A',
    success: primary,
    warning: AMBER_DARK,
    shadow: '#0B1A12',
  };
}
