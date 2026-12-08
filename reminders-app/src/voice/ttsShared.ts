/** Código común de la síntesis de voz (móvil y web). */
export interface SpeakOptions {
  language: string;
  rate: number;
  voice?: string | null;
  onDone?: () => void;
}

/** Limpia símbolos que el TTS leería literalmente. */
export function cleanForSpeech(text: string): string {
  return text
    .replace(/[«»"“”*_#`]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Tiempo máximo razonable para leer un texto (por si el sistema no avisa al acabar). */
export function speechWatchdogMs(text: string, rate: number): number {
  return Math.round((text.length * 85) / Math.max(0.5, rate)) + 4000;
}
