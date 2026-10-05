import { describe, it, expect } from 'vitest';
import { matchHits } from '../../src/analysis/metrics';

const h = (...ts: number[]) => ts.map((t) => ({ t, strength: 1 }));

describe('matchHits', () => {
  it('scores a perfect match as 1 and 1', () => {
    expect(matchHits(h(1, 2, 3), h(1, 2, 3), 0.04)).toEqual({ precision: 1, recall: 1, matched: 3 });
  });
  it('lowers precision for extra detections', () => {
    const r = matchHits(h(1, 2, 3, 4), h(1, 2, 3), 0.04);
    expect(r.matched).toBe(3);
    expect(r.precision).toBeCloseTo(0.75, 10);
    expect(r.recall).toBe(1);
  });
  it('lowers recall for missed reference hits', () => {
    const r = matchHits(h(1, 2), h(1, 2, 3, 4), 0.04);
    expect(r.precision).toBe(1);
    expect(r.recall).toBeCloseTo(0.5, 10);
  });
  it('respects the tolerance window', () => {
    expect(matchHits(h(1.03), h(1), 0.04).matched).toBe(1);
    expect(matchHits(h(1.05), h(1), 0.04).matched).toBe(0);
  });
  it('matches one-to-one: two detections near one reference count once', () => {
    const r = matchHits(h(1.0, 1.02), h(1.01), 0.04);
    expect(r.matched).toBe(1);
    expect(r.precision).toBeCloseTo(0.5, 10);
    expect(r.recall).toBe(1);
  });
  it('handles empty lists', () => {
    expect(matchHits([], [], 0.04)).toEqual({ precision: 1, recall: 1, matched: 0 });
    expect(matchHits([], h(1), 0.04)).toEqual({ precision: 1, recall: 0, matched: 0 });
    expect(matchHits(h(1), [], 0.04)).toEqual({ precision: 0, recall: 1, matched: 0 });
  });
});
