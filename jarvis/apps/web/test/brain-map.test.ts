import { describe, expect, it } from 'vitest';
import type { BrainMap } from '@jarvis/shared';
import { labels, labelWidth, layout } from '../src/lib/brain-map';

const map = (counts: Partial<Record<'project' | 'client' | 'personal' | 'goal', number>>): BrainMap => {
  const nodes: BrainMap['nodes'] = [{ id: 'me', label: 'Tú', kind: 'me', module: null, weight: 5 }] as BrainMap['nodes'];
  for (const [m, n] of Object.entries(counts)) {
    nodes.push({ id: `m:${m}`, label: m, kind: 'module', module: m, weight: 4 } as BrainMap['nodes'][number]);
    for (let i = 0; i < n!; i++) nodes.push({ id: `${m}${i}`, label: `Nombre de prueba ${i}${'x'.repeat(i % 5)}`, kind: m === 'project' || m === 'client' ? 'entity' : 'item', module: m, weight: 1 + (i % 5) } as BrainMap['nodes'][number]);
  }
  return { nodes, edges: [] };
};

describe('mapa de conocimientos', () => {
  it('los nombres no se pisan ni se salen, con pocos y con muchos proyectos', () => {
    for (const c of [{ project: 10, client: 1, personal: 8, goal: 4 }, { project: 1 }, { project: 25, client: 12, personal: 30, goal: 9 }]) {
      const m = map(c); const at = layout(m); const l = labels(m, at);
      const boxes = [...l].map(([id, x]) => { const p = at.get(id)!; const left = x.anchor === 'start' ? p.x + x.x : p.x + x.x - labelWidth(x.text); return [left, p.y + x.y - 12, left + labelWidth(x.text), p.y + x.y + 4] as const; });
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]).toBe(false)));
      for (const b of boxes) { expect(b[0]).toBeGreaterThanOrEqual(-600); expect(b[2]).toBeLessThanOrEqual(600); }
      if (c.project <= 10) expect(l.size).toBe(c.project + ((c as { client?: number }).client ?? 0));
    }
  });
});
