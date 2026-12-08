/**
 * Síntesis de voz en el navegador (Web Speech API).
 *
 * Problemas reales que se resuelven aquí:
 *  - iPhone/Safari solo deja hablar a una web si el audio se "desbloqueó" con
 *    un toque del usuario: unlock() se llama al tocar el núcleo o enviar.
 *  - A veces el navegador nunca avisa de que terminó (onend): un temporizador
 *    de seguridad da la respuesta por acabada para que el asistente no se quede
 *    bloqueado en "Respondiendo".
 *  - Chrome/Safari cortan los textos largos: se lee por frases.
 */
import { cleanForSpeech, speechWatchdogMs, type SpeakOptions } from './ttsShared';

export { cleanForSpeech, speechWatchdogMs, type SpeakOptions } from './ttsShared';

const synth = (): SpeechSynthesis | null => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

let unlocked = false;
let watchdog: ReturnType<typeof setTimeout> | null = null;
let current = 0;

/** Voces de mejor calidad primero (las "naturales"/"enhanced" suenan mucho mejor). */
function pickVoice(lang: string, wanted?: string | null): SpeechSynthesisVoice | null {
  const all = synth()?.getVoices() ?? [];
  if (wanted) {
    const v = all.find((x) => x.voiceURI === wanted || x.name === wanted);
    if (v) return v;
  }
  const base = lang.slice(0, 2).toLowerCase();
  const es = all.filter((v) => v.lang?.toLowerCase().replace('_', '-').startsWith(base));
  const score = (v: SpeechSynthesisVoice) =>
    (v.lang.toLowerCase().replace('_', '-') === lang.toLowerCase() ? 4 : 0) +
    (/premium|enhanced|natural|neural|mejorad/i.test(v.name) ? 3 : 0) +
    (/google|mónica|monica|jorge|paulina|marisol/i.test(v.name) ? 2 : 0) +
    (v.localService ? 1 : 0);
  return es.sort((a, b) => score(b) - score(a))[0] ?? null;
}

function sentences(text: string): string[] {
  const parts = text.match(/[^.!?;:]+[.!?;:]*/g) ?? [text];
  const out: string[] = [];
  for (const p of parts) {
    const t = p.trim();
    if (!t) continue;
    if (out.length && (out[out.length - 1].length + t.length < 180)) out[out.length - 1] += ' ' + t;
    else out.push(t);
  }
  return out;
}

export const textToSpeech = {
  /** Llamar dentro de un toque del usuario: permite que luego hable (iPhone). */
  unlock() {
    const s = synth();
    if (!s || unlocked) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      s.speak(u);
      unlocked = true;
    } catch {
      /* sin voz en este navegador */
    }
  },
  speak(text: string, opts: SpeakOptions) {
    const s = synth();
    const id = ++current;
    if (watchdog) clearTimeout(watchdog);
    let finished = false;
    const done = () => {
      if (finished || id !== current) return;
      finished = true;
      if (watchdog) clearTimeout(watchdog);
      watchdog = null;
      opts.onDone?.();
    };
    const clean = cleanForSpeech(text);
    if (!s || !clean) return done();
    s.cancel();
    watchdog = setTimeout(() => {
      s.cancel();
      done();
    }, speechWatchdogMs(clean, opts.rate));
    const voice = pickVoice(opts.language, opts.voice);
    const chunks = sentences(clean);
    chunks.forEach((chunk, i) => {
      const u = new SpeechSynthesisUtterance(chunk);
      u.lang = voice?.lang ?? opts.language;
      if (voice) u.voice = voice;
      u.rate = Math.min(2, Math.max(0.5, opts.rate));
      u.pitch = 1;
      if (i === chunks.length - 1) u.onend = done;
      u.onerror = done;
      s.speak(u);
    });
    // Safari a veces se queda en pausa tras cancel(): lo reanudamos.
    if (s.paused) s.resume();
  },
  stop() {
    current++;
    if (watchdog) clearTimeout(watchdog);
    watchdog = null;
    synth()?.cancel();
  },
  async listSpanishVoices(): Promise<{ identifier: string; name: string; language: string }[]> {
    const s = synth();
    if (!s) return [];
    let voices = s.getVoices();
    if (!voices.length) {
      // Las voces se cargan en diferido en Chrome/Safari.
      voices = await new Promise<SpeechSynthesisVoice[]>((resolve) => {
        const t = setTimeout(() => resolve(s.getVoices()), 1500);
        s.addEventListener('voiceschanged', () => {
          clearTimeout(t);
          resolve(s.getVoices());
        }, { once: true });
      });
    }
    return voices.filter((v) => v.lang?.toLowerCase().startsWith('es')).map((v) => ({ identifier: v.voiceURI, name: v.name, language: v.lang }));
  },
};
