import { describe, expect, it } from 'vitest';
import { agentIcon } from '../src/lib/agents';
import { ClapDetector } from '../src/lib/clap';

const SR = 16000;
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 1073741824 - 1; };
/** Pista de `sec` segundos con ruido de fondo suave. */
const track = (sec: number, noise = 0.003) => Float32Array.from({ length: SR * sec }, () => rnd() * noise);
const add = (t: Float32Array, at: number, sec: number, f: (s: number) => number) => { for (let i = 0; i < sec * SR; i++) { const k = Math.round(at * SR) + i; if (k < t.length) t[k] = Math.max(-1, Math.min(1, t[k]! + f(i / SR))); } };
const clap = (t: Float32Array, at: number, vol = 0.8) => add(t, at, 0.09, (s) => rnd() * vol * Math.exp(-s / 0.012));
const count = (t: Float32Array, claps: 1 | 2 = 2, sensitivity = 3) => { let n = 0; const d = new ClapDetector({ claps, sensitivity }, () => n++); for (let i = 0; i + 1600 <= t.length; i += 1600) d.push(t.slice(i, i + 1600)); return n; };

describe('palmada', () => {
  it('reconoce dos palmadas seguidas, una si así se pide, y no una suelta', () => {
    const two = track(3); clap(two, 1); clap(two, 1.4);
    expect(count(two)).toBe(1);
    const one = track(3); clap(one, 1.03);
    expect(count(one)).toBe(0);
    expect(count(one, 1)).toBe(1);
  });
  it('dos palmadas muy separadas no cuentan', () => { const t = track(4); clap(t, 1); clap(t, 2.5); expect(count(t)).toBe(0); });
  it('descarta voz, música, portazos y ruido constante', () => {
    const voice = track(4); for (let k = 0; k < 8; k++) add(voice, 0.4 + k * 0.4, 0.25, (s) => 0.5 * Math.sin(2 * Math.PI * 160 * s) * Math.sin((Math.PI * s) / 0.25));
    const music = track(4); add(music, 0.5, 3, (s) => 0.4 * Math.sin(2 * Math.PI * 440 * s) + 0.3 * Math.sin(2 * Math.PI * 2200 * s));
    const door = track(4); for (const at of [1, 1.4]) add(door, at, 0.3, (s) => 0.9 * Math.sin(2 * Math.PI * 70 * s) * Math.exp(-s / 0.05));
    const hiss = track(4, 0.4);
    for (const t of [voice, music, door, hiss]) { expect(count(t)).toBe(0); expect(count(t, 1)).toBe(0); }
  });
  it('la sensibilidad cambia lo flojo que puede sonar', () => {
    const t = track(3); clap(t, 1, 0.16); clap(t, 1.4, 0.16);
    expect(count(t, 2, 1)).toBe(0);
    expect(count(t, 2, 5)).toBe(1);
  });
});

it('el icono de un agente es siempre un icono, aunque su id sea una palabra de JavaScript', () => {
  for (const id of ['constructor', 'toString', '__proto__', 'desconocido']) expect(agentIcon(id)).toBe(agentIcon('otro'));
  expect(agentIcon('constructor_apps')).not.toBe(agentIcon('otro'));
});
