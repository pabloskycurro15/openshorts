export interface Palette {
  dark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  textFaint: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  danger: string;
  success: string;
  warning: string;
  shadow: string;
}

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;
export const font = {
  title: { fontSize: 28, fontWeight: '700' as const, letterSpacing: -0.5 },
  h2: { fontSize: 20, fontWeight: '700' as const, letterSpacing: -0.2 },
  h3: { fontSize: 16, fontWeight: '600' as const },
  body: { fontSize: 15, fontWeight: '400' as const },
  small: { fontSize: 13, fontWeight: '400' as const },
  tiny: { fontSize: 11, fontWeight: '600' as const, letterSpacing: 0.4 },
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

/** Luminancia relativa WCAG para elegir texto blanco o negro con contraste suficiente. */
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function readableOn(hex: string): string {
  return luminance(hex) > 0.45 ? '#0B1020' : '#FFFFFF';
}

export function buildPalette(dark: boolean, accent: string): Palette {
  const primary = isValidHex(accent) ? accent : '#6C5CE7';
  return dark
    ? {
        dark,
        bg: '#0A0E17',
        surface: '#121826',
        surfaceAlt: '#1A2234',
        border: '#242E44',
        text: '#F1F5F9',
        textMuted: '#A3B0C5',
        textFaint: '#6B7A93',
        primary,
        primarySoft: alpha(primary, 0.18),
        onPrimary: readableOn(primary),
        danger: '#F87171',
        success: '#34D399',
        warning: '#FBBF24',
        shadow: '#000000',
      }
    : {
        dark,
        bg: '#F4F6FB',
        surface: '#FFFFFF',
        surfaceAlt: '#EEF1F7',
        border: '#E2E8F0',
        text: '#0F172A',
        textMuted: '#475569',
        textFaint: '#8A97AB',
        primary,
        primarySoft: alpha(primary, 0.12),
        onPrimary: readableOn(primary),
        danger: '#DC2626',
        success: '#059669',
        warning: '#D97706',
        shadow: '#0F172A',
      };
}
