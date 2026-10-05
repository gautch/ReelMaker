import { describe, it, expect } from 'vitest';
import {
  barLength, beatLength, beatTimes, barTimes, nearestBar, halveTempo, doubleTempo, setBpm, nudgeOffset,
  parseBpm, barsForLength, barIndexAt, formatBpm, signedOffsetDelta, formatSignedSeconds, makeTempo, wrap,
} from '../src/analysis/tempoMath';

describe('lengths', () => {
  it('computes beat and bar length', () => {
    expect(beatLength(120)).toBe(0.5);
    expect(barLength(140)).toBeCloseTo(240 / 140, 10);
  });
});

describe('grid times', () => {
  const t = { bpm: 120, offset: 0.25 };
  it('lists beats inside a window', () => {
    expect(beatTimes(t, 0, 2).map((x) => +x.toFixed(6))).toEqual([0.25, 0.75, 1.25, 1.75]);
  });
  it('lists bar lines inside a window', () => {
    expect(barTimes(t, 0, 5).map((x) => +x.toFixed(6))).toEqual([0.25, 2.25, 4.25]);
  });
  it('includes a boundary exactly at the window edge', () => {
    expect(beatTimes(t, 0.25, 0.75).length).toBe(2);
  });
  it('finds the nearest bar line', () => {
    expect(nearestBar(t, 3.0)).toBeCloseTo(2.25, 10);
    expect(nearestBar(t, 3.4)).toBeCloseTo(4.25, 10);
  });
  it('numbers bars from 1', () => {
    expect(barIndexAt(t, 0.25)).toBe(1);
    expect(barIndexAt(t, 4.3)).toBe(3);
  });
});

describe('tempo edits', () => {
  it('halves and doubles and re-normalises the offset', () => {
    expect(halveTempo({ bpm: 140, offset: 0.3 })).toEqual({ bpm: 70, offset: 0.3 });
    const d = doubleTempo({ bpm: 140, offset: 1.2 })!;
    expect(d.bpm).toBe(280);
    expect(d.offset).toBeCloseTo(1.2 - barLength(280), 10);
  });
  it('refuses results outside 40..300', () => {
    expect(halveTempo({ bpm: 60, offset: 0 })).toBeNull();
    expect(doubleTempo({ bpm: 160, offset: 0 })).toBeNull();
  });
  it('sets a BPM keeping the offset (or 0 when there is no tempo)', () => {
    expect(setBpm(null, 128)).toEqual({ bpm: 128, offset: 0 });
    expect(setBpm({ bpm: 140, offset: 0.2 }, 148)).toEqual({ bpm: 148, offset: 0.2 });
  });
  it('nudges the offset and wraps inside one bar', () => {
    const n = nudgeOffset({ bpm: 120, offset: 0.01 }, -0.02);
    expect(n.offset).toBeCloseTo(2 - 0.01, 10);
    expect(makeTempo(120, 2.5).offset).toBeCloseTo(0.5, 10);
  });
});

describe('parseBpm', () => {
  it('accepts plain numbers in range and rounds to 0.1', () => {
    expect(parseBpm('140')).toBe(140);
    expect(parseBpm(' 148.04 ')).toBe(148);
    expect(parseBpm('140,5')).toBe(140.5);
  });
  it('rejects bad input', () => {
    for (const s of ['', 'abc', '12', '301', '-5', '1e3', '140 bpm']) expect(parseBpm(s)).toBeNull();
  });
});

describe('bars for clip lengths', () => {
  it('rounds to the nearest whole bar and never goes below one', () => {
    expect(barsForLength(30, 140)).toBe(18);
    expect(barsForLength(15, 140)).toBe(9);
    expect(barsForLength(60, 140)).toBe(35);
    expect(barsForLength(1, 40)).toBe(1);
  });
});

describe('formatting', () => {
  it('formats BPM and signed offsets', () => {
    expect(formatBpm(140)).toBe('140');
    expect(formatBpm(140.5)).toBe('140.5');
    expect(signedOffsetDelta(0.213, 0.181, 140)).toBeCloseTo(0.032, 10);
    expect(signedOffsetDelta(0.01, 1.7, 140)).toBeCloseTo(0.01 + barLength(140) - 1.7, 10);
    expect(formatSignedSeconds(0.032)).toBe('+0.032 s');
    expect(formatSignedSeconds(-0.0044)).toBe('-0.004 s');
  });
});

describe('wrap', () => {
  it('never returns the period for tiny negative inputs', () => {
    expect(wrap(-1e-17, 1.7)).toBe(0);
    expect(wrap(-3.5e-18, 1.7) < 1.7).toBe(true);
    expect(wrap(-0, 2) === 0).toBe(true);
  });
  it('keeps the offset in [0, barLength) after three Earlier nudges', () => {
    let t = { bpm: 140, offset: 0.03 };
    for (let i = 0; i < 3; i++) t = nudgeOffset(t, -0.01);
    expect(t.offset).toBeGreaterThanOrEqual(0);
    expect(t.offset).toBeLessThan(barLength(140));
    expect(barIndexAt(t, t.offset + barLength(140))).toBe(2);
    expect(barIndexAt(t, t.offset)).toBe(1);
  });
});
