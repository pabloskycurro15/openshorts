import { describe, expect, it } from 'vitest';
import { collectRefs, parseRef } from './refs.ts';

const OBS = 'obs:11111111-1111-4111-8111-111111111111';
const SRC = 'src:ine.padron';

describe('referencias', () => {
  it('parsea referencias válidas y rechaza las mal formadas', () => {
    expect(parseRef(OBS)).toEqual({ kind: 'obs', id: OBS.slice(4) });
    expect(parseRef(SRC)).toEqual({ kind: 'src', id: 'ine.padron' });
    expect(parseRef('obs:123')).toBeNull();
    expect(parseRef('xyz:11111111-1111-4111-8111-111111111111')).toBeNull();
  });

  it('recoge referencias anidadas', () => {
    expect([...collectRefs({ rows: [{ ref: OBS, x: 1 }, { ref: 'no' }], source: { ref: SRC } })].sort()).toEqual([OBS, SRC].sort());
  });
});
