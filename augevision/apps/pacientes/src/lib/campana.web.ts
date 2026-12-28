// En la web no hay vibración en todos los móviles: el final suena con dos notas suaves.
let ctx: AudioContext | null = null;
/** El navegador solo deja sonar si el audio se abre al tocar la pantalla. */
export const preparar = () => { try { ctx ??= new AudioContext(); void ctx.resume(); } catch { ctx = null; } };
const nota = (hz: number, cuando: number, vol: number, dura: number) => {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + cuando;
  o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dura);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dura);
};
export const toque = () => nota(660, 0, 0.06, 0.18);
export const fin = () => { nota(523, 0, 0.16, 0.9); nota(659, 0.18, 0.16, 0.9); nota(784, 0.36, 0.16, 1.4); };
