import { describe, it, expect } from 'vitest';
import { BOX, fitDistance } from '../src/lyrics/fit';

const visible = (z: number, fovDeg: number, aspect: number) => {
  const h = 2 * z * Math.tan((fovDeg * Math.PI) / 360);
  return { w: h * aspect, h };
};

describe('fitDistance', () => {
  const fov = 32;
  it('fits a wide block into 84% of the frame width', () => {
    const z = fitDistance({ w: 20, h: 1, aspect: 9 / 16, fov });
    const v = visible(z, fov, 9 / 16);
    expect(20 / v.w).toBeCloseTo(BOX.w, 5);
    expect(1 / v.h).toBeLessThanOrEqual(BOX.h);
  });
  it('fits a tall block into 50% of the frame height', () => {
    const z = fitDistance({ w: 2, h: 6, aspect: 16 / 9, fov });
    const v = visible(z, fov, 16 / 9);
    expect(6 / v.h).toBeCloseTo(BOX.h, 5);
    expect(2 / v.w).toBeLessThanOrEqual(BOX.w);
  });
  it('never makes one em taller than 20% of the frame, so a short word does not fill the frame', () => {
    const z = fitDistance({ w: 0.5, h: 0.7, aspect: 16 / 9, fov });
    const v = visible(z, fov, 16 / 9);
    expect(1 / v.h).toBeLessThanOrEqual(BOX.em + 1e-9);
    expect(1 / v.h).toBeCloseTo(BOX.em, 5);
  });
  it('is finite for an empty block', () => {
    expect(Number.isFinite(fitDistance({ w: 0, h: 0, aspect: 1, fov }))).toBe(true);
  });
  it('moves further away as the block grows', () => {
    const a = fitDistance({ w: 6, h: 1, aspect: 9 / 16, fov }), b = fitDistance({ w: 12, h: 1, aspect: 9 / 16, fov });
    expect(b).toBeGreaterThan(a);
  });
});
