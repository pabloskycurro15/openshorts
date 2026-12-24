import { readStore, writeStore } from './storage';

export interface ClapSettings { enabled: boolean; /** 1 (muy fuerte) a 5 (muy suave). */ sensitivity: number; /** Palmadas seguidas que hacen falta. */ claps: 1 | 2 }
const KEY = 'jarvis.clap';
export const CLAP_DEFAULTS: ClapSettings = { enabled: false, sensitivity: 3, claps: 2 };
export const clapSettings = (): ClapSettings => ({ ...CLAP_DEFAULTS, ...readStore<Partial<ClapSettings>>(KEY, {}) });
export const saveClap = (s: ClapSettings) => writeStore(KEY, s);

const FRAME = 80; // 5 ms a 16 kHz
const MIN_PEAK = [0.5, 0.35, 0.2, 0.12, 0.07];
const JUMP = [14, 11, 8, 6, 5];

/**
 * Reconoce palmadas en el propio equipo. Trabaja con trozos de 100 ms que se analizan y se olvidan:
 * ni graba ni envía sonido. Una palmada es un golpe muy corto, agudo y que sobresale del ruido de fondo;
 * la voz, la música o un portazo duran más o suenan más graves y se descartan.
 */
export class ClapDetector {
  private floor = 0.004;
  private n = 0;
  private prev = [0, 0, 0];
  private hit: { at: number; max: number; bright: number; frames: number } | null = null;
  private blocked = false;
  private last = -Infinity;
  private quietUntil = 0;
  constructor(private s: Pick<ClapSettings, 'sensitivity' | 'claps'>, private onClap: () => void) {}

  push(chunk: Float32Array) {
    for (let o = 0; o + FRAME <= chunk.length; o += FRAME) this.frame(chunk, o);
  }

  private frame(c: Float32Array, o: number) {
    let e = 0; let d = 0; let peak = 0; let before = o ? c[o - 1]! : c[o]!;
    for (let i = o; i < o + FRAME; i++) { const x = c[i]!; e += x * x; d += (x - before) ** 2; before = x; peak = Math.max(peak, Math.abs(x)); }
    const rms = Math.sqrt(e / FRAME);
    const bright = e > 0 ? d / (4 * e) : 0;
    const t = this.n++ * 5;
    const level = Math.min(5, Math.max(1, Math.round(this.s.sensitivity))) - 1;

    if (this.hit) {
      const h = this.hit;
      h.frames++;
      if (rms > h.max) { h.max = rms; h.bright = Math.max(h.bright, bright); }
      if (rms < h.max * 0.25) {
        this.hit = null;
        if (h.bright > 0.06) this.clap(h.at);
      } else if (h.frames > 24) { this.hit = null; this.blocked = true; } // más de 120 ms: no es una palmada
    } else if (this.blocked) {
      if (rms < this.floor * 3 || rms < 0.01) this.blocked = false;
    } else if (peak > MIN_PEAK[level]! && rms > this.floor * JUMP[level]! && this.prev.every((p) => p < rms * 0.35)) {
      this.hit = { at: t, max: rms, bright, frames: 0 };
    }
    // El ruido de fondo sube despacio y baja deprisa.
    this.floor = Math.max(0.0015, this.floor + (rms - this.floor) * (rms > this.floor ? 0.004 : 0.05));
    this.prev = [this.prev[1]!, this.prev[2]!, rms];
  }

  private clap(at: number) {
    if (at < this.quietUntil) return;
    const gap = at - this.last;
    this.last = at;
    if (this.s.claps === 1 || (gap >= 150 && gap <= 800)) { this.last = -Infinity; this.quietUntil = at + 2500; this.onClap(); }
  }
}
