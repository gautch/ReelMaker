import { describe, it, expect } from 'vitest';
import { coverRect, cropTightness } from '../src/media/crop';

describe('coverRect', () => {
  it('crops a landscape source to portrait around the focus point', () => {
    const r = coverRect(1920, 1080, 1080, 1920, { x: 0.5, y: 0.5 });
    expect(r.sh).toBeCloseTo(1080, 5);
    expect(r.sw).toBeCloseTo(607.5, 5);
    expect(r.sx).toBeCloseTo(656.25, 5);
    expect(r.sy).toBeCloseTo(0, 5);
  });
  it('clamps the crop inside the source', () => {
    expect(coverRect(1920, 1080, 1080, 1920, { x: 0, y: 0.5 }).sx).toBe(0);
    const right = coverRect(1920, 1080, 1080, 1920, { x: 1, y: 0.5 });
    expect(right.sx + right.sw).toBeCloseTo(1920, 5);
  });
});

describe('cropTightness', () => {
  it('is low when a landscape clip fills a portrait frame', () => {
    expect(cropTightness(1920, 1080, 1080, 1920)).toBeCloseTo(0.316, 2);
  });
  it('is 1 when aspect ratios match', () => {
    expect(cropTightness(1080, 1920, 540, 960)).toBeCloseTo(1, 5);
  });
});
