import { describe, expect, it } from 'vitest';
import { DEFAULT_PLACE, clampPlace, placeShift, type Placement } from '../../src/lyrics/place';

const view = { w: 4, h: 4 }, block = { w: 2, h: 1 };
const at = (p: Partial<Placement>, b = block) => placeShift({ ...DEFAULT_PLACE, ...p }, b, 1, view);

describe('placeShift', () => {
  it('does not move anything at the default', () => {
    expect(at({})).toEqual({ x: 0, y: 0 });
  });
  it('puts the edge of the text 8% in from the chosen side', () => {
    expect(at({ col: -1 }).x).toBeCloseTo(-0.17);
    expect(at({ col: 1 }).x).toBeCloseTo(0.17);
    expect(at({ row: 1 }).y).toBeCloseTo(0.295);
    expect(at({ row: -1 }).y).toBeCloseTo(-0.295);
  });
  it('adds the nudge, right and up positive', () => {
    expect(at({ x: 10, y: -20 })).toEqual({ x: 0.1, y: -0.2 });
  });
  it('never sends a block that is too big to the opposite side, and stays finite', () => {
    expect(at({ col: -1, row: 1 }, { w: 9, h: 9 })).toEqual({ x: 0, y: 0 });
    const bad = at({ col: -1, row: 1 }, { w: NaN, h: Infinity });
    expect(Number.isFinite(bad.x) && Number.isFinite(bad.y)).toBe(true);
  });
});

describe('clampPlace', () => {
  it('turns anything into a valid placement', () => {
    expect(clampPlace('x')).toEqual(DEFAULT_PLACE);
    expect(clampPlace(undefined)).toEqual(DEFAULT_PLACE);
    expect(clampPlace({ col: 5, row: -1, x: 999, size: 1 })).toEqual({ col: 0, row: -1, x: 50, y: 0, size: 25 });
    expect(clampPlace({ col: '1', x: NaN, y: -999, size: 500 })).toEqual({ col: 0, row: 0, x: 0, y: -50, size: 100 });
  });
});
