import * as THREE from 'three';
import type { Kit } from './kit';

/** Mueve la decoración. t: segundos trabajados; k: cuánto trabaja (0 a 1). Con k = 0 todo está quieto. */
export type Animate = (t: number, k: number) => void;
type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;
export interface Theme { color: string; build: (kit: Kit, room: THREE.Group) => Animate }

const BACK = -2.42;
const TAU = Math.PI * 2;
const board = (bg: string, draw: Draw): Draw => (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); draw(c, w, h); };
const envelope = (kit: Kit, parent: THREE.Object3D, at: [number, number, number], color = '#fff4e4') => {
  const g = kit.group(parent, at);
  kit.box(g, [0.5, 0.04, 0.34], [0, 0, 0], color);
  kit.box(g, [0.1, 0.05, 0.1], [0, 0.012, 0], '#ff7a1a', { glow: 0.4 });
  return g;
};

/** Cada sala, decorada según el oficio de su agente. Los dibujos de las paredes son adorno: no llevan cifras. */
export const THEMES: Record<string, Theme> = {
  research: { color: '#5aa9ff', build(kit, room) {
    const tones = ['#d9603b', '#3d7fd1', '#e0a92e', '#3f9d6b', '#8a63c9', '#d8dfec'];
    for (const x of [-1.95, 0, 1.95]) {
      const s = kit.group(room, [x, 0, BACK + 0.25]);
      kit.box(s, [1.85, 2.5, 0.12], [0, 1.25, -0.16], '#7a4b28');
      for (let y = 0; y < 4; y++) {
        kit.box(s, [1.85, 0.08, 0.44], [0, 0.12 + y * 0.6, 0], '#8f5a31');
        for (let b = 0; b < 8; b++) if ((b * 7 + y * 3 + x * 5) % 6 >= 1) kit.box(s, [0.16, 0.38 + ((b + y) % 3) * 0.05, 0.3], [-0.76 + b * 0.215, 0.38 + y * 0.6, 0], tones[(b + y * 2) % tones.length]!);
      }
    }
    const globe = kit.group(room, [2.3, 0, 0.9]);
    kit.cyl(globe, 0.08, 0.3, 0.9, [0, 0.45, 0], kit.p.wood);
    const ball = kit.ball(globe, 0.45, [0, 1.32, 0], '#2f7fd0', { rough: 0.4 });
    for (const [x, y, z] of [[0.2, 0.15, 0.32], [-0.3, -0.05, 0.26], [0.05, -0.2, -0.38], [-0.1, 0.3, -0.26]] as const) kit.ball(ball, 0.15, [x, y, z], '#53b06f');
    kit.ring(globe, 0.53, 0.025, [0, 1.32, 0], kit.p.metal).rotation.y = Math.PI / 2;
    return (t) => { ball.rotation.y = t * 1.3; };
  } },

  'contact-researcher': { color: '#35c9b8', build(kit, room) {
    kit.picture(room, [4.6, 1.75], [0, 1.6, BACK + 0.03], board('#12324a', (c, w, h) => {
      c.strokeStyle = '#2f6f86'; c.lineWidth = 3;
      for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo((i * w) / 8, 0); c.lineTo((i * w) / 8 + 40 * Math.sin(i), h); c.stroke(); c.beginPath(); c.moveTo(0, (i * h) / 6); c.lineTo(w, (i * h) / 6 + 18 * Math.cos(i)); c.stroke(); }
      c.fillStyle = '#1f6d5c'; c.beginPath(); c.ellipse(w * 0.3, h * 0.6, 70, 42, 0.4, 0, TAU); c.fill(); c.beginPath(); c.ellipse(w * 0.72, h * 0.35, 80, 36, -0.3, 0, TAU); c.fill();
    }));
    const pins = [[-1.5, 1.4], [-0.5, 2.05], [0.4, 1.25], [1.2, 1.95], [1.9, 1.35]].map(([x, y], i) => kit.ball(room, 0.1, [x!, y!, BACK + 0.14], i % 2 ? '#ff7a1a' : '#ff5c5c', { glow: 0.7 }));
    const phone = kit.group(room, [2.25, 0, 0.7], -0.4);
    kit.box(phone, [0.95, 0.9, 0.8], [0, 0.45, 0], kit.p.wood);
    kit.box(phone, [0.72, 0.22, 0.56], [0, 1.0, 0], '#e2503c');
    const handset = kit.group(phone, [0, 1.25, 0]);
    kit.box(handset, [0.86, 0.12, 0.18], [0, 0, 0], '#e2503c');
    for (const x of [-0.36, 0.36]) kit.box(handset, [0.18, 0.2, 0.24], [x, -0.07, 0], '#c23c2a');
    const dish = kit.group(room, [-2.35, 0, -1.2]);
    kit.cyl(dish, 0.06, 0.25, 1.3, [0, 0.65, 0], kit.p.metal);
    const plate = kit.group(dish, [0, 1.45, 0]);
    kit.cyl(plate, 0.5, 0.1, 0.24, [0, 0, 0.1], kit.p.soft).rotation.x = Math.PI / 2;
    kit.ball(plate, 0.08, [0, 0, 0.42], '#35c9b8', { glow: 1 });
    return (t, k) => {
      plate.rotation.y = Math.sin(t * 1.5) * 1.1;
      handset.rotation.z = k * Math.sin(t * 34) * 0.05 * (Math.sin(t * 3) > 0 ? 1 : 0);
      pins.forEach((p, i) => p.scale.setScalar(1 + k * Math.max(0, Math.sin(t * 4 - i)) * 0.8));
    };
  } },

  commerce: { color: '#ffb020', build(kit, room) {
    kit.picture(room, [4.6, 1.75], [0, 1.6, BACK + 0.03], board(kit.p.light ? '#fff6e6' : '#2c2413', (c, w, h) => {
      for (const [i, t] of ['CONTACTO', 'PROPUESTA', 'ACUERDO'].entries()) {
        c.fillStyle = ['#7a5a1f', '#a8741c', '#ffb020'][i]!; c.beginPath(); const x = 14 + i * (w / 3); const e = w / 3 - 8;
        c.moveTo(x, 20); c.lineTo(x + e - 26, 20); c.lineTo(x + e, h / 2); c.lineTo(x + e - 26, h - 20); c.lineTo(x, h - 20); c.lineTo(x + 22, h / 2); c.fill();
        c.fillStyle = i === 2 ? '#221803' : '#fff'; c.font = '700 21px Inter Variable, sans-serif'; c.textAlign = 'center'; c.fillText(t, x + e / 2 + 4, h / 2 + 8);
      }
    }));
    const table = kit.group(room, [2.05, 0, 0.5]);
    kit.cyl(table, 0.72, 0.72, 0.09, [0, 0.85, 0], kit.p.wood);
    kit.cyl(table, 0.09, 0.3, 0.82, [0, 0.41, 0], kit.p.metal);
    for (const s of [-1, 1]) { kit.box(table, [0.5, 0.12, 0.5], [0, 0.5, s * 1.05], '#ffb020'); kit.box(table, [0.5, 0.55, 0.1], [0, 0.8, s * 1.27], '#ffb020'); kit.cyl(table, 0.05, 0.05, 0.45, [0, 0.23, s * 1.05], kit.p.metal); }
    const paper = kit.box(table, [0.42, 0.03, 0.56], [0, 0.92, 0], '#ffffff');
    const target = kit.group(room, [-2.4, 0, -1.3], 0.5);
    kit.cyl(target, 0.05, 0.25, 0.95, [0, 0.47, 0], kit.p.metal);
    const face = kit.group(target, [0, 1.45, 0]);
    ['#e2503c', '#ffffff', '#e2503c', '#ffffff', '#e2503c'].forEach((x, i) => { kit.cyl(face, 0.56 - i * 0.11, 0.56 - i * 0.11, 0.06, [0, 0, i * 0.02], x, undefined, 32).rotation.x = Math.PI / 2; });
    const dart = kit.group(face, [0, 0, 0.1]);
    kit.cyl(dart, 0.03, 0.01, 0.5, [0, 0, 0.28], '#ffb020', { glow: 0.4 }).rotation.x = Math.PI / 2;
    return (t, k) => { const f = (t * 0.8) % 1; dart.position.z = 0.1 + k * Math.max(0, 1.5 - f * 5); paper.rotation.y = k * Math.sin(t * 2) * 0.5; };
  } },

  analysis: { color: '#9b7bff', build(kit, room) {
    kit.picture(room, [4.6, 1.75], [0, 1.6, BACK + 0.03], board('#171336', (c, w, h) => {
      c.strokeStyle = '#3b3270'; c.lineWidth = 2;
      for (let i = 1; i < 6; i++) { c.beginPath(); c.moveTo(0, (i * h) / 6); c.lineTo(w, (i * h) / 6); c.stroke(); }
      c.strokeStyle = '#b8a3ff'; c.lineWidth = 7; c.lineJoin = 'round'; c.beginPath();
      [0.75, 0.6, 0.66, 0.42, 0.5, 0.3, 0.36, 0.2].forEach((y, i) => c.lineTo(24 + (i * (w - 48)) / 7, y * h)); c.stroke();
    }), { glow: 0.6 });
    const holo = kit.group(room, [2.05, 0, 0.5]);
    kit.cyl(holo, 0.85, 0.95, 0.75, [0, 0.38, 0], kit.p.dark);
    kit.ring(holo, 0.82, 0.035, [0, 0.77, 0], '#9b7bff', { glow: 1.3 }).rotation.x = Math.PI / 2;
    const bars = [-0.5, -0.25, 0, 0.25, 0.5].map((x) => { const g = kit.group(holo, [x, 0.8, 0]); kit.box(g, [0.18, 1, 0.18], [0, 0.5, 0], '#9b7bff', { glow: 0.9 }); g.scale.y = 0.35; return g; });
    for (const y of [0.3, 0.8, 1.3]) kit.box(room, [0.9, 0.42, 0.55], [-2.4, y, -1.5], kit.p.dark);
    for (const y of [0.3, 0.8, 1.3]) kit.box(room, [0.6, 0.06, 0.04], [-2.4, y, -1.21], '#9b7bff', { glow: 1 });
    return (t, k) => { bars.forEach((b, i) => { b.scale.y = 0.35 + k * (0.45 + 0.45 * Math.sin(t * 3 + i * 1.3)); }); };
  } },

  finance: { color: '#3ddc97', build(kit, room) {
    const safe = kit.group(room, [-1.7, 0, BACK + 0.75]);
    kit.box(safe, [1.7, 1.9, 1.1], [0, 0.98, 0], '#5b6c88', { metal: 0.5, rough: 0.4 });
    kit.box(safe, [1.4, 1.6, 0.1], [0, 0.98, 0.56], '#7385a4', { metal: 0.5, rough: 0.35 });
    const dial = kit.group(safe, [0.1, 1.05, 0.68]);
    kit.ring(dial, 0.3, 0.05, [0, 0, 0], '#ffcf5a', { metal: 0.6, rough: 0.3 });
    for (let i = 0; i < 3; i++) kit.box(dial, [0.62, 0.06, 0.06], [0, 0, 0], '#ffcf5a').rotation.z = (i * Math.PI) / 3;
    const coins = kit.group(room, [2.2, 0, 0.7]);
    kit.box(coins, [1.2, 0.8, 0.9], [0, 0.4, 0], kit.p.wood);
    const stacks = [[-0.35, 5], [0.02, 8], [0.38, 3]].map(([x, n]) => { const g = kit.group(coins, [x!, 0.82, 0]); for (let i = 0; i < n!; i++) kit.cyl(g, 0.15, 0.15, 0.055, [0, i * 0.065 + 0.03, 0], '#ffcf5a', { metal: 0.55, rough: 0.35 }); return g; });
    const calc = kit.group(room, [1.5, 1.6, BACK + 0.12]);
    kit.box(calc, [1.5, 1.8, 0.14], [0, 0, 0], kit.p.dark);
    kit.box(calc, [1.25, 0.42, 0.06], [0, 0.58, 0.08], '#a9f0cf', { glow: 0.5 });
    const keys: THREE.Mesh[] = [];
    for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) keys.push(kit.box(calc, [0.24, 0.24, 0.08], [-0.46 + x * 0.31, 0.12 - y * 0.34, 0.1], x === 3 ? '#ff7a1a' : '#dfe8f7'));
    return (t, k) => {
      dial.rotation.z = t * 1.8;
      stacks.forEach((s, i) => { s.position.y = 0.82 + k * Math.max(0, Math.sin(t * 5 - i * 1.2)) * 0.12; });
      keys.forEach((b, i) => { b.position.z = 0.1 - k * (Math.floor(t * 7) * 5 % 12 === i ? 0.05 : 0); });
    };
  } },

  dev: { color: '#38bdf8', build(kit, room) {
    const leds: THREE.MeshStandardMaterial[] = [];
    for (const x of [-2.35, -1.35]) {
      const r = kit.group(room, [x, 0, BACK + 0.5]);
      kit.box(r, [0.9, 2.3, 0.8], [0, 1.15, 0], '#121d33', { metal: 0.4, rough: 0.4 });
      for (let y = 0; y < 6; y++) { kit.box(r, [0.76, 0.24, 0.05], [0, 0.35 + y * 0.33, 0.41], '#26375a'); const m = kit.own(y % 3 ? '#3ddc97' : '#38bdf8', { glow: 0.5 }); leds.push(m); kit.box(r, [0.3, 0.05, 0.03], [-0.14, 0.35 + y * 0.33, 0.45], m); }
    }
    const code: Draw = board('#081426', (c, w, h) => { let y = 24; for (let i = 0; y < h - 12; i++, y += 22) { let x = 18 + (i % 4) * 26; for (let j = 0; j < 3 + (i % 3); j++) { const l = 28 + ((i * 37 + j * 53) % 90); c.fillStyle = ['#38bdf8', '#ffa552', '#3ddc97', '#8a9bb8'][(i + j) % 4]!; c.fillRect(x, y, l, 9); x += l + 14; if (x > w - 60) break; } } });
    const screens = [0.55, 2.05].map((x) => { kit.box(room, [1.42, 1.05, 0.08], [x, 1.75, BACK + 0.1], '#0b1426'); return kit.picture(room, [1.3, 0.93], [x, 1.75, BACK + 0.16], code, { glow: 0.75 }); });
    screens.forEach((s) => { const m = s.material.map!; m.wrapT = THREE.RepeatWrapping; });
    const crate = kit.group(room, [2.35, 0, 0.8], 0.3);
    kit.box(crate, [1, 0.72, 0.8], [0, 0.36, 0], kit.p.dark);
    kit.picture(crate, [0.8, 0.5], [0, 0.4, 0.41], board('#0b1a30', (c, w, h) => { c.fillStyle = '#38bdf8'; c.font = `700 ${h * 0.55}px JetBrains Mono, monospace`; c.textAlign = 'center'; c.fillText('</>', w / 2, h * 0.7); }), { glow: 0.8 });
    return (t, k) => {
      leds.forEach((m, i) => { m.emissiveIntensity = 0.5 + k * (Math.sin(t * 13 + i * 2.4) > 0.1 ? 1.3 : -0.3); });
      screens.forEach((s, i) => { s.material.map!.offset.y = -((t * (0.12 + i * 0.05)) % 1); });
    };
  } },

  design: { color: '#ff6fae', build(kit, room) {
    const swatch = ['#ff7a1a', '#ff6fae', '#9b7bff', '#38bdf8', '#3ddc97', '#ffcf5a'];
    swatch.forEach((c, i) => { kit.box(room, [0.66, 0.66, 0.08], [-2.3 + (i % 3) * 0.78, 2.0 - Math.floor(i / 3) * 0.78, BACK + 0.08], c); });
    kit.picture(room, [2, 1.6], [1.5, 1.6, BACK + 0.04], board('#fffaf3', (c, w, h) => {
      c.fillStyle = '#0a1628'; c.fillRect(0, 0, w, h * 0.16); c.fillStyle = '#ff7a1a'; c.fillRect(w * 0.06, h * 0.25, w * 0.5, h * 0.09); c.fillStyle = '#c9d3e4';
      for (const y of [0.4, 0.47]) c.fillRect(w * 0.06, h * y, w * 0.42, h * 0.035); c.fillStyle = '#ff6fae'; c.beginPath(); c.arc(w * 0.77, h * 0.4, h * 0.16, 0, TAU); c.fill();
      for (const x of [0.06, 0.37, 0.68]) { c.fillStyle = '#e4ebf6'; c.fillRect(w * x, h * 0.66, w * 0.26, h * 0.24); }
    }));
    const easel = kit.group(room, [2.15, 0, 0.55], -0.5);
    for (const x of [-0.42, 0.42]) kit.cyl(easel, 0.04, 0.04, 1.9, [x, 0.92, -0.06], kit.p.wood).rotation.z = x > 0 ? 0.12 : -0.12;
    kit.box(easel, [1.15, 0.06, 0.2], [0, 0.72, 0.05], kit.p.wood);
    kit.box(easel, [1.1, 1.1, 0.06], [0, 1.3, 0.03], '#ffffff');
    const strokes = [['#ff7a1a', 1.55, 0.8], ['#ff6fae', 1.32, 0.6], ['#38bdf8', 1.09, 0.72]].map(([c, y, w]) => { const g = kit.group(easel, [-0.42, y as number, 0.08]); kit.box(g, [w as number, 0.12, 0.03], [(w as number) / 2, 0, 0], c as string); return g; });
    const brush = kit.group(easel, [0.3, 1.4, 0.2]);
    kit.cyl(brush, 0.03, 0.03, 0.55, [0.15, 0.22, 0.05], kit.p.wood).rotation.z = -0.6;
    kit.ball(brush, 0.06, [0, 0, 0.02], '#ff7a1a');
    return (t, k) => {
      const f = (t * 0.45) % 1;
      strokes.forEach((s, i) => { s.scale.x = 1 - k + k * Math.min(1, Math.max(0.02, f * 3 - i)); });
      const row = Math.min(2, Math.floor(f * 3));
      brush.position.set(0.3 - k * (0.72 - ((f * 3) % 1) * 0.7), 1.4 + k * (0.15 - row * 0.23), 0.2);
    };
  } },

  'project-manager': { color: '#ff7a1a', build(kit, room) {
    kit.box(room, [4.9, 1.95, 0.08], [0, 1.6, BACK + 0.06], kit.p.soft);
    for (const x of [-1.62, 0, 1.62]) { kit.box(room, [1.5, 0.16, 0.04], [x, 2.38, BACK + 0.13], '#0f2040'); if (x) kit.box(room, [0.03, 1.75, 0.04], [x / 2, 1.55, BACK + 0.12], '#b4c6e4'); }
    const tones = ['#ffcf5a', '#ff9d5c', '#7cc4ff', '#8fe3b8'];
    const card = (x: number, y: number, i: number) => kit.box(room, [0.62, 0.42, 0.05], [x, y, BACK + 0.15], tones[i % 4]!);
    [[-1.98, 1.95], [-1.27, 1.95], [-1.98, 1.42], [-1.27, 1.42], [-0.36, 1.95], [0.36, 1.42], [1.27, 1.95], [1.98, 1.95], [1.27, 1.42]].forEach(([x, y], i) => card(x!, y!, i));
    const mover = card(-1.98, 0.92, 1);
    const table = kit.group(room, [2.1, 0, 0.6]);
    kit.box(table, [1.3, 0.1, 1.2], [0, 0.8, 0], kit.p.wood);
    for (const [x, z] of [[-0.55, -0.5], [0.55, -0.5], [-0.55, 0.5], [0.55, 0.5]] as const) kit.cyl(table, 0.04, 0.04, 0.76, [x, 0.38, z], kit.p.metal);
    ['#ff7a1a', '#38bdf8', '#3ddc97'].forEach((c, i) => kit.box(table, [0.5 + i * 0.14, 0.05, 0.16], [-0.25 + i * 0.16, 0.88, -0.3 + i * 0.3], c));
    const clock = kit.group(room, [-2.75, 1.9, -0.6], Math.PI / 2);
    kit.cyl(clock, 0.42, 0.42, 0.08, [0, 0, 0], '#ffffff', undefined, 32).rotation.x = Math.PI / 2;
    const hand = kit.group(clock, [0, 0, 0.06]);
    kit.box(hand, [0.05, 0.32, 0.03], [0, 0.14, 0], '#ff7a1a');
    return (t, k) => { const f = (t * 0.35) % 1; mover.position.x = -1.98 + k * Math.min(1, f * 1.4) * 3.9; mover.position.y = 0.92 + k * Math.sin(Math.min(1, f * 1.4) * Math.PI) * 0.2; hand.rotation.z = -t * 1.5; };
  } },

  quality: { color: '#4ade80', build(kit, room) {
    kit.picture(room, [2.2, 1.75], [-1.3, 1.6, BACK + 0.03], board('#f7fbff', (c, w, h) => { for (let i = 0; i < 5; i++) { const y = 40 + i * ((h - 60) / 5); c.fillStyle = '#26b36b'; c.fillRect(34, y, 34, 34); c.strokeStyle = '#fff'; c.lineWidth = 6; c.beginPath(); c.moveTo(41, y + 18); c.lineTo(49, y + 26); c.lineTo(62, y + 9); c.stroke(); c.fillStyle = '#c4d0e3'; c.fillRect(92, y + 9, w * 0.5 + ((i * 61) % 100), 15); } }));
    const seal = kit.group(room, [1.5, 1.65, BACK + 0.1]);
    kit.cyl(seal, 0.72, 0.72, 0.1, [0, 0, 0], '#26b36b', undefined, 14).rotation.x = Math.PI / 2;
    kit.cyl(seal, 0.55, 0.55, 0.12, [0, 0, 0.02], '#ffffff', undefined, 32).rotation.x = Math.PI / 2;
    kit.box(seal, [0.2, 0.1, 0.06], [-0.16, -0.08, 0.11], '#26b36b').rotation.z = -0.8;
    kit.box(seal, [0.52, 0.1, 0.06], [0.1, 0.05, 0.11], '#26b36b').rotation.z = 0.85;
    const line = kit.group(room, [2.05, 0, 0.55]);
    kit.box(line, [1.2, 0.7, 1.9], [0, 0.35, 0], kit.p.dark);
    kit.box(line, [1.0, 0.06, 1.9], [0, 0.73, 0], '#33466b');
    for (const x of [-0.6, 0.6]) kit.box(line, [0.12, 1.25, 0.16], [x, 1.2, 0], kit.p.metal);
    kit.box(line, [1.34, 0.16, 0.22], [0, 1.86, 0], '#26b36b');
    const beam = kit.own('#4ade80', { glow: 1, opacity: 0.12 });
    kit.box(line, [1.06, 1.0, 0.03], [0, 1.26, 0], beam);
    const piece = kit.box(line, [0.5, 0.3, 0.4], [0, 0.92, 0.62], '#ffb020');
    return (t, k) => { piece.position.z = 0.62 - k * ((t * 0.55) % 1) * 1.35; beam.opacity = 0.12 + k * (0.3 + 0.2 * Math.sin(t * 12)); };
  } },

  marketing: { color: '#ff5c5c', build(kit, room) {
    kit.box(room, [3.5, 1.75, 0.16], [0.9, 1.65, BACK + 0.12], '#101b30');
    kit.picture(room, [3.3, 1.55], [0.9, 1.65, BACK + 0.22], board('#ff5c5c', (c, w, h) => {
      const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#ff8a3c'); g.addColorStop(1, '#e83a6b'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '800 66px Inter Variable, sans-serif'; c.fillText('¡TU MARCA', w / 2, h * 0.45); c.fillText('AQUÍ!', w / 2, h * 0.76);
    }), { glow: 0.55 });
    for (const x of [-0.4, 0.9, 2.2]) kit.cyl(room, 0.05, 0.12, 0.16, [x, 2.66, BACK + 0.4], '#ffe2b8', { glow: 1 });
    const horn = kit.group(room, [2.15, 0, 0.6], -0.7);
    kit.cyl(horn, 0.06, 0.3, 0.95, [0, 0.47, 0], kit.p.metal);
    const cone = kit.group(horn, [0, 1.25, 0]);
    kit.cyl(cone, 0.55, 0.14, 0.95, [0, 0, 0.3], '#ff5c5c').rotation.x = Math.PI / 2;
    kit.cyl(cone, 0.16, 0.16, 0.3, [0, 0, -0.3], '#ffffff').rotation.x = Math.PI / 2;
    const waves = [0, 1, 2].map(() => { const m = kit.own('#ffb020', { glow: 1, opacity: 0 }); return { m, r: kit.ring(cone, 0.5, 0.035, [0, 0, 0.8], m) }; });
    kit.picture(room, [1.35, 1.5], [-2.2, 1.65, BACK + 0.04], board('#ffffff', (c, w, h) => { c.fillStyle = '#ff5c5c'; c.fillRect(0, 0, w, h * 0.18); for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) { c.fillStyle = (x * 3 + y * 2) % 7 === 0 ? '#ffb020' : '#e4ebf6'; c.fillRect(24 + x * ((w - 40) / 5), h * 0.24 + y * h * 0.185, (w - 40) / 5 - 14, h * 0.145); } }));
    return (t, k) => { cone.rotation.x = k * Math.sin(t * 8) * 0.05; waves.forEach(({ m, r }, i) => { const f = (t * 0.9 + i / 3) % 1; r.position.z = 0.8 + f * 1.5; r.scale.setScalar(1 + f * 0.9); m.opacity = k * (1 - f) * 0.85; }); };
  } },

  'email-writer': { color: '#ffa552', build(kit, room) {
    kit.picture(room, [2.3, 1.7], [-1.3, 1.6, BACK + 0.04], board('#fffaf0', (c, w, h) => { c.fillStyle = '#ff7a1a'; c.fillRect(38, 34, w * 0.42, 20); c.fillStyle = '#b9c4d8'; for (let y = 82; y < h - 40; y += 30) c.fillRect(38, y, w * (0.62 + ((y * 7) % 24) / 100), 12); }));
    kit.box(room, [2.2, 1.7, 0.08], [1.5, 1.6, BACK + 0.06], '#b98350');
    [[0.85, 2.05, '#ffcf5a'], [1.55, 1.95, '#ffffff'], [2.2, 2.05, '#7cc4ff'], [0.95, 1.3, '#ffffff'], [1.75, 1.25, '#ff9d5c']].forEach(([x, y, c], i) => { kit.box(room, [0.52, 0.5, 0.04], [x as number, y as number, BACK + 0.13], c as string).rotation.z = (i % 2 ? 1 : -1) * 0.07; });
    const tw = kit.group(room, [2.15, 0, 0.6], -0.35);
    kit.box(tw, [1.3, 0.8, 1], [0, 0.4, 0], kit.p.wood);
    kit.box(tw, [0.95, 0.24, 0.66], [0, 0.94, 0], '#2e6f73');
    kit.cyl(tw, 0.1, 0.1, 1.05, [0, 1.14, -0.18], '#17383a').rotation.z = Math.PI / 2;
    const sheet = kit.box(tw, [0.6, 0.72, 0.02], [0, 1.4, -0.2], '#ffffff');
    const keys = Array.from({ length: 8 }, (_, i) => kit.cyl(tw, 0.045, 0.045, 0.05, [-0.32 + (i % 4) * 0.21, 1.08, 0.08 + Math.floor(i / 4) * 0.15], '#ffd9a8'));
    for (let i = 0; i < 3; i++) envelope(kit, tw, [-0.05 + i * 0.02, 0.05 + i * 0.05, 0.85]);
    return (t, k) => { sheet.position.y = 1.4 - k * 0.3 + k * ((t * 0.35) % 1) * 0.55; sheet.position.x = k * Math.sin(t * 2.4) * 0.12; keys.forEach((b, i) => { b.position.y = 1.08 - k * (Math.floor(t * 11) * 3 % 8 === i ? 0.05 : 0); }); };
  } },

  'email-sender': { color: '#f97316', build(kit, room) {
    for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) { kit.box(room, [0.72, 0.5, 0.4], [-2.2 + x * 0.8, 0.95 + y * 0.6, BACK + 0.22], '#9a6236'); kit.box(room, [0.6, 0.38, 0.05], [-2.2 + x * 0.8, 0.95 + y * 0.6, BACK + 0.42], '#4a2c14'); if ((x + y * 3) % 4 === 0) kit.box(room, [0.4, 0.05, 0.3], [-2.2 + x * 0.8, 0.8 + y * 0.6, BACK + 0.45], '#fff4e4'); }
    // Dos cerraduras: las dos aprobaciones sin las que no sale ningún correo.
    for (const x of [1.45, 2.3]) { const l = kit.group(room, [x, 1.65, BACK + 0.14]); kit.box(l, [0.56, 0.5, 0.18], [0, -0.15, 0], '#ffcf5a', { metal: 0.4, rough: 0.35 }); kit.ring(l, 0.18, 0.05, [0, 0.12, 0], kit.p.metal, { metal: 0.6 }, Math.PI); kit.ball(l, 0.06, [0, -0.13, 0.1], '#3a2500'); }
    const belt = kit.group(room, [2.05, 0, 0.5]);
    kit.box(belt, [0.95, 0.6, 2.2], [0, 0.32, 0], kit.p.dark);
    kit.box(belt, [0.78, 0.06, 2.2], [0, 0.65, 0], '#33466b');
    const mail = [0, 1, 2].map((i) => envelope(kit, belt, [0, 0.71, -0.75 + i * 0.7]));
    const box = kit.group(room, [-2.45, 0, 0.9], 0.4);
    kit.cyl(box, 0.36, 0.36, 1.15, [0, 0.62, 0], '#f0b429');
    kit.ball(box, 0.36, [0, 1.19, 0], '#f0b429');
    kit.box(box, [0.42, 0.07, 0.05], [0, 1.05, 0.35], '#3a2500');
    return (t) => { mail.forEach((m, i) => { m.position.z = -0.75 + ((i * 0.7 + t * 0.9) % 2.1); }); };
  } },

  'client-support': { color: '#60a5fa', build(kit, room) {
    kit.picture(room, [4.6, 1.75], [0, 1.6, BACK + 0.03], board(kit.p.light ? '#e8f1ff' : '#12264a', (c, w, h) => {
      const bubble = (x: number, y: number, ww: number, hh: number, col: string) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, ww, hh, 18); c.fill(); };
      bubble(30, 26, w * 0.42, 52, '#ffffff'); bubble(w * 0.5, 74, w * 0.44, 52, '#60a5fa'); bubble(30, 122, w * 0.34, 48, '#ffffff');
      c.fillStyle = '#b9c8e2'; c.fillRect(50, 44, w * 0.32, 12); c.fillRect(50, 140, w * 0.24, 12); c.fillStyle = '#dbeafe'; c.fillRect(w * 0.54, 94, w * 0.34, 12); void h;
    }), { glow: 0.4 });
    const sofa = kit.group(room, [2.2, 0, 0.55], -Math.PI / 2);
    kit.box(sofa, [1.9, 0.42, 0.85], [0, 0.3, 0], '#3f7fd6'); kit.box(sofa, [1.9, 0.7, 0.26], [0, 0.72, -0.38], '#3f7fd6');
    for (const x of [-0.98, 0.98]) kit.box(sofa, [0.24, 0.62, 0.85], [x, 0.42, 0], '#336bb8');
    const stand = kit.group(room, [-2.4, 0, -1.1]);
    kit.cyl(stand, 0.05, 0.28, 1.25, [0, 0.62, 0], kit.p.metal);
    kit.ring(stand, 0.36, 0.05, [0, 1.55, 0], '#60a5fa', { glow: 0.3 }, Math.PI);
    for (const x of [-0.36, 0.36]) kit.box(stand, [0.16, 0.3, 0.24], [x, 1.48, 0], '#101b30');
    const bubbles = [0, 1].map((i) => { const g = kit.group(room, [1.5 + i * 0.75, 2.1 - i * 0.4, 0.3]); kit.box(g, [0.66, 0.42, 0.08], [0, 0, 0], i ? '#ffffff' : '#60a5fa', { glow: 0.3 }); kit.box(g, [0.14, 0.14, 0.07], [-0.2, -0.22, 0], i ? '#ffffff' : '#60a5fa', { glow: 0.3 }).rotation.z = 0.8; for (const x of [-0.16, 0, 0.16]) kit.ball(g, 0.045, [x, 0, 0.05], '#0f2040'); g.scale.setScalar(0.001); return g; });
    return (t, k) => { bubbles.forEach((b, i) => { b.scale.setScalar(Math.max(0.001, k * Math.min(1, Math.max(0, Math.sin(t * 1.9 + i * 2) * 2 + 1.1)))); }); };
  } },

  reports: { color: '#c4b5fd', build(kit, room) {
    const tones = ['#ff7a1a', '#38bdf8', '#3ddc97', '#ffcf5a', '#9b7bff'];
    const shelf = kit.group(room, [-1.2, 0, BACK + 0.3]);
    kit.box(shelf, [2.7, 2.3, 0.1], [0, 1.2, -0.18], '#7a4b28');
    for (let y = 0; y < 3; y++) { kit.box(shelf, [2.7, 0.08, 0.5], [0, 0.35 + y * 0.72, 0.03], '#8f5a31'); for (let i = 0; i < 9; i++) { kit.box(shelf, [0.24, 0.55, 0.38], [-1.16 + i * 0.29, 0.67 + y * 0.72, 0.03], tones[(i + y) % 5]!); kit.box(shelf, [0.13, 0.16, 0.02], [-1.16 + i * 0.29, 0.72 + y * 0.72, 0.23], '#ffffff'); } }
    kit.picture(room, [1.7, 1.7], [1.65, 1.6, BACK + 0.04], board('#ffffff', (c, w, h) => { c.fillStyle = '#ff7a1a'; c.beginPath(); c.moveTo(w / 2, h * 0.4); c.arc(w / 2, h * 0.4, h * 0.26, -1.5, 2.4); c.fill(); c.fillStyle = '#9b7bff'; c.beginPath(); c.moveTo(w / 2, h * 0.4); c.arc(w / 2, h * 0.4, h * 0.26, 2.4, 4.78); c.fill(); c.fillStyle = '#c4d0e3'; for (const y of [0.76, 0.84]) c.fillRect(w * 0.18, h * y, w * 0.64, h * 0.035); }));
    const printer = kit.group(room, [2.1, 0, 0.55], -0.3);
    kit.box(printer, [1.35, 0.95, 1], [0, 0.5, 0], kit.p.soft);
    kit.box(printer, [1.2, 0.3, 0.85], [0, 1.12, -0.02], '#26375a');
    kit.box(printer, [0.9, 0.06, 0.05], [0, 0.72, 0.5], '#101b30');
    const led = kit.own('#3ddc97', { glow: 0.8 });
    kit.ball(printer, 0.06, [0.48, 1.3, 0.3], led);
    const sheet = kit.box(printer, [0.72, 0.02, 0.6], [0, 0.71, 0.25], '#ffffff');
    kit.box(printer, [0.9, 0.05, 0.6], [0, 0.42, 0.78], '#33466b');
    for (let i = 0; i < 4; i++) kit.box(printer, [0.72, 0.02, 0.5], [0, 0.46 + i * 0.025, 0.78], '#ffffff');
    return (t, k) => { const f = (t * 1.1) % 1; sheet.position.z = 0.25 + k * f * 0.55; sheet.position.y = 0.71 - k * Math.max(0, f - 0.7) * 0.5; led.emissiveIntensity = 0.8 + k * (Math.sin(t * 9) > 0 ? 1.2 : -0.6); };
  } },

  // CityPulse: una maqueta de ciudad. Los edificios no representan ningún dato.
  citypulse: { color: '#d946ef', build(kit, room) {
    kit.picture(room, [5.6, 1.9], [0, 1.65, BACK + 0.03], board(kit.p.light ? '#ffe9f2' : '#2a1330', (c, w, h) => {
      c.fillStyle = '#ffd3a1'; c.beginPath(); c.arc(w * 0.78, h * 0.34, h * 0.15, 0, TAU); c.fill();
      for (const [layer, col] of [[0, kit.p.light ? '#f3b6cf' : '#5b2a55'], [1, kit.p.light ? '#e07ba6' : '#93407a']] as const) {
        c.fillStyle = col;
        for (let i = 0; i < 12; i++) { const t = h * (0.24 + (((i * 5 + layer * 3) % 7) / 7) * 0.4 - layer * 0.1); c.fillRect((i * w) / 12 + layer * 14, h - t, w / 12 - 5, t); }
      }
    }), { glow: 0.45 });
    const block = (x: number, z: number, h: number, i: number) => {
      const g = kit.group(room, [x, 0, z]);
      kit.box(g, [0.5, h, 0.5], [0, h / 2, 0], ['#dfe8f7', '#ffb7d2', '#ffcf9e'][i % 3]!);
      for (let y = 0.3; y < h - 0.1; y += 0.32) for (const s of [-0.12, 0.12]) kit.box(g, [0.12, 0.13, 0.03], [s, y, 0.25], '#ffcf5a', { glow: 0.7 });
    };
    kit.box(room, [1.5, 0.1, 2.5], [2.25, 0.05, 0.1], '#3f9d6b');
    ([[1.85, -0.8, 1.45], [2.5, -0.75, 1.05], [2.6, 0, 1.25], [1.9, 0.85, 0.6], [2.55, 0.8, 0.8]] as const).forEach(([x, z, h], i) => { block(x, z, h, i); });
    const pin = kit.group(room, [1.9, 0.2, 0.05]);
    kit.ball(pin, 0.2, [0, 0.62, 0], '#d946ef', { glow: 0.9 });
    kit.cyl(pin, 0.13, 0.01, 0.42, [0, 0.32, 0], '#d946ef', { glow: 0.6 });
    const waves = [0, 1].map(() => { const m = kit.own('#d946ef', { glow: 1.6, opacity: 0.01 }); const r = kit.ring(room, 0.4, 0.035, [1.9, 0.14, 0.05], m); r.rotation.x = Math.PI / 2; return { r, m }; });
    const mast = kit.group(room, [-2.4, 0, -1.2]);
    kit.cyl(mast, 0.05, 0.3, 1.5, [0, 0.75, 0], kit.p.metal);
    const scope = kit.group(mast, [0, 1.6, 0], 0.5);
    kit.cyl(scope, 0.2, 0.13, 1.05, [0, 0.1, 0.12], '#dfe8f7').rotation.x = 1.15;
    kit.ball(scope, 0.15, [0, 0.32, 0.62], '#d946ef', { glow: 0.8 });
    return (t, k) => {
      scope.rotation.y = 0.5 + Math.sin(t * 1.2) * 0.9;
      pin.position.y = 0.2 + k * Math.abs(Math.sin(t * 3.4)) * 0.3;
      waves.forEach(({ r, m }, i) => { const f = (t * 0.8 + i / 2) % 1; r.scale.setScalar(0.6 + f * 2.1); m.opacity = 0.01 + k * (1 - f) * 0.8; });
    };
  } },
};
