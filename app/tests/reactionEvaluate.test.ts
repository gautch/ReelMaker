import { describe, it, expect } from 'vitest';
import { mappingValue, shape } from '../src/reaction/mapping';
import { DIAL_LIMIT, DIAL_SCALE, ZERO_MODULATION, reactionAt } from '../src/reaction/evaluate';
import { presetReaction } from '../src/model/reactionPresets';
import type { Mapping, Reaction } from '../src/model/types';
import type { AnalysisResult } from '../src/analysis/types';

const base: Mapping = { id: 'a', dial: 'zoom', source: 'kick', amount: 1, curve: 'linear', attack: 0, release: 0, threshold: 0, invert: false };
const analysis = {
  hits: { kick: [{ t: 1, strength: 1 }, { t: 2, strength: 1 }, { t: 2.1, strength: 1 }, { t: 3, strength: 1 }], snare: [], hat: [] },
  energy: { rate: 10, t0: 0, low: new Float32Array(100).fill(0.5), mid: new Float32Array(100), high: new Float32Array(100) },
} as unknown as AnalysisResult;
const tempo = { bpm: 120, offset: 0 }; // bar = 2 s

describe('shape', () => {
  it('applies amount, invert, threshold and curves', () => {
    expect(shape({ ...base, amount: 0.5 }, 1)).toBeCloseTo(0.5, 10);
    expect(shape({ ...base, invert: true }, 0.25)).toBeCloseTo(0.75, 10);
    expect(shape({ ...base, threshold: 0.5 }, 0.5)).toBe(0);
    expect(shape({ ...base, threshold: 0.5 }, 1)).toBeCloseTo(1, 10);
    expect(shape({ ...base, curve: 'exp' }, 0.5)).toBeCloseTo(0.25, 10);
    expect(shape({ ...base, curve: 'ease' }, 0.5)).toBeCloseTo(0.5, 10);
  });
  it('clamps raw input to 0..1', () => {
    expect(shape(base, 5)).toBe(1); expect(shape(base, -2)).toBe(0);
  });
});

describe('mappingValue', () => {
  it('without smoothing equals shape of the sample', () => {
    expect(mappingValue(base, () => 0.4, 3)).toBeCloseTo(0.4, 10);
  });
  it('release smooths a falling signal and is order independent', () => {
    const step = (t: number) => (t < 1 ? 1 : 0);
    const m = { ...base, release: 0.2 };
    const a = mappingValue(m, step, 1.1);
    expect(a).toBeGreaterThan(0.1); expect(a).toBeLessThan(0.9);
    mappingValue(m, step, 5); mappingValue(m, step, 0.3); // evaluating other times first changes nothing
    expect(mappingValue(m, step, 1.1)).toBe(a);
  });
  it('attack slows a rising signal', () => {
    const step = (t: number) => (t < 1 ? 0 : 1);
    const slow = mappingValue({ ...base, attack: 0.3 }, step, 1.05);
    expect(slow).toBeGreaterThan(0); expect(slow).toBeLessThan(0.5);
  });
});

describe('reactionAt', () => {
  const r: Reaction = { preset: 'custom', textSwap: 'off', mappings: [{ ...base, dial: 'zoom', source: 'kick' }] };
  it('is zero without analysis', () => expect(reactionAt(r, null, tempo, 0, 1)).toEqual(ZERO_MODULATION));
  it('scales by the dial scale and follows the signal', () => {
    expect(reactionAt(r, analysis, tempo, 0, 1).deltas.zoom).toBeCloseTo(DIAL_SCALE.zoom, 10);
    expect(reactionAt(r, analysis, tempo, 0, 1.5).deltas.zoom).toBeLessThan(DIAL_SCALE.zoom * 0.1);
  });
  it('stacked mappings add and are limited', () => {
    const many: Reaction = { ...r, mappings: Array.from({ length: 10 }, (_, i) => ({ ...base, id: `s${i}` })) };
    expect(reactionAt(many, analysis, tempo, 0, 1).deltas.zoom).toBeCloseTo(DIAL_LIMIT.zoom, 10);
  });
  it('phase sources need a tempo', () => {
    const p: Reaction = { ...r, mappings: [{ ...base, source: 'barPhase', dial: 'darken' }] };
    expect(reactionAt(p, analysis, null, 0, 1).deltas.darken).toBe(0);
    expect(reactionAt(p, analysis, tempo, 0, 1).deltas.darken).toBeCloseTo(0.5 * DIAL_SCALE.darken, 10);
  });
  it('text swap counts bars, 2 bars and kicks (0.4 s gap) and cycles', () => {
    const at = (mode: Reaction['textSwap'], t: number, n = 2) => reactionAt({ ...r, textSwap: mode }, analysis, tempo, n, t).textSwapIndex;
    expect(at('off', 9)).toBe(0);
    expect(at('bar', 0.5)).toBe(0); expect(at('bar', 2.5)).toBe(1); expect(at('bar', 4.5)).toBe(2); expect(at('bar', 6.5)).toBe(0);
    expect(at('2bars', 4.5)).toBe(1);
    expect(at('kick', 3.5)).toBe(0); // 3 counted kicks (1, 2, 3; 2.1 is inside the gap) -> 3 % 3
    expect(at('kick', 2.5)).toBe(2);
    expect(at('bar', 4.5, 0)).toBe(0); // no alternates
  });
  it('text swap counts from the clip start', () => {
    const at = (mode: Reaction['textSwap'], t: number, cs: number) => reactionAt({ ...r, textSwap: mode }, analysis, { bpm: 120, offset: 1 }, 2, t, cs).textSwapIndex;
    expect(at('bar', 3.0, 3)).toBe(0); expect(at('bar', 4.9, 3)).toBe(0);
    expect(at('bar', 5.0, 3)).toBe(1); expect(at('bar', 7.0, 3)).toBe(2); expect(at('bar', 9.0, 3)).toBe(0);
    expect(at('2bars', 6.9, 3)).toBe(0); expect(at('2bars', 7.0, 3)).toBe(1); expect(at('2bars', 11.0, 3)).toBe(2);
    expect(at('kick', 3.5, 2)).toBe(1); // the kick at 2 opens the clip (no swap), 2.1 is inside the gap, 3 counts; the kick at 1 is ignored
    expect(at('kick', 3.5, 0)).toBe(0); // 3 kicks -> 3 % 3
    expect(at('bar', 4.5, 0)).toBe(1); // offset 1: bar lines at 1, 3, 5 -> one bar counted
  });
  it('text swap bars land on the bar grid from the first bar line at or after the clip start', () => {
    const idx = (tp: { bpm: number; offset: number }, ts: number, cs: number) => reactionAt({ ...r, textSwap: 'bar' }, analysis, tp, 2, ts, cs).textSwapIndex;
    const off = { bpm: 120, offset: 0.5 };
    expect(idx(off, 0.4, 0)).toBe(0); expect(idx(off, 2.4, 0)).toBe(0);
    expect(idx(off, 2.5, 0)).toBe(1); expect(idx(off, 4.4, 0)).toBe(1);
    expect(idx(off, 4.5, 0)).toBe(2); expect(idx(off, 6.4, 0)).toBe(2);
    const o1 = { bpm: 120, offset: 1 }; // bar lines at 1, 3, 5
    expect(idx(o1, 4.9, 2.9999)).toBe(0); expect(idx(o1, 5.0, 2.9999)).toBe(1);
    expect(idx(o1, 2.99, 2.9999)).toBe(0);
  });
  it('out-of-order evaluation gives identical results for the same time', () => {
    const p = presetReaction('punchy');
    const a = reactionAt(p, analysis, tempo, 1, 1.05);
    reactionAt(p, analysis, tempo, 1, 2.2);
    const b = reactionAt(p, analysis, tempo, 1, 1.05);
    expect(b).toEqual(a);
  });
  it('is deterministic for any evaluation order', () => {
    const p = presetReaction('heavy');
    const times = [3.3, 0.1, 2.05, 1.01, 2.05];
    const first = times.map((t) => reactionAt(p, analysis, tempo, 1, t));
    const again = [...times].reverse().map((t) => reactionAt(p, analysis, tempo, 1, t)).reverse();
    expect(again).toEqual(first);
  });
});

describe('text nudge dial', () => {
  it('scale and limit are fractions of the frame height and the zero modulation has the key', () => {
    expect(DIAL_SCALE.textNudge).toBe(0.03);
    expect(DIAL_LIMIT.textNudge).toBe(0.05);
    expect(ZERO_MODULATION.deltas.textNudge).toBe(0);
  });
  it('a kick mapping lifts on the kick and less 0.3 s later', () => {
    const r: Reaction = { preset: 'custom', textSwap: 'off', mappings: [{ ...base, dial: 'textNudge', source: 'kick' }] };
    const on = reactionAt(r, analysis, tempo, 0, 1).deltas.textNudge;
    const later = reactionAt(r, analysis, tempo, 0, 1.3).deltas.textNudge;
    expect(on).toBeGreaterThan(0);
    expect(later).toBeLessThan(on);
  });
});

describe('kick text swap at the clip start', () => {
  const r: Reaction = { preset: 'custom', textSwap: 'kick', mappings: [] };
  const idx = (kicks: number[], t: number, cs: number) => reactionAt(r, { ...analysis, hits: { kick: kicks.map((k) => ({ t: k, strength: 1 })), snare: [], hat: [] } } as AnalysisResult, tempo, 2, t, cs).textSwapIndex;
  for (const d of [0, 0.01, -0.005]) {
    it(`a kick at clip start ${d >= 0 ? '+' : ''}${d} s is the opening kick and keeps the title`, () => {
      expect(idx([3 + d, 5], 3, 3)).toBe(0);
      expect(idx([3 + d, 5], 3.03, 3)).toBe(0);
      expect(idx([3 + d, 5], 4.9, 3)).toBe(0);
      expect(idx([3 + d, 5], 5, 3)).toBe(1);
      expect(idx([3 + d, 3.3, 5], 4, 3)).toBe(0); // 3.3 is inside the gap after the opening kick
    });
  }
  it('a kick 0.2 s after the clip start swaps', () => {
    expect(idx([3.2, 5], 3.1, 3)).toBe(0);
    expect(idx([3.2, 5], 3.2, 3)).toBe(1);
    expect(idx([3.2, 5], 5, 3)).toBe(2);
  });
  it('a kick more than 50 ms before the clip start is ignored', () => {
    expect(idx([2.9, 3.2], 3.2, 3)).toBe(1);
  });
});

describe('marker source', () => {
  const r: Reaction = { preset: 'custom', textSwap: 'off', mappings: [{ ...base, dial: 'flash', source: 'marker' }] };
  it('pulses through the attack/release machinery, with or without analysis', () => {
    const marks = { pulses: [5], nextLines: 0 };
    expect(reactionAt(r, analysis, tempo, 0, 5.01, 0, marks).deltas.flash).toBeCloseTo(DIAL_SCALE.flash, 10);
    expect(reactionAt(r, null, tempo, 0, 5.01, 0, marks).deltas.flash).toBeCloseTo(DIAL_SCALE.flash, 10);
    expect(reactionAt(r, analysis, tempo, 0, 5.2, 0, marks).deltas.flash).toBe(0);
    const slow: Reaction = { ...r, mappings: [{ ...r.mappings[0], release: 0.15 }] };
    const v = reactionAt(slow, analysis, tempo, 0, 5.2, 0, marks).deltas.flash;
    expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(DIAL_SCALE.flash);
    expect(reactionAt(r, analysis, tempo, 0, 5.01).deltas.flash).toBe(0);
  });
  it('no preset uses the marker source', () => {
    for (const p of ['subtle', 'punchy', 'heavy'] as const) expect(presetReaction(p).mappings.some((m) => m.source === 'marker')).toBe(false);
  });
});
