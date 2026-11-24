import { describe, it, expect } from 'vitest';
import { intensityAt, lineIntensity, rangeValue, upcomingLevels } from '../src/lyrics/intensity';
import type { IntensityCurve, IntensityData, IntensityRange } from '../src/model/lyrics';
import type { Marker } from '../src/model/markers';

const range = (o: Partial<IntensityRange> = {}): IntensityRange => ({ id: 'i1', start: 0, end: 10, level: 1, fadeIn: 0, fadeOut: 0, curve: 'linear', ...o });
const data = (ranges: IntensityRange[] = [], fromDrops = false): IntensityData => ({ ranges, fromDrops });
const drop = (t: number, end: number, state: 'drop' | 'breakdown' = 'drop'): Marker => ({ id: 'k1', kind: 'range', t, end, state });
const NONE: Marker[] = [];

describe('rangeValue', () => {
  it('is 0 outside the half-open range and the level on a plateau', () => {
    const r = range({ start: 2, end: 8, level: 0.7 });
    expect(rangeValue(r, 1.99)).toBe(0);
    expect(rangeValue(r, 8)).toBe(0);
    expect(rangeValue(r, 2)).toBeCloseTo(0.7);
    expect(rangeValue(r, 5)).toBeCloseTo(0.7);
  });
  it('rises over the fade in and falls over the fade out', () => {
    const r = range({ start: 0, end: 10, fadeIn: 2, fadeOut: 2 });
    expect(rangeValue(r, 0)).toBe(0);
    expect(rangeValue(r, 1)).toBeCloseTo(0.5);
    expect(rangeValue(r, 2)).toBeCloseTo(1);
    expect(rangeValue(r, 5)).toBe(1);
    expect(rangeValue(r, 9)).toBeCloseTo(0.5);
    expect(rangeValue(r, 9.99)).toBeLessThan(0.01);
  });
  it('shapes the fade by the curve', () => {
    const at = (curve: IntensityCurve) => rangeValue(range({ fadeIn: 2, curve }), 1);
    expect(at('linear')).toBeCloseTo(0.5);
    expect(at('ease-in')).toBeCloseTo(0.25);
    expect(at('ease-out')).toBeCloseTo(0.75);
    expect(at('s-curve')).toBeCloseTo(0.5);
    expect(rangeValue(range({ fadeIn: 2, fadeOut: 2, curve: 'hard' }), 0)).toBe(1);
    expect(rangeValue(range({ fadeIn: 2, fadeOut: 2, curve: 'hard' }), 9.9)).toBe(1);
  });
  it('scales fades that are longer than the range and never exceeds the level or goes negative', () => {
    const r = range({ start: 0, end: 4, fadeIn: 10, fadeOut: 10, level: 0.8 });
    for (let t = 0; t < 4; t += 0.1) { const v = rangeValue(r, t); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(0.8 + 1e-9); }
  });
  it('gives 0 for non-finite fields and ignores negative fades', () => {
    expect(rangeValue(range({ start: NaN }), 5)).toBe(0);
    expect(rangeValue(range({ level: Infinity }), 5)).toBe(0);
    expect(rangeValue(range({ fadeIn: -3 }), 0)).toBe(1);
  });
});

describe('intensityAt', () => {
  it('is the base when there are no ranges, and the base is a floor', () => {
    expect(intensityAt(5, 0.3, data(), NONE)).toBeCloseTo(0.3);
    expect(intensityAt(5, 0.6, data([range({ level: 0.4 })]), NONE)).toBeCloseTo(0.6);
  });
  it('takes the highest of overlapping ranges', () => {
    const d = data([range({ id: 'a', level: 0.4 }), range({ id: 'b', level: 0.9, start: 4, end: 6 })]);
    expect(intensityAt(2, 0, d, NONE)).toBeCloseTo(0.4);
    expect(intensityAt(5, 0, d, NONE)).toBeCloseTo(0.9);
  });
  it('is raised to 1 by a drop marker range only when Drive from drops is on', () => {
    const m = [drop(3, 6)];
    expect(intensityAt(4, 0.2, data([], true), m)).toBe(1);
    expect(intensityAt(4, 0.2, data([], false), m)).toBeCloseTo(0.2);
    expect(intensityAt(6, 0.2, data([], true), m)).toBeCloseTo(0.2); // half-open
    expect(intensityAt(4, 0.2, data([], true), [drop(3, 6, 'breakdown')])).toBeCloseTo(0.2);
    expect(intensityAt(4, 0.2, data([], true), [{ id: 'p', kind: 'point', t: 4, action: 'flash' }])).toBeCloseTo(0.2);
  });
  it('stays within 0..1', () => {
    expect(intensityAt(5, 5, data(), NONE)).toBe(1);
    expect(intensityAt(5, -2, data(), NONE)).toBe(0);
    expect(intensityAt(5, NaN, data(), NONE)).toBe(0);
  });
});

describe('lineIntensity', () => {
  const line = (start: number, end: number) => ({ start, end });
  it('is the base for every line when there is nothing else', () => {
    expect(lineIntensity(line(0, 4), 0.35, data(), NONE)).toBeCloseTo(0.35);
  });
  it('gets the plateau level when the range covers the line, and the base outside it', () => {
    const d = data([range({ start: 10, end: 30, level: 0.8 })]);
    expect(lineIntensity(line(12, 16), 0, d, NONE)).toBeCloseTo(0.8);
    expect(lineIntensity(line(0, 5), 0.1, d, NONE)).toBeCloseTo(0.1);
  });
  it('is not raised by a range that only touches the line', () => {
    expect(lineIntensity(line(5, 10), 0, data([range({ start: 0, end: 5 })]), NONE)).toBe(0);
    expect(lineIntensity(line(0, 10), 0, data([range({ start: 10, end: 20 })]), NONE)).toBe(0);
  });
  it('is raised by a range that covers only the end of the line', () => {
    expect(lineIntensity(line(0, 10), 0, data([range({ start: 8, end: 20, level: 0.6, curve: 'hard' })]), NONE)).toBeCloseTo(0.6);
  });
  it('takes the value at the line end inside a fade in, and the level over a whole plateau', () => {
    expect(lineIntensity(line(2, 4), 0, data([range({ fadeIn: 10 })]), NONE)).toBeCloseTo(0.4);
    expect(lineIntensity(line(0, 30), 0, data([range({ start: 0, end: 30, fadeIn: 5, fadeOut: 5 })]), NONE)).toBeCloseTo(1);
  });
  it('rises line by line across a fade', () => {
    const d = data([range({ start: 0, end: 30, fadeIn: 30 })]);
    const v = [line(0, 10), line(10, 20), line(20, 30)].map((l) => lineIntensity(l, 0, d, NONE));
    expect(v[0]).toBeLessThan(v[1]);
    expect(v[1]).toBeLessThan(v[2]);
  });
  it('uses a hard range ending inside the line at its level', () => {
    expect(lineIntensity(line(0, 10), 0, data([range({ start: 0, end: 3, level: 0.5, curve: 'hard' })]), NONE)).toBeCloseTo(0.5);
  });
  it('drops raise a line they overlap to 1 when switched on', () => {
    expect(lineIntensity(line(0, 10), 0.2, data([], true), [drop(9, 20)])).toBe(1);
    expect(lineIntensity(line(0, 10), 0.2, data([], false), [drop(9, 20)])).toBeCloseTo(0.2);
    expect(lineIntensity(line(0, 10), 0.2, data([], true), [drop(10, 20)])).toBeCloseTo(0.2);
  });
  it('handles zero-length and reversed lines without throwing', () => {
    const d = data([range({ curve: 'hard', level: 0.9 })]);
    expect(lineIntensity(line(5, 5), 0, d, NONE)).toBeCloseTo(0.9);
    expect(lineIntensity(line(5, 3), 0, d, NONE)).toBeCloseTo(0.9);
    expect(lineIntensity(line(50, 50), 0.2, d, NONE)).toBeCloseTo(0.2);
  });
  it('is always finite and within 0..1, whatever the ranges are', () => {
    const bad = [NaN, Infinity, -Infinity, -5, 0, 1e9].flatMap((a) => [range({ start: a }), range({ end: a }), range({ level: a }), range({ fadeIn: a }), range({ fadeOut: a })]);
    for (const l of [line(0, 10), line(-3, 2), line(5, 5), line(1e6, 1e6 + 1)]) {
      for (const base of [0, 0.5, 5, NaN]) {
        const v = lineIntensity(l, base, data(bad, true), [drop(NaN, 3), drop(0, Infinity)]);
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });
  it('agrees with intensityAt on a fine sampling of the line', () => {
    const d = data([range({ start: 3, end: 17, level: 0.9, fadeIn: 4, fadeOut: 6, curve: 's-curve' }), range({ id: 'b', start: 12, end: 14, level: 0.3 })]);
    for (const [a, b] of [[0, 5], [4, 9], [9, 15], [15, 25], [2, 3]]) {
      let best = 0;
      for (let t = a; t < b; t += 0.001) best = Math.max(best, intensityAt(t, 0, d, NONE));
      expect(lineIntensity(line(a, b), 0, d, NONE)).toBeGreaterThanOrEqual(best - 1e-9);
      expect(lineIntensity(line(a, b), 0, d, NONE)).toBeLessThanOrEqual(best + 0.01);
    }
  });
});

describe('upcomingLevels', () => {
  const L = (id: string, start: number, end: number) => ({ id, start, end, text: id });
  it('gives one level for a line on a plateau or with nothing on it', () => {
    expect(upcomingLevels([L('a', 0, 10)], 0, 4, 0.34, data(), NONE)).toEqual([{ line: L('a', 0, 10), level: 0.3 }]);
    const d = data([range({ start: 0, end: 30, level: 0.8 })]);
    expect(upcomingLevels([L('a', 0, 10)], 0, 4, 0, d, NONE).map((x) => x.level)).toEqual([0.8]);
  });
  it('lists the rising levels of a fade in order, each once', () => {
    const d = data([range({ start: 0, end: 10, fadeIn: 10 })]);
    expect(upcomingLevels([L('a', 0, 10)], 0, 4, 0, d, NONE).map((x) => x.level)).toEqual([0, 0.1, 0.2, 0.3, 0.4]);
  });
  it('lists falling levels for a fade-out and both for a range that rises then falls', () => {
    const out = data([range({ start: 0, end: 10, fadeOut: 10 })]);
    expect(upcomingLevels([L('a', 0, 10)], 0, 4, 0, out, NONE).map((x) => x.level)).toEqual([1, 0.9, 0.8, 0.7, 0.6]);
    const both = data([range({ start: 0, end: 4, fadeIn: 2, fadeOut: 2 })]);
    expect(upcomingLevels([L('a', 0, 4)], 0, 4, 0, both, NONE).map((x) => x.level)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
  });
  it('goes line by line in start order and skips lines outside the window', () => {
    const out = upcomingLevels([L('a', 0, 2), L('b', 3, 5), L('c', 9, 12)], 1, 4, 0.5, data(), NONE);
    expect(out.map((x) => x.line.id)).toEqual(['a', 'b']);
    expect(upcomingLevels([L('c', 9, 12)], 0, 4, 0.5, data(), NONE)).toEqual([]);
    expect(upcomingLevels([L('a', 0, 2)], 5, 4, 0.5, data(), NONE)).toEqual([]);
  });
  it('only looks at the part of a line inside the window', () => {
    const d = data([range({ start: 0, end: 20, fadeIn: 20 })]);
    const levels = upcomingLevels([L('a', 0, 20)], 10, 2, 0, d, NONE).map((x) => x.level);
    expect(levels[0]).toBe(0.5);
    expect(Math.max(...levels)).toBeLessThanOrEqual(0.6);
  });
  it('follows drop markers when Drive from drops is on', () => {
    const out = upcomingLevels([L('a', 0, 10)], 0, 4, 0, data([], true), [drop(2, 3)]).map((x) => x.level);
    expect(out).toEqual([0, 1]);
  });
  it('gives finite levels in 0..1 for hostile ranges and windows', () => {
    const bad = data([range({ start: NaN }), range({ level: Infinity }), range({ fadeIn: -3, end: 5 })], true);
    for (const o of [upcomingLevels([L('a', 0, 10)], 0, 4, NaN, bad, [drop(NaN, 2)]), upcomingLevels([L('a', 0, 10)], NaN, 4, 0, bad, NONE), upcomingLevels([L('a', 0, 10)], 0, Infinity, 0, bad, NONE)]) {
      for (const x of o) { expect(Number.isFinite(x.level)).toBe(true); expect(x.level).toBeGreaterThanOrEqual(0); expect(x.level).toBeLessThanOrEqual(1); }
    }
  });
});
