import { describe, it, expect } from 'vitest';
import { loopLayers } from '../src/media/loop';

describe('loopLayers', () => {
  it('plays straight through the first cycle', () => {
    expect(loopLayers(5, 10, 2)).toEqual([{ time: 5, alpha: 1, slot: 0 }]);
  });
  it('crossfades the tail of the previous cycle into the head of the next', () => {
    // period = 8; t = 9 is 1s into cycle 1, so cycle 0 is at 9s and fading out
    expect(loopLayers(9, 10, 2)).toEqual([
      { time: 9, alpha: 1, slot: 0 },
      { time: 1, alpha: 0.5, slot: 1 },
    ]);
  });
  it('is a single layer between crossfades and alternates slots', () => {
    expect(loopLayers(12, 10, 2)).toEqual([{ time: 4, alpha: 1, slot: 1 }]);
    expect(loopLayers(20, 10, 2)).toEqual([{ time: 4, alpha: 1, slot: 0 }]);
  });
  it('time never exceeds the loop length', () => {
    for (let t = 0; t < 100; t += 0.37) for (const l of loopLayers(t, 10, 2)) expect(l.time).toBeLessThanOrEqual(10 + 1e-9);
  });
  it('falls back to a hard loop for short clips or zero fade', () => {
    expect(loopLayers(25, 10, 0)).toEqual([{ time: 5, alpha: 1, slot: 0 }]);
    expect(loopLayers(7, 3, 2)).toEqual([{ time: 1, alpha: 1, slot: 0 }]);
  });
});

describe('loopLayers with negative positions', () => {
  // length 10, fade 2 -> period 8
  it('stays a hard start at position 0 and for small positive values', () => {
    expect(loopLayers(0, 10, 2)).toEqual([{ time: 0, alpha: 1, slot: 0 }]);
  });
  it('folds a negative position into the previous cycle', () => {
    expect(loopLayers(-1, 10, 2)).toEqual([{ time: 7, alpha: 1, slot: 1 }]);
  });
  it('crossfades at the wrap going backwards, mirrored from the forward case', () => {
    expect(loopLayers(-7.5, 10, 2)).toEqual([
      { time: 8.5, alpha: 1, slot: 0 },
      { time: 0.5, alpha: 0.25, slot: 1 },
    ]);
  });
  it('is continuous across a negative cycle boundary', () => {
    const a = loopLayers(-8 + 1e-9, 10, 2), b = loopLayers(-8 - 1e-9, 10, 2);
    expect(a[0].time).toBeCloseTo(8, 6);     // old cycle tail
    expect(b[0].time).toBeCloseTo(8, 6);     // same frame, single layer just before the boundary
  });
  it('short clips hard-loop with a non-negative time for negative positions', () => {
    expect(loopLayers(-1, 3, 2)).toEqual([{ time: 2, alpha: 1, slot: 0 }]);
  });
});
