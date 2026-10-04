import { describe, it, expect } from 'vitest';
import { mediaTimeFor } from '../src/media/sources';

describe('mediaTimeFor', () => {
  it('shifts layer time by the in point', () => {
    expect(mediaTimeFor({ inPoint: 20, outPoint: 30 }, 3)).toBeCloseTo(23, 5);
  });
  it('clamps just below the out point', () => {
    expect(mediaTimeFor({ inPoint: 20, outPoint: 30 }, 50)).toBeCloseTo(29.999, 5);
  });
});
