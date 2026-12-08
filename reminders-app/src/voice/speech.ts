/**
 * Voz del asistente.
 *
 * - Reconocimiento (voz → texto): `expo-speech-recognition`, que usa el motor
 *   del sistema (Android SpeechRecognizer / iOS SFSpeechRecognizer). Solo
 *   escucha mientras el usuario pulsa el botón: no hay escucha permanente ni
 *   palabra de activación (requerirían servicio en primer plano, más permisos y
 *   batería; ver docs/VOZ.md).
 * - Síntesis (texto → voz): `expo-speech` (TTS del sistema, sin red).
 */
import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { AppError } from '../utils/errors';

export interface ListenHandlers {
  onPartial?: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (err: AppError) => void;
  onEnd: () => void;
  onVolume?: (level: number) => void;
}

export interface SpeechToText {
  isAvailable(): boolean;
  ensurePermission(): Promise<boolean>;
  start(lang: string, handlers: ListenHandlers): void;
  stop(): void;
  abort(): void;
}

const ERROR_TEXT: Record<string, string> = {
  'no-speech': 'No he oído nada.',
  'speech-timeout': 'No he oído nada.',
  network: 'El reconocimiento de voz necesita conexión en este dispositivo.',
  'not-allowed': 'Necesito permiso de micrófono y reconocimiento de voz.',
  'service-not-allowed': 'El servicio de reconocimiento de voz no está disponible.',
  'language-not-supported': 'El idioma de voz elegido no está disponible en el dispositivo.',
  'audio-capture': 'No se pudo acceder al micrófono.',
  busy: 'El reconocimiento de voz está ocupado. Inténtalo de nuevo.',
};

export const speechToText: SpeechToText = {
  isAvailable() {
    try {
      return ExpoSpeechRecognitionModule.isRecognitionAvailable();
    } catch {
      return false;
    }
  },

  async ensurePermission() {
    const current = await ExpoSpeechRecognitionModule.getPermissionsAsync();
    if (current.granted) return true;
    const res = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    return res.granted;
  },

  start(lang, handlers) {
    const subs = [
      ExpoSpeechRecognitionModule.addListener('result', (e) => {
        const text = e.results[0]?.transcript ?? '';
        if (e.isFinal) handlers.onFinal(text);
        else handlers.onPartial?.(text);
      }),
      ExpoSpeechRecognitionModule.addListener('error', (e) => {
        const code = e.error === 'not-allowed' ? 'voice_permission' : 'voice_unavailable';
        handlers.onError(new AppError(code, ERROR_TEXT[e.error] ?? e.message ?? 'Error de reconocimiento de voz', e));
      }),
      ExpoSpeechRecognitionModule.addListener('volumechange', (e) => handlers.onVolume?.(e.value)),
      ExpoSpeechRecognitionModule.addListener('end', () => {
        subs.forEach((s) => s.remove());
        handlers.onEnd();
      }),
    ];
    ExpoSpeechRecognitionModule.start({
      lang,
      interimResults: true,
      continuous: false,
      addsPunctuation: true,
      volumeChangeEventOptions: { enabled: true, intervalMillis: 120 },
    });
  },

  stop() {
    ExpoSpeechRecognitionModule.stop();
  },

  abort() {
    ExpoSpeechRecognitionModule.abort();
  },
};

export interface SpeakOptions {
  language: string;
  rate: number;
  voice?: string | null;
  onDone?: () => void;
}

export const textToSpeech = {
  speak(text: string, opts: SpeakOptions) {
    Speech.stop();
    // Limpia símbolos que el TTS leería literalmente.
    const clean = text.replace(/[«»"]/g, '').replace(/\s+/g, ' ');
    Speech.speak(clean, {
      language: opts.language,
      rate: opts.rate,
      voice: opts.voice ?? undefined,
      onDone: opts.onDone,
      onStopped: opts.onDone,
      onError: () => opts.onDone?.(),
    });
  },
  stop() {
    return Speech.stop();
  },
  async listSpanishVoices() {
    const voices = await Speech.getAvailableVoicesAsync();
    return voices.filter((v) => v.language?.toLowerCase().startsWith('es'));
  },
};
