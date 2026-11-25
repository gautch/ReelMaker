import { describe, it, expect } from 'vitest';
import { BOX, fitScale } from '../src/lyrics/fit';

describe('fitScale', () => {
  const view = { w: 4 * (16 / 9), h: 4 };
  it('fits a wide block into 84% of the frame width', () => {
    const s = fitScale({ w: 30, h: 1, view });
    expect(30 * s).toBeCloseTo(BOX.w * view.w, 6);
    expect(1 * s).toBeLessThanOrEqual(BOX.h * view.h);
  });
  it('fits a tall block into 50% of the frame height', () => {
    const s = fitScale({ w: 2, h: 10, view });
    expect(10 * s).toBeCloseTo(BOX.h * view.h, 6);
    expect(2 * s).toBeLessThanOrEqual(BOX.w * view.w);
  });
  it('never makes one em taller than 20% of the frame, so a short word does not fill the frame', () => {
    const s = fitScale({ w: 0.5, h: 0.7, view });
    expect(s * 1).toBeCloseTo(BOX.em * view.h, 6);
  });
  it('scales linearly with the view', () => {
    const a = fitScale({ w: 10, h: 2, view }), b = fitScale({ w: 10, h: 2, view: { w: view.w * 2, h: view.h * 2 } });
    expect(b).toBeCloseTo(a * 2, 6);
  });
  it('is finite and positive for an empty block and for bad numbers', () => {
    for (const o of [{ w: 0, h: 0 }, { w: NaN, h: 3 }, { w: 3, h: Infinity }, { w: -2, h: -2 }]) {
      const s = fitScale({ ...o, view });
      expect(Number.isFinite(s)).toBe(true);
      expect(s).toBeGreaterThan(0);
    }
  });
  it('shrinks a bigger block more', () => {
    expect(fitScale({ w: 40, h: 1, view })).toBeLessThan(fitScale({ w: 20, h: 1, view }));
  });
});
