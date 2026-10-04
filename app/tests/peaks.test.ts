import { describe, it, expect } from 'vitest';
import { computePeaks, clipPeaks } from '../src/audio/peaks';

describe('computePeaks', () => {
  it('takes max abs per window across channels', () => {
    const l = new Float32Array([0, 0.5, 0, 0.1, 0, 0.2, 0, 0.3]);
    const r = new Float32Array([0, 0, -0.9, 0, 0, 0, 0, 0]);
    const p = computePeaks([l, r], 8, 2); // window = 4 samples
    expect(p.perSecond).toBe(2);
    expect(Array.from(p.data)).toEqual([expect.closeTo(0.9, 5), expect.closeTo(0.3, 5)]);
  });
});

describe('clipPeaks', () => {
  const data = new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]);
  const peaks = { data, perSecond: 2 }; // 4 seconds
  it('max-pools the clip range into columns', () => {
    const c = clipPeaks(peaks, 1, 2, 2); // indices 2..5 -> [0.3,0.4],[0.5,0.6]
    expect(Array.from(c)).toEqual([expect.closeTo(0.4, 5), expect.closeTo(0.6, 5)]);
  });
  it('returns zeros past the end of the track', () => {
    const c = clipPeaks(peaks, 3, 2, 2);
    expect(c[1]).toBe(0);
  });
});
