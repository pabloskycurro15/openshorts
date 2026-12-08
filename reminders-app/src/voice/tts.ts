/** Síntesis de voz en el móvil: `expo-speech` (TTS del sistema, sin red). */
import * as Speech from 'expo-speech';

import { cleanForSpeech, speechWatchdogMs, type SpeakOptions } from './ttsShared';

export { cleanForSpeech, speechWatchdogMs, type SpeakOptions } from './ttsShared';

let watchdog: ReturnType<typeof setTimeout> | null = null;

export const textToSpeech = {
  /** En el móvil no hace falta desbloquear el audio. */
  unlock() {},
  speak(text: string, opts: SpeakOptions) {
    Speech.stop();
    if (watchdog) clearTimeout(watchdog);
    const clean = cleanForSpeech(text);
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      if (watchdog) clearTimeout(watchdog);
      watchdog = null;
      opts.onDone?.();
    };
    if (!clean) return done();
    watchdog = setTimeout(done, speechWatchdogMs(clean, opts.rate));
    Speech.speak(clean, {
      language: opts.language,
      rate: opts.rate,
      voice: opts.voice ?? undefined,
      onDone: done,
      onStopped: done,
      onError: done,
    });
  },
  stop() {
    if (watchdog) clearTimeout(watchdog);
    watchdog = null;
    return Speech.stop();
  },
  async listSpanishVoices(): Promise<{ identifier: string; name: string; language: string }[]> {
    const voices = await Speech.getAvailableVoicesAsync();
    return voices.filter((v) => v.language?.toLowerCase().startsWith('es'));
  },
};
