import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import { backgroundAt, buildCutPlan, cutIndexAt, cutMarkerTimes, cutTimes, upcomingBackground, EMPTY_PLAN } from '../src/cuts/schedule';
import { createPlanner, summarizePlan, usablePool } from '../src/cuts/plan';
import { buildDirectionClock } from '../src/direction/clock';
import type { AnalysisResult } from '../src/analysis/types';
import type { Marker } from '../src/model/markers';

const on = { ...defaultProject.cuts, enabled: true, minGap: 0.2 };
const t120 = { bpm: 120, offset: 0 }; // beat 0.5 s, bar 2 s
const analysis = (kick: number[], snare: number[] = []) => ({
  hits: { kick: kick.map((t) => ({ t, strength: 1 })), snare: snare.map((t) => ({ t, strength: 1 })), hat: [] },
}) as unknown as AnalysisResult;
const close = (a: number[], b: number[]) => { expect(a).toHaveLength(b.length); a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 6)); };

describe('cutTimes', () => {
  it('is empty when cuts are off', () => expect(cutTimes({ ...on, enabled: false }, null, t120, 0, 10)).toEqual([]));
  it('bar cuts follow the grid offset and exclude the window edges', () => {
    close(cutTimes({ ...on, every: 'bar' }, null, { bpm: 120, offset: 0.5 }, 0, 10), [0.5, 2.5, 4.5, 6.5, 8.5]);
    close(cutTimes({ ...on, every: 'bar' }, null, t120, 0, 10), [2, 4, 6, 8]);
  });
  it('beat, 2 beats, 2 bars', () => {
    close(cutTimes({ ...on, every: 'beat' }, null, t120, 0, 2), [0.5, 1, 1.5]);
    close(cutTimes({ ...on, every: '2beats' }, null, t120, 0, 3), [1, 2]);
    close(cutTimes({ ...on, every: '2bars' }, null, t120, 0, 10), [4, 8]);
  });
  it('the minimum gap drops cuts that are too close, greedily', () => {
    close(cutTimes({ ...on, every: 'beat', minGap: 1 }, null, t120, 0, 2), [1]);
    close(cutTimes({ ...on, every: 'bar', minGap: 3 }, null, t120, 0, 10), [4, 8]);
  });
  it('drum cuts use hits of that lane', () => {
    const a = analysis([0, 0.4, 1.2, 1.3, 3], [0.7, 2.5]);
    close(cutTimes({ ...on, every: 'kick', minGap: 1 }, a, null, 0, 10), [1.2, 3]);
    close(cutTimes({ ...on, every: 'snare', minGap: 0.5 }, a, null, 0, 10), [0.7, 2.5]);
  });
  it('is empty for a non-positive or non-finite tempo instead of looping forever', () => {
    for (const bpm of [0, -120, NaN, Infinity]) expect(cutTimes({ ...on, every: 'bar' }, null, { bpm, offset: 0 }, 0, 10)).toEqual([]);
  });
  it('drops a grid cut that rounds just below the clip end', () => {
    const times = cutTimes({ ...on, every: 'bar', minGap: 0.2 }, null, t120, 0, 4 - 1e-12);
    close(times, [2]);
  });
  it('is empty when the needed input is missing', () => {
    expect(cutTimes({ ...on, every: 'bar' }, null, null, 0, 10)).toEqual([]);
    expect(cutTimes({ ...on, every: 'kick' }, null, t120, 0, 10)).toEqual([]);
  });
});

describe('cutIndexAt', () => {
  it('counts cuts at or before t', () => {
    expect(cutIndexAt([1, 2, 3], 0.5)).toBe(0);
    expect(cutIndexAt([1, 2, 3], 1)).toBe(1);
    expect(cutIndexAt([1, 2, 3], 2.5)).toBe(2);
    expect(cutIndexAt([1, 2, 3], 9)).toBe(3);
    expect(cutIndexAt([], 9)).toBe(0);
  });
  it('tolerates float rounding just below an exact cut time', () => {
    expect(cutIndexAt([2], 2 - 1e-12)).toBe(1);
    expect(cutIndexAt([2], 1.9)).toBe(0);
  });
});

describe('buildCutPlan', () => {
  const four = { ...on, every: 'bar' as const };
  it('sequence cycles the pool', () => {
    const p = buildCutPlan(four, ['a', 'b', 'c'], null, { bpm: 120, offset: 0 }, 0, 10); // cuts at 2,4,6,8
    expect(p.ids).toEqual(['a', 'b', 'c', 'a', 'b']);
    expect(p.ids).toHaveLength(p.times.length + 1);
  });
  it('is empty for a pool under two clips or with cuts off', () => {
    expect(buildCutPlan(four, ['a'], null, t120, 0, 10)).toEqual(EMPTY_PLAN);
    expect(buildCutPlan({ ...four, enabled: false }, ['a', 'b'], null, t120, 0, 10)).toEqual(EMPTY_PLAN);
  });
  it('shuffle is deterministic per seed, uses each clip once per lap and never repeats back to back', () => {
    const pool = ['a', 'b', 'c', 'd'];
    const cuts = { ...on, every: 'beat' as const, order: 'shuffle' as const, seed: 3 };
    const p1 = buildCutPlan(cuts, pool, null, t120, 0, 20), p2 = buildCutPlan(cuts, pool, null, t120, 0, 20);
    expect(p1).toEqual(p2);
    for (let lap = 0; lap + 4 <= p1.ids.length; lap += 4) expect([...p1.ids.slice(lap, lap + 4)].sort()).toEqual(pool);
    for (let i = 0; i + 1 < p1.ids.length; i++) expect(p1.ids[i]).not.toBe(p1.ids[i + 1]);
  });
  it('a different seed gives a different order', () => {
    const pool = ['a', 'b', 'c', 'd', 'e', 'f'];
    const mk = (seed: number) => buildCutPlan({ ...on, every: 'beat', order: 'shuffle', seed }, pool, null, t120, 0, 20).ids.join('');
    expect(new Set([mk(1), mk(2), mk(3), mk(4)]).size).toBeGreaterThan(1);
  });
  it('two-clip shuffle also never repeats back to back', () => {
    const p = buildCutPlan({ ...on, every: 'beat', order: 'shuffle', seed: 5 }, ['a', 'b'], null, t120, 0, 20);
    for (let i = 0; i + 1 < p.ids.length; i++) expect(p.ids[i]).not.toBe(p.ids[i + 1]);
  });
});

describe('backgroundAt', () => {
  const plan = { times: [2, 4], ids: ['a', 'b', 'c'] };
  const f = (t: number, clipStart = 1) => ({ t, clipStart, clipT: t - clipStart });
  it('falls back for an empty plan', () => {
    expect(backgroundAt(EMPTY_PLAN, 'fb', 'running', f(5))).toEqual({ mediaId: 'fb', layerTime: 4 });
    expect(backgroundAt(EMPTY_PLAN, null, 'restart', f(5)).mediaId).toBeNull();
  });
  it('running uses the song clock, restart the time since the cut', () => {
    expect(backgroundAt(plan, null, 'running', f(3))).toEqual({ mediaId: 'b', layerTime: 2 });
    expect(backgroundAt(plan, null, 'restart', f(3))).toEqual({ mediaId: 'b', layerTime: 1 });
    expect(backgroundAt(plan, null, 'restart', f(1.5))).toEqual({ mediaId: 'a', layerTime: 0.5 });
    expect(backgroundAt(plan, null, 'restart', f(9))).toEqual({ mediaId: 'c', layerTime: 5 });
  });
  it('is the same in any evaluation order', () => {
    const a = backgroundAt(plan, null, 'restart', f(3));
    backgroundAt(plan, null, 'restart', f(9)); backgroundAt(plan, null, 'restart', f(0));
    expect(backgroundAt(plan, null, 'restart', f(3))).toEqual(a);
  });
});

describe('export-style sampling', () => {
  it('shows the post-cut clip on the exact cut frame', () => {
    // offset 0.1 s and clip start 0.7 s put every bar cut exactly on a 30 fps frame (0.123 would never land on one).
    const tempo = { bpm: 120, offset: 0.1 };
    const clipStart = 0.7, dur = 30, fps = 30;
    const plan = buildCutPlan({ ...on, every: 'bar' }, ['a', 'b', 'c'], null, tempo, clipStart, clipStart + dur);
    expect(plan.times.length).toBeGreaterThan(5);
    let checked = 0;
    for (let i = 0; i < dur * fps; i++) {
      const t = clipStart + i / fps;
      const k = plan.times.findIndex((c) => Math.abs(c - t) < 1e-9);
      if (k < 0) continue;
      checked++;
      const bg = backgroundAt(plan, null, 'restart', { t, clipStart, clipT: i / fps });
      expect(bg.mediaId).toBe(plan.ids[k + 1]);
      expect(bg.layerTime).toBeGreaterThanOrEqual(0);
    }
    expect(checked).toBeGreaterThan(0);
  });
  it('upcomingBackground treats a tolerance-equal cut as already passed', () => {
    const plan = { times: [2, 4], ids: ['a', 'b', 'c'] };
    expect(upcomingBackground(plan, 'running', { t: 2 - 1e-12, clipStart: 1, clipT: 1 }, 0.5)).toBeNull();
    expect(upcomingBackground(plan, 'running', { t: 3.8, clipStart: 1, clipT: 2.8 }, 0.5)).toEqual({ mediaId: 'c', layerTime: 3 });
  });
});

describe('upcomingBackground', () => {
  const plan = { times: [2, 4], ids: ['a', 'b', 'c'] };
  const f = (t: number) => ({ t, clipStart: 1, clipT: t - 1 });
  it('reports the next clip only inside the lookahead', () => {
    expect(upcomingBackground(plan, 'running', f(1.7), 0.5)).toEqual({ mediaId: 'b', layerTime: 1 });
    expect(upcomingBackground(plan, 'restart', f(1.7), 0.5)).toEqual({ mediaId: 'b', layerTime: 0 });
    expect(upcomingBackground(plan, 'running', f(1.0), 0.5)).toBeNull();
    expect(upcomingBackground(plan, 'running', f(4.5), 0.5)).toBeNull();
  });
});

describe('plan helpers', () => {
  const media = [{ id: 'a' }, { id: 'b' }];
  it('usablePool drops missing media and keeps order', () => {
    expect(usablePool({ ...on, pool: ['b', 'zz', 'a'] }, media)).toEqual(['b', 'a']);
  });
  it('the planner memoises on its inputs', () => {
    const plan = createPlanner();
    const cuts = { ...on, every: 'bar' as const, pool: ['a', 'b'] };
    const p1 = plan(cuts, media, null, t120, 0, 10);
    expect(plan(cuts, media, null, t120, 0, 10)).toBe(p1);
    expect(plan({ ...cuts, every: 'beat' }, media, null, t120, 0, 10)).not.toBe(p1);
  });
  it('the planner returns the empty plan at once when cuts are off', () => {
    expect(createPlanner()({ ...on, enabled: false, pool: ['a', 'b'] }, media, null, t120, 0, 10)).toBe(EMPTY_PLAN);
  });
  it('summarizePlan', () => {
    expect(summarizePlan(EMPTY_PLAN, 3, 30)).toBe('No cuts');
    expect(summarizePlan({ times: [2, 4, 6], ids: ['a', 'b', 'c', 'a'] }, 3, 8)).toBe('3 clips, a cut about every 2.0 s');
    expect(summarizePlan({ times: [2], ids: ['a', 'b'] }, 1, 4)).toBe('1 clip, a cut about every 2.0 s');
  });
});

describe('backgroundAt with a direction clock', () => {
  const plan = { times: [2, 4], ids: ['a', 'b', 'c'] };
  const f = (t: number) => ({ t, clipStart: 1, clipT: t - 1 });
  const clock = buildDirectionClock([3], 1); // forward from 1, reverse from 3
  it('keep running uses the signed position', () => {
    expect(backgroundAt(plan, null, 'running', f(2.5), clock)).toEqual({ mediaId: 'b', layerTime: 1.5 });
    expect(backgroundAt(plan, null, 'running', f(4), clock)).toEqual({ mediaId: 'c', layerTime: 1 });
  });
  it('restart is the signed time since the cut and can be negative', () => {
    expect(backgroundAt(plan, null, 'restart', f(2.5), clock)).toEqual({ mediaId: 'b', layerTime: 0.5 });
    expect(backgroundAt(plan, null, 'restart', f(4.5), clock)).toEqual({ mediaId: 'c', layerTime: -0.5 });
  });
  it('the fallback background follows the clock too', () => {
    expect(backgroundAt(EMPTY_PLAN, 'fb', 'running', f(4), clock)).toEqual({ mediaId: 'fb', layerTime: 1 });
  });
  it('without a clock nothing changes', () => {
    expect(backgroundAt(plan, null, 'running', f(2.5))).toEqual({ mediaId: 'b', layerTime: 1.5 });
  });
  it('upcomingBackground uses the position at the cut', () => {
    expect(upcomingBackground(plan, 'running', f(1.8), 0.5, clock)).toEqual({ mediaId: 'b', layerTime: 1 });
    expect(upcomingBackground(plan, 'restart', f(1.8), 0.5, clock)).toEqual({ mediaId: 'b', layerTime: 0 });
  });
});

describe('marker cuts', () => {
  const cut = (id: string, t: number): Marker => ({ id, kind: 'point', t, action: 'cut' });
  const flash: Marker = { id: 'f', kind: 'point', t: 2, action: 'flash' };
  it('the Markers trigger cuts at Cut markers inside the window, spaced by the minimum gap', () => {
    close(cutTimes({ ...on, every: 'marker', minGap: 0.2 }, null, null, 0, 10, [cut('a', 1), cut('b', 1.1), flash, cut('c', 3), cut('d', 12)]), [1, 3]);
    expect(cutTimes({ ...on, every: 'marker' }, null, t120, 0, 10, [])).toEqual([]);
    expect(cutTimes({ ...on, every: 'marker', enabled: false }, null, t120, 0, 10, [cut('a', 1)])).toEqual([]);
  });
  it('Cut markers force cuts on top of another trigger, which yields within the minimum gap', () => {
    close(cutTimes({ ...on, every: 'bar', minGap: 1 }, null, t120, 0, 10, [cut('a', 3)]), [2, 3, 4, 6, 8]);
    close(cutTimes({ ...on, every: 'bar', minGap: 1.5 }, null, t120, 0, 10, [cut('a', 3)]), [3, 6, 8]);
    expect(cutTimes({ ...on, every: 'bar' }, null, t120, 0, 10, [flash])).toEqual(cutTimes({ ...on, every: 'bar' }, null, t120, 0, 10));
  });
  it('cutMarkerTimes keeps only Cut markers strictly inside the window', () => {
    expect(cutMarkerTimes([cut('a', 0), cut('b', 4), flash, cut('c', 10)], 0, 10)).toEqual([4]);
  });
  it('the plan and the planner include marker cuts and follow marker edits', () => {
    const cuts = { ...on, every: 'marker' as const, pool: ['a', 'b'] };
    const ms = [cut('x', 2), cut('y', 5)];
    expect(buildCutPlan(cuts, ['a', 'b'], null, null, 0, 10, ms)).toEqual({ times: [2, 5], ids: ['a', 'b', 'a'] });
    const plan = createPlanner();
    const media = [{ id: 'a' }, { id: 'b' }];
    const p1 = plan(cuts, media, null, null, 0, 10, ms);
    expect(plan(cuts, media, null, null, 0, 10, ms)).toBe(p1);
    expect(plan(cuts, media, null, null, 0, 10, [cut('x', 2)])).not.toBe(p1);
  });
});
