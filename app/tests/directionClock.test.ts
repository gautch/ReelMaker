import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import { buildDirectionClock, createClockPlanner, directionAt, flipTimes, positionAt, reverseSpans, summarizeFlips } from '../src/direction/clock';
import { triggerTimes } from '../src/cuts/schedule';
import type { AnalysisResult } from '../src/analysis/types';

const t120 = { bpm: 120, offset: 0 }; // beat 0.5 s, bar 2 s
const on = { ...defaultProject.direction, enabled: true, minGap: 0.2 };

describe('triggerTimes', () => {
  it('is the shared trigger rule', () => {
    expect(triggerTimes('bar', 0.2, null, t120, 0, 10)).toEqual([2, 4, 6, 8]);
    expect(triggerTimes('bar', 3, null, t120, 0, 10)).toEqual([4, 8]);
    expect(triggerTimes('bar', 0.2, null, null, 0, 10)).toEqual([]);
    expect(triggerTimes('bar', 0.2, null, { bpm: 0, offset: 0 }, 0, 10)).toEqual([]);
  });
});

describe('flipTimes', () => {
  it('is empty when Direction is off and follows the trigger when on', () => {
    expect(flipTimes({ ...on, enabled: false }, null, t120, 0, 10)).toEqual([]);
    expect(flipTimes({ ...on, every: 'bar' }, null, t120, 0, 10)).toEqual([2, 4, 6, 8]);
  });
  it('drum triggers need analysis', () => {
    const a = { hits: { kick: [{ t: 1.2, strength: 1 }, { t: 3, strength: 1 }], snare: [], hat: [] } } as unknown as AnalysisResult;
    expect(flipTimes({ ...on, every: 'kick', minGap: 1 }, a, null, 0, 10)).toEqual([1.2, 3]);
    expect(flipTimes({ ...on, every: 'kick' }, null, null, 0, 10)).toEqual([]);
  });
});

describe('positionAt / directionAt', () => {
  const c = buildDirectionClock([2, 4], 0);
  it('moves forward, then back, then forward again', () => {
    expect(positionAt(c, 0)).toBe(0);
    expect(positionAt(c, 1)).toBe(1);
    expect(positionAt(c, 2)).toBe(2);
    expect(positionAt(c, 3)).toBe(1);
    expect(positionAt(c, 4)).toBe(0);
    expect(positionAt(c, 5)).toBe(1);
    expect(directionAt(c, 1)).toBe(1);
    expect(directionAt(c, 3)).toBe(-1);
    expect(directionAt(c, 5)).toBe(1);
  });
  it('can go negative when reversing longer than it went forward', () => {
    const d = buildDirectionClock([1], 0);
    expect(positionAt(d, 3)).toBe(-1);
  });
  it('counts from the clip start and equals t - clipStart with no flips', () => {
    expect(positionAt(buildDirectionClock([], 1), 4)).toBe(3);
    expect(positionAt(buildDirectionClock([3], 1), 4)).toBe(1); // 2 forward, then 1 back
  });
  it('a flip lands on the frame that contains it (tolerance)', () => {
    const e = buildDirectionClock([2], 0);
    expect(directionAt(e, 2 - 1e-12)).toBe(-1);
    expect(directionAt(e, 1.9)).toBe(1);
    expect(directionAt(e, 2 - 5e-7)).toBe(-1);
    expect(directionAt(e, 2 - 2e-6)).toBe(1);
  });
  it('is the same in any evaluation order', () => {
    const a = positionAt(c, 3.3);
    positionAt(c, 9); positionAt(c, 0.1);
    expect(positionAt(c, 3.3)).toBe(a);
  });
  it('export-style frames: a flip on an exact 30 fps frame is in effect on that frame', () => {
    const flips = flipTimes({ ...on, every: 'bar' }, null, { bpm: 120, offset: 0.1 }, 0.7, 30.7);
    const clock = buildDirectionClock(flips, 0.7);
    let checked = 0;
    for (let i = 0; i < 30 * 30; i++) {
      const t = 0.7 + i / 30;
      const k = flips.findIndex((f) => Math.abs(f - t) < 1e-9);
      if (k >= 0) { expect(directionAt(clock, t)).toBe(k % 2 === 0 ? -1 : 1); checked++; }
    }
    expect(checked).toBeGreaterThan(5);
  });
});

describe('reverseSpans / summarizeFlips', () => {
  it('lists the reversed stretches', () => {
    expect(reverseSpans([2, 4, 6], 10)).toEqual([[2, 4], [6, 10]]);
    expect(reverseSpans([2, 4], 10)).toEqual([[2, 4]]);
    expect(reverseSpans([], 10)).toEqual([]);
  });
  it('summarises', () => {
    expect(summarizeFlips([], 30)).toBe('No flips');
    expect(summarizeFlips([2, 4, 6], 8)).toBe('a flip about every 2.0 s');
  });
});

describe('clock planner', () => {
  it('memoises on its inputs and returns null when there are no flips', () => {
    const plan = createClockPlanner();
    const d = { ...on, every: 'bar' as const };
    const c1 = plan(d, null, t120, 0, 10);
    expect(c1).not.toBeNull();
    expect(plan(d, null, t120, 0, 10)).toBe(c1);
    expect(plan({ ...d, every: 'beat' }, null, t120, 0, 10)).not.toBe(c1);
    expect(plan({ ...d, enabled: false }, null, t120, 0, 10)).toBeNull();
  });
});
