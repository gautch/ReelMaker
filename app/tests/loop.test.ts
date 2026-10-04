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
