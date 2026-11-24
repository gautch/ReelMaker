import { describe, it, expect } from 'vitest';
import { MAX_RANGES, type IntensityRange } from '../src/model/lyrics';
import { addRange, minRangeLength, moveRange, removeRange, resizeRange, setRangeSpan, snapToLines, updateRange } from '../src/model/intensity';

const ctx = { tempo: null, duration: 100 };
const r = (id: string, start: number, end: number, o: Partial<IntensityRange> = {}): IntensityRange => ({ id, start, end, level: 1, fadeIn: 0.5, fadeOut: 0.5, curve: 's-curve', ...o });

describe('minRangeLength', () => {
  it('is a quarter beat with a tempo and 0.15 s without', () => {
    expect(minRangeLength(ctx)).toBeCloseTo(0.15);
    expect(minRangeLength({ tempo: { bpm: 120, offset: 0 }, duration: 100 })).toBeCloseTo(0.125);
  });
});

describe('addRange', () => {
  it('gives the defaults and sorts the result', () => {
    const base = [r('a', 20, 30)];
    const { ranges, id } = addRange(base, 5, 10, ctx);
    expect(id).not.toBeNull();
    expect(ranges.map((x) => x.start)).toEqual([5, 20]);
    expect(ranges[0]).toMatchObject({ start: 5, end: 10, level: 1, fadeIn: 0.5, fadeOut: 0.5, curve: 's-curve' });
  });
  it('orders reversed times and clamps into the song', () => {
    expect(addRange([], 10, 5, ctx).ranges[0]).toMatchObject({ start: 5, end: 10 });
    expect(addRange([], -4, 3, ctx).ranges[0]).toMatchObject({ start: 0, end: 3 });
    expect(addRange([], 98, 140, ctx).ranges[0]).toMatchObject({ start: 98, end: 100 });
  });
  it('keeps at least the minimum length, also at the end of the song', () => {
    const a = addRange([], 5, 5.01, ctx).ranges[0];
    expect(a.end - a.start).toBeCloseTo(0.15);
    const b = addRange([], 99.99, 100, ctx).ranges[0];
    expect(b.end).toBe(100);
    expect(b.end - b.start).toBeCloseTo(0.15);
  });
  it('gives no range for a song too short, and none past the cap', () => {
    expect(addRange([], 0, 0.05, { tempo: null, duration: 0.05 }).id).toBeNull();
    const full = Array.from({ length: MAX_RANGES }, (_, i) => r(`n${i}`, i, i + 0.5));
    const res = addRange(full, 1, 2, ctx);
    expect(res.id).toBeNull();
    expect(res.ranges).toBe(full);
  });
  it('gives each new range a different id', () => {
    const a = addRange([], 1, 2, ctx), b = addRange(a.ranges, 3, 4, ctx);
    expect(a.id).not.toBe(b.id);
  });
});

describe('moveRange', () => {
  it('keeps the length and stops at 0 and at the song end', () => {
    const base = [r('a', 10, 14)];
    expect(moveRange(base, 'a', 20, ctx)[0]).toMatchObject({ start: 20, end: 24 });
    expect(moveRange(base, 'a', -5, ctx)[0]).toMatchObject({ start: 0, end: 4 });
    expect(moveRange(base, 'a', 99, ctx)[0]).toMatchObject({ start: 96, end: 100 });
  });
  it('keeps the list sorted', () => {
    const base = [r('a', 1, 2), r('b', 5, 6)];
    expect(moveRange(base, 'a', 8, ctx).map((x) => x.id)).toEqual(['b', 'a']);
  });
  it('returns the same array for no change, an unknown id or a non-finite time', () => {
    const base = [r('a', 10, 14)];
    expect(moveRange(base, 'a', 10, ctx)).toBe(base);
    expect(moveRange(base, 'zz', 3, ctx)).toBe(base);
    expect(moveRange(base, 'a', NaN, ctx)).toBe(base);
  });
});

describe('resizeRange', () => {
  const base = [r('a', 10, 20)];
  it('moves one edge and stops the other from crossing it', () => {
    expect(resizeRange(base, 'a', 'start', 4, ctx)[0]).toMatchObject({ start: 4, end: 20 });
    expect(resizeRange(base, 'a', 'end', 30, ctx)[0]).toMatchObject({ start: 10, end: 30 });
    const s = resizeRange(base, 'a', 'start', 50, ctx)[0];
    expect(s.start).toBeCloseTo(20 - 0.15);
    const e = resizeRange(base, 'a', 'end', 1, ctx)[0];
    expect(e.end).toBeCloseTo(10 + 0.15);
  });
  it('clamps to the song', () => {
    expect(resizeRange(base, 'a', 'start', -9, ctx)[0].start).toBe(0);
    expect(resizeRange(base, 'a', 'end', 999, ctx)[0].end).toBe(100);
  });
  it('returns the same array for no change or an unknown id', () => {
    expect(resizeRange(base, 'a', 'end', 20, ctx)).toBe(base);
    expect(resizeRange(base, 'zz', 'end', 30, ctx)).toBe(base);
    expect(resizeRange(base, 'a', 'end', NaN, ctx)).toBe(base);
  });
});

describe('updateRange', () => {
  const base = [r('a', 10, 20, { level: 0.5 })];
  it('clamps level and fades and changes only the given fields', () => {
    expect(updateRange(base, 'a', { level: 5 })[0].level).toBe(1);
    expect(updateRange(base, 'a', { level: -1 })[0].level).toBe(0);
    expect(updateRange(base, 'a', { fadeIn: -3 })[0].fadeIn).toBe(0);
    const c = updateRange(base, 'a', { curve: 'hard', fadeOut: 2 })[0];
    expect(c).toMatchObject({ start: 10, end: 20, level: 0.5, fadeIn: 0.5, fadeOut: 2, curve: 'hard' });
  });
  it('ignores non-finite numbers and unknown curves, and returns the same array for no change', () => {
    expect(updateRange(base, 'a', { level: NaN })).toBe(base);
    expect(updateRange(base, 'a', { curve: 'wobble' as never })).toBe(base);
    expect(updateRange(base, 'a', { level: 0.5 })).toBe(base);
    expect(updateRange(base, 'zz', { level: 1 })).toBe(base);
  });
});

describe('removeRange', () => {
  it('removes by id and returns the same array for an unknown one', () => {
    const base = [r('a', 1, 2), r('b', 3, 4)];
    expect(removeRange(base, 'a').map((x) => x.id)).toEqual(['b']);
    expect(removeRange(base, 'zz')).toBe(base);
  });
});

describe('snapToLines', () => {
  const lines = [{ start: 10, end: 14 }, { start: 14.2, end: 20 }];
  it('snaps to the nearest line start or end within the distance', () => {
    expect(snapToLines(10.3, lines, 0.5)).toBe(10);
    expect(snapToLines(13.9, lines, 0.5)).toBe(14);
    expect(snapToLines(14.15, lines, 0.5)).toBe(14.2);
    expect(snapToLines(19.8, lines, 0.5)).toBe(20);
  });
  it('leaves a time that is far from every boundary, and works with no lines', () => {
    expect(snapToLines(12, lines, 0.5)).toBe(12);
    expect(snapToLines(12, [], 0.5)).toBe(12);
    expect(snapToLines(12, lines, 0)).toBe(12);
  });
});

describe('setRangeSpan', () => {
  const base = [r('a', 10, 20)];
  it('sets both ends in either order, clamped to the song', () => {
    expect(setRangeSpan(base, 'a', 30, 40, ctx)[0]).toMatchObject({ start: 30, end: 40 });
    expect(setRangeSpan(base, 'a', 40, 30, ctx)[0]).toMatchObject({ start: 30, end: 40 });
    expect(setRangeSpan(base, 'a', -5, 120, ctx)[0]).toMatchObject({ start: 0, end: 100 });
  });
  it('keeps the minimum length and the sort order', () => {
    const s = setRangeSpan(base, 'a', 50, 50.01, ctx)[0];
    expect(s.end - s.start).toBeCloseTo(0.15);
    expect(setRangeSpan([r('a', 1, 2), r('b', 5, 6)], 'a', 8, 9, ctx).map((x) => x.id)).toEqual(['b', 'a']);
  });
  it('returns the same array for no change, an unknown id or a non-finite time', () => {
    expect(setRangeSpan(base, 'a', 10, 20, ctx)).toBe(base);
    expect(setRangeSpan(base, 'zz', 1, 2, ctx)).toBe(base);
    expect(setRangeSpan(base, 'a', NaN, 5, ctx)).toBe(base);
  });
});
