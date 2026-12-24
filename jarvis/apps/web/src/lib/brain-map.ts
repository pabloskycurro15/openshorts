import type { BrainMap } from '@jarvis/shared';

export interface Spot { x: number; y: number; a: number }
export interface Label { text: string; x: number; y: number; anchor: 'start' | 'end' }

export const isLeaf = (k: BrainMap['nodes'][number]['kind']) => k === 'entity' || k === 'item';
export const radius = (n: BrainMap['nodes'][number]) => (n.kind === 'me' ? 34 : n.kind === 'module' ? 21 : 6 + n.weight * 1.6);
export const cut = (s: string) => (s.length > 26 ? `${s.slice(0, 25)}…` : s);
/** Ancho aproximado a 13 px: basta para que dos nombres no se pisen. */
export const labelWidth = (s: string) => s.length * 7;

/** Tú en el centro, las categorías alrededor y cada recuerdo en su rama. */
export function layout(m: BrainMap): Map<string, Spot> {
  const at = new Map<string, Spot>([['me', { x: 0, y: 0, a: 0 }]]);
  const mods = m.nodes.filter((n) => n.kind === 'module');
  const kids = new Map(mods.map((n) => [n.id, m.nodes.filter((x) => isLeaf(x.kind) && x.module === n.module)]));
  const total = [...kids.values()].reduce((a, k) => a + k.length + 4, 0);
  let turn = -Math.PI / 2;
  for (const n of mods) {
    const k = kids.get(n.id)!; const span = ((k.length + 4) / total) * Math.PI * 2; const mid = turn + span / 2;
    at.set(n.id, { x: Math.cos(mid) * 170, y: Math.sin(mid) * 170, a: mid });
    k.forEach((c, i) => { const a = turn + (span * (i + 2.5)) / (k.length + 4); const r = 300 + (i % 3) * 62; at.set(c.id, { x: Math.cos(a) * r, y: Math.sin(a) * r, a }); });
    turn += span;
  }
  return at;
}

type Box = [number, number, number, number];
const hit = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** Nombres de proyectos y clientes sin pisarse entre ellos ni tapar puntos. El que no cabe se ve al pasar por encima. */
export function labels(m: BrainMap, at: Map<string, Spot>): Map<string, Label> {
  const taken: Box[] = m.nodes.flatMap((n) => {
    const p = at.get(n.id); if (!p) return [];
    const r = radius(n);
    const dot: Box = [p.x - r, p.y - r, p.x + r, p.y + r];
    return n.kind === 'module' ? [dot, [p.x - 55, p.y - 42, p.x + 55, p.y - 22] as Box] : [dot];
  });
  const out = new Map<string, Label>();
  for (const n of m.nodes.filter((x) => x.kind === 'entity' && at.has(x.id)).sort((a, b) => b.weight - a.weight || at.get(a.id)!.y - at.get(b.id)!.y)) {
    const p = at.get(n.id)!; const r = radius(n) + 6; const text = cut(n.label); const w = labelWidth(text);
    const first = Math.cos(p.a) >= 0;
    const tries = [0, 14, -14, 24, -24].flatMap((dy) => [first, !first].map((right) => ({ dy, right }))).sort((a, b) => Math.abs(a.dy) - Math.abs(b.dy));
    for (const { dy, right } of tries) {
      const x = right ? p.x + r : p.x - r; const y = p.y + dy;
      const box: Box = [right ? x : x - w, y - 8, right ? x + w : x, y + 8];
      if (Math.max(Math.abs(box[0]), Math.abs(box[2])) > 598 || taken.some((t) => hit(t, box))) continue;
      taken.push(box); out.set(n.id, { text, x: x - p.x, y: dy + 4, anchor: right ? 'start' : 'end' });
      break;
    }
  }
  return out;
}
