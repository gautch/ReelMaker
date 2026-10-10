import { describe, it, expect } from 'vitest';
import { orderSamples } from '../src/media/fastDecode';
import {
  evictions, FORWARD_REACH, keepOutput, keyframeAtOrBefore, LOOKAHEAD, movesBackwards, planRequest, windowLimits, type SlotState,
} from '../src/media/decodePlan';

function makeIx(order: number[], keys: number[], fps = 30) {
  return orderSamples(order.map((k, d) => ({ pts: k / fps, dts: d / fps, duration: 1 / fps, offset: d * 100, size: 100, key: keys.includes(k) })));
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const linear = (n: number, keyEvery: number) => makeIx(range(n), range(n).filter((i) => i % keyEvery === 0));
const LIN = linear(90, 30);
// Decode order with B-frames; keyframes at presentation frames 0 and 7 (decode positions 0 and 7).
const BF = makeIx([0, 3, 1, 2, 6, 4, 5, 7, 10, 8, 9, 11], [0, 7]);
const st = (o: Partial<SlotState> = {}): SlotState => ({ cached: new Set(), inFlight: new Set(), next: null, lastTarget: null, reversing: false, ...o });
const L10 = { maxFrames: 10 };

describe('windowLimits', () => {
  it('bounds the window by frames and bytes', () => {
    expect(windowLimits(640, 360).maxFrames).toBe(48);
    expect(windowLimits(1920, 1080).maxFrames).toBe(43);
    expect(windowLimits(3840, 2160).maxFrames).toBe(10);
    expect(windowLimits(16000, 9000).maxFrames).toBe(4);
  });
});

describe('keyframeAtOrBefore', () => {
  it('finds the keyframe at or before a decode position', () => {
    expect(keyframeAtOrBefore(LIN, 45)).toBe(30);
    expect(keyframeAtOrBefore(LIN, 30)).toBe(30);
    expect(keyframeAtOrBefore(LIN, 29)).toBe(0);
    expect(keyframeAtOrBefore(BF, 6)).toBe(0);
    expect(keyframeAtOrBefore(BF, 9)).toBe(7);
  });
});

describe('planRequest', () => {
  it('a fresh decoder jumps to the keyframe', () => {
    expect(planRequest(LIN, st(), 0, L10)).toEqual({ kind: 'jump', from: 0, keepFrom: 0, keepTo: 9, feedTo: LOOKAHEAD });
    expect(planRequest(LIN, st(), 45, L10)).toEqual({ kind: 'jump', from: 30, keepFrom: 45, keepTo: 54, feedTo: 45 + LOOKAHEAD });
  });
  it('a cached frame is a hit and moves the window', () => {
    expect(planRequest(LIN, st({ cached: new Set([5, 6]), lastTarget: 5, next: 14 }), 6, L10)).toEqual({ kind: 'hit', keepFrom: 6, keepTo: 15 });
    expect(planRequest(LIN, st({ cached: new Set([50, 51, 52]), lastTarget: 52 }), 51, L10)).toEqual({ kind: 'hit', keepFrom: 42, keepTo: 51 });
    expect(planRequest(LIN, st({ cached: new Set([89]), lastTarget: 88 }), 89, L10)).toEqual({ kind: 'hit', keepFrom: 89, keepTo: 89 });
  });
  it('keeps decoding forward when that is no more work than a jump', () => {
    expect(planRequest(LIN, st({ next: 7, lastTarget: 6 }), 7, L10).kind).toBe('forward');
    expect(planRequest(LIN, st({ next: 7, lastTarget: 6 }), 12, L10)).toEqual({ kind: 'forward', keepFrom: 12, keepTo: 21, feedTo: 20 });
    expect(planRequest(LIN, st({ next: 28, lastTarget: 27 }), 28 + FORWARD_REACH, L10).kind).toBe('forward');
    expect(planRequest(LIN, st({ inFlight: new Set([40]), next: 41, lastTarget: 39 }), 40, L10).kind).toBe('forward');
  });
  it('jumps when a keyframe lies between the feed point and a far target, or the frame was lost', () => {
    expect(planRequest(LIN, st({ next: 7, lastTarget: 6 }), 45, L10)).toMatchObject({ kind: 'jump', from: 30 });
    expect(planRequest(LIN, st({ next: 41, lastTarget: 34 }), 35, L10)).toMatchObject({ kind: 'jump', from: 30 });
    expect(planRequest(LIN, st({ next: null, lastTarget: 9 }), 10, L10)).toMatchObject({ kind: 'jump', from: 0 });
  });
  it('going backwards decodes a block ending at the target, bounded by the window and 2 s', () => {
    expect(planRequest(LIN, st({ lastTarget: 60, next: 61 }), 59, L10)).toEqual({ kind: 'reverse', from: 30, keepFrom: 50, keepTo: 59, feedTo: 59 });
    expect(planRequest(LIN, st({ lastTarget: 81 }), 80, { maxFrames: 100 })).toEqual({ kind: 'reverse', from: 0, keepFrom: 20, keepTo: 80, feedTo: 80 });
    expect(planRequest(LIN, st({ lastTarget: 6 }), 5, L10)).toEqual({ kind: 'reverse', from: 0, keepFrom: 0, keepTo: 5, feedTo: 5 });
  });
  it('reverse blocks with B-frames feed every decode position the block needs', () => {
    // block frames 8, 9, 10 sit at decode positions 9, 10, 8
    expect(planRequest(BF, st({ lastTarget: 11 }), 10, { maxFrames: 3 })).toEqual({ kind: 'reverse', from: 7, keepFrom: 8, keepTo: 10, feedTo: 10 });
    // frame 2 sits at decode position 3
    expect(planRequest(BF, st(), 2, L10)).toEqual({ kind: 'jump', from: 0, keepFrom: 2, keepTo: 11, feedTo: 11 });
  });
});

describe('evictions and keepOutput', () => {
  it('closes frames outside the keep range, then the farthest from the target', () => {
    expect(evictions(range(13).slice(1), 5, 14, 5, 6)).toEqual([1, 2, 3, 4, 11, 12]);
    expect(evictions([20, 21, 22, 23, 24, 25, 26, 27, 28, 29], 15, 25, 25, 10)).toEqual([26, 27, 28, 29]);
    expect(evictions([3, 4], 0, 9, 3, 10)).toEqual([]);
  });
  it('keeps an output only inside the range, once, below the cap', () => {
    expect(keepOutput(5, 0, 9, 3, false, 10)).toBe(true);
    expect(keepOutput(10, 0, 9, 3, false, 10)).toBe(false);
    expect(keepOutput(5, 0, 9, 3, true, 10)).toBe(false);
    expect(keepOutput(5, 0, 9, 10, false, 10)).toBe(false);
  });
});
describe('reverse direction and loop restarts', () => {
  it('a repeated request during reverse playback keeps the reverse block', () => {
    const first = planRequest(LIN, st({ lastTarget: 60, next: 61 }), 59, L10);
    expect(first).toEqual({ kind: 'reverse', from: 30, keepFrom: 50, keepTo: 59, feedTo: 59 });
    const cached = new Set(range(10).map((i) => 50 + i));
    const rev = movesBackwards(st({ lastTarget: 60 }), 59, L10.maxFrames);
    expect(rev).toBe(true);
    const again = planRequest(LIN, st({ cached, lastTarget: 59, reversing: rev }), 59, L10);
    expect(again).toEqual({ kind: 'hit', keepFrom: 50, keepTo: 59 });
    expect(evictions(cached, again.keepFrom, again.keepTo, 59, L10.maxFrames)).toEqual([]);
    expect(movesBackwards(st({ lastTarget: 59, reversing: rev }), 59, L10.maxFrames)).toBe(true);
    const next = planRequest(LIN, st({ cached, lastTarget: 59, reversing: true }), 58, L10);
    expect(next).toEqual({ kind: 'hit', keepFrom: 49, keepTo: 58 });
    expect(evictions(cached, next.keepFrom, next.keepTo, 58, L10.maxFrames)).toEqual([59]);
  });
  it('a repeated request while playing forward stays forward', () => {
    expect(movesBackwards(st({ lastTarget: 59, reversing: false }), 59, 10)).toBe(false);
    expect(planRequest(LIN, st({ cached: new Set([59]), lastTarget: 59 }), 59, L10)).toEqual({ kind: 'hit', keepFrom: 59, keepTo: 68 });
  });
  it('reverse steps of up to the window stay reverse', () => {
    let cached = new Set<number>();
    let lastTarget = 60;
    let reversing = false;
    for (const t of [59, 58, 57, 56]) {
      const p = planRequest(LIN, st({ cached, lastTarget, reversing }), t, L10);
      expect(p.kind === 'reverse' || p.kind === 'hit').toBe(true);
      if (p.kind === 'reverse') cached = new Set(range(p.keepTo - p.keepFrom + 1).map((i) => p.keepFrom + i));
      reversing = movesBackwards(st({ lastTarget, reversing }), t, L10.maxFrames);
      expect(reversing).toBe(true);
      lastTarget = t;
    }
    expect(planRequest(LIN, st({ lastTarget: 60 }), 50, L10)).toMatchObject({ kind: 'reverse', keepFrom: 41, keepTo: 50 });
  });
  it('a backwards move of more than the window (a loop restart) is a jump', () => {
    expect(movesBackwards(st({ lastTarget: 89 }), 45, 10)).toBe(false);
    expect(planRequest(LIN, st({ lastTarget: 89, next: 90 }), 45, L10)).toEqual({ kind: 'jump', from: 30, keepFrom: 45, keepTo: 54, feedTo: 53 });
    expect(planRequest(LIN, st({ lastTarget: 60, reversing: true }), 49, L10)).toMatchObject({ kind: 'jump', from: 30, keepFrom: 49, keepTo: 58 });
    expect(planRequest(LIN, st({ lastTarget: 89 }), 0, L10)).toMatchObject({ kind: 'jump', from: 0, keepFrom: 0, keepTo: 9 });
  });
  it('reverse playback resumes after a jump', () => {
    const cached = new Set(range(9).map((i) => 45 + i));
    expect(planRequest(LIN, st({ cached, lastTarget: 45, next: 54 }), 44, L10)).toEqual({ kind: 'reverse', from: 30, keepFrom: 35, keepTo: 44, feedTo: 44 });
    expect(planRequest(LIN, st({ lastTarget: 0, next: 9 }), 89, L10)).toMatchObject({ kind: 'jump', from: 60 });
    expect(planRequest(LIN, st({ cached: new Set([89]), lastTarget: 89, next: 69 }), 88, L10)).toEqual({ kind: 'reverse', from: 60, keepFrom: 79, keepTo: 88, feedTo: 88 });
  });
});
