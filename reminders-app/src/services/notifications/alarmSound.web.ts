/**
 * Sonido de alarma en el navegador (generado, sin archivos): dos tonos que se
 * repiten y suben de volumen. Los navegadores solo dejan sonar a una web si el
 * usuario la ha tocado antes: `unlockAlarmSound` aprovecha el primer toque.
 */
type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

let ctx: AudioContext | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let master: GainNode | null = null;

function context(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = typeof window === 'undefined' ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!Ctor) return null;
  ctx = new Ctor();
  return ctx;
}

export function unlockAlarmSound(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const unlock = () => {
    context()
      ?.resume()
      .catch(() => undefined);
  };
  // Se mantiene: iOS vuelve a pausar el audio al pasar la app a segundo plano.
  window.addEventListener('pointerdown', unlock, { passive: true });
  return () => window.removeEventListener('pointerdown', unlock);
}

function beep(c: AudioContext, out: AudioNode, at: number, freq: number, length: number) {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = 'square';
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(0.5, at + 0.02);
  g.gain.setValueAtTime(0.5, at + length - 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(g).connect(out);
  osc.start(at);
  osc.stop(at + length);
}

/** Empieza a sonar en bucle. Devuelve false si el navegador exige un toque antes. */
export async function startAlarmSound(opts: { sound: boolean; vibration: boolean }): Promise<boolean> {
  stopAlarmSound();
  if (!opts.sound && !opts.vibration) return true;
  const c = opts.sound ? context() : null;
  if (c) {
    // En iPhone, "playback" suena también con el interruptor de silencio puesto.
    const session = (navigator as AudioSessionNavigator).audioSession;
    if (session) session.type = 'playback';
    await Promise.race([c.resume().catch(() => undefined), new Promise((r) => setTimeout(r, 400))]);
  }
  const audible = c?.state === 'running';
  if (c && audible) {
    master = c.createGain();
    master.gain.setValueAtTime(0.25, c.currentTime);
    master.gain.linearRampToValueAtTime(1, c.currentTime + 8);
    master.connect(c.destination);
  }
  const out = master;
  const round = () => {
    if (opts.vibration) navigator.vibrate?.([350, 120, 350, 120, 350]);
    if (!c || !out || !audible) return;
    for (let i = 0; i < 4; i++) beep(c, out, c.currentTime + 0.02 + i * 0.2, i % 2 ? 1175 : 880, 0.16);
  };
  round();
  timer = setInterval(round, 1400);
  return !opts.sound || audible;
}

export function stopAlarmSound(): void {
  if (timer) clearInterval(timer);
  timer = null;
  master?.disconnect();
  master = null;
  if (typeof navigator !== 'undefined') navigator.vibrate?.(0);
  const session = typeof navigator !== 'undefined' ? (navigator as AudioSessionNavigator).audioSession : undefined;
  if (session) session.type = 'auto';
}
