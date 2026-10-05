import { describe, it, expect } from 'vitest';
import { loopLayers } from '../src/media/loop';
import { buildDirectionClock, positionAt } from '../src/direction/clock';
import { triggerTimes, backgroundAt } from '../src/cuts/schedule';

describe('loopLayers', () => {
  it('plays straight through the first cycle', () => {
    expect(loopLayers(5, 10, 2)).toEqual([{ time: 5, alpha: 1, slot: 0 }]);
  });
  it('crossfades the tail of the previous cycle into the head of the next', () => {
    // period = 8; t = 9 is 1s into cycle 1, so cycle 0 is at 9s and fading out
    expect(loopLayers(9, 10, 2)).toEqual([
      { time: 9, alpha: 1, slot: 0 },
      { time: 1, alpha: 0.5, slot: 1 },
    ]);
  });
  it('is a single layer between crossfades and alternates slots', () => {
    expect(loopLayers(12, 10, 2)).toEqual([{ time: 4, alpha: 1, slot: 1 }]);
    expect(loopLayers(20, 10, 2)).toEqual([{ time: 4, alpha: 1, slot: 0 }]);
  });
  it('time never exceeds the loop length', () => {
    for (let t = 0; t < 100; t += 0.37) for (const l of loopLayers(t, 10, 2)) expect(l.time).toBeLessThanOrEqual(10 + 1e-9);
  });
  it('falls back to a hard loop for short clips or zero fade', () => {
    expect(loopLayers(25, 10, 0)).toEqual([{ time: 5, alpha: 1, slot: 0 }]);
    expect(loopLayers(7, 3, 2)).toEqual([{ time: 1, alpha: 1, slot: 0 }]);
  });
});

describe('loopLayers with negative positions', () => {
  // length 10, fade 2 -> period 8
  it('stays a hard start at position 0 and for small positive values', () => {
    expect(loopLayers(0, 10, 2)).toEqual([{ time: 0, alpha: 1, slot: 0 }]);
  });
  it('blends the frozen head with the tail when crossing position 0 backwards', () => {
    expect(loopLayers(-1, 10, 2)).toEqual([{ time: 0, alpha: 1, slot: 0 }, { time: 7, alpha: 0.5, slot: 1 }]);
  });
  it('is continuous across position 0 and at -fade', () => {
    const a = loopLayers(-1e-5, 10, 2), z = loopLayers(0, 10, 2);
    expect(a[0].time).toBe(0);
    expect(a[1].alpha).toBeCloseTo(0, 4);
    expect(z).toEqual([{ time: 0, alpha: 1, slot: 0 }]);
    const m = loopLayers(-2 + 1e-9, 10, 2), e = loopLayers(-2, 10, 2);
    expect(m[1].alpha).toBeCloseTo(1, 6);
    expect(m[1].time).toBeCloseTo(e[0].time, 6);
  });
  it('snaps flip-tolerance noise just below 0 to the head', () => {
    expect(loopLayers(-1e-14, 10, 2)).toEqual(loopLayers(0, 10, 2));
  });
  it('treats an infinite length as a single layer that never goes negative', () => {
    expect(loopLayers(5, Infinity, 2)).toEqual([{ time: 5, alpha: 1, slot: 0 }]);
    expect(loopLayers(-3, Infinity, 2)).toEqual([{ time: 0, alpha: 1, slot: 0 }]);
  });
  it('crossfades at the wrap going backwards, mirrored from the forward case', () => {
    expect(loopLayers(-7.5, 10, 2)).toEqual([
      { time: 8.5, alpha: 1, slot: 0 },
      { time: 0.5, alpha: 0.25, slot: 1 },
    ]);
  });
  it('is continuous across a negative cycle boundary', () => {
    const a = loopLayers(-8 + 1e-9, 10, 2), b = loopLayers(-8 - 1e-9, 10, 2);
    expect(a[0].time).toBeCloseTo(8, 6);     // old cycle tail
    expect(b[0].time).toBeCloseTo(8, 6);     // same frame, single layer just before the boundary
  });
  it('short clips hard-loop with a non-negative time for negative positions', () => {
    expect(loopLayers(-1, 3, 2)).toEqual([{ time: 2, alpha: 1, slot: 0 }]);
  });
});

describe('exact export frames at position 0', () => {
  const flips = triggerTimes('bar', 0.2, null, { bpm: 120, offset: 0.237 }, 16.237, 46.237);
  const clock = buildDirectionClock(flips, 16.237);
  it('never shows the end of the video on a frame at position 0', () => {
    let hit = 0;
    for (let i = 0; i < 30 * 30; i++) {
      const t = 16.237 + i / 30;
      const p = positionAt(clock, t);
      const first = loopLayers(p, 10, 0.5)[0];
      if (Math.abs(p) < 1e-6) { hit++; expect(first.time).toBeLessThanOrEqual(1); }
    }
    expect(hit).toBeGreaterThan(0);
  });
  it('backgroundAt never returns a tiny negative layerTime on cut frames', () => {
    const times = flips.slice();
    const plan = { times, ids: times.map((_, i) => 'm' + i).concat('mx') };
    for (let i = 0; i < 30 * 30; i++) {
      const t = 16.237 + i / 30;
      const lt = backgroundAt(plan, null, 'restart', { t, clipStart: 16.237, clipT: t - 16.237 }, clock).layerTime;
      if (Math.abs(lt) < 1e-6) expect(loopLayers(lt, 10, 0.5)[0].time).toBeLessThanOrEqual(1);
    }
  });
});
