import { describe, it, expect } from 'vitest';
import { STEM_IDS, stemLengthStatus, stemLengthWarning } from '../src/model/stems';
import { STEM_ID_LIST } from '../src/project/enums';
import { buildLevel } from '../src/analysis/level';
import { signalFn, STEM_OF_SOURCE } from '../src/reaction/signals';
import { defaultProject } from '../src/model/types';
import { sanitizeProject } from '../src/project/load';
import type { AnalysisResult } from '../src/analysis/types';

describe('stem length', () => {
  it('within 0.1 s is a match, otherwise shorter or longer with the difference', () => {
    expect(stemLengthStatus(180, 180.05)).toEqual({ kind: 'match' });
    expect(stemLengthStatus(180, 179.95)).toEqual({ kind: 'match' });
    expect(stemLengthStatus(180, 170)).toMatchObject({ kind: 'shorter' });
    expect((stemLengthStatus(180, 170) as { diffSec: number }).diffSec).toBeCloseTo(10, 6);
    expect(stemLengthStatus(180, 190)).toMatchObject({ kind: 'longer' });
  });
  it('warning names the stem and both lengths, null on a match', () => {
    expect(stemLengthWarning('bass', 194, 192)).toMatch(/Bass is 3:12 but the mix is 3:14/);
    expect(stemLengthWarning('bass', 194, 194)).toBeNull();
  });
  it('stem ids', () => expect([...STEM_IDS]).toEqual(['drums', 'bass', 'vocals', 'other']));
  it('STEM_IDS and the loader STEM_ID_LIST have the same members in the same order', () => expect([...STEM_IDS]).toEqual([...STEM_ID_LIST]));
  it('a sub-second difference shows tenths so the two lengths differ', () => {
    expect(stemLengthWarning('bass', 194, 194.2)).toBe('Bass is 3:14.2 but the mix is 3:14.0.');
    expect(stemLengthWarning('bass', 194, 193.7)).toBe('Bass is 3:13.7 but the mix is 3:14.0.');
  });
  it('non-finite durations count as a match and give no warning', () => {
    for (const [a, b] of [[180, NaN], [NaN, 180], [180, Infinity], [Infinity, 180], [NaN, NaN]]) {
      expect(stemLengthStatus(a, b)).toEqual({ kind: 'match' });
      expect(stemLengthWarning('drums', a, b)).toBeNull();
    }
  });
});

describe('buildLevel', () => {
  const sr = 22050;
  const tone = (seconds: number, amp: (t: number) => number) => {
    const out = new Float32Array(Math.floor(seconds * sr));
    for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * 220 * i) / sr) * amp(i / sr);
    return out;
  };
  it('is high where the stem is loud and low where it is quiet', () => {
    const lv = buildLevel(tone(20, (t) => (t < 10 ? 0.05 : 0.8)), sr);
    const at = (t: number) => lv.values[Math.round((t - lv.t0) * lv.rate)];
    expect(at(15)).toBeGreaterThan(0.8);
    expect(at(5)).toBeLessThan(0.2);
    for (const v of lv.values) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
  it('a level step rises within 0.03 s of the true step time', () => {
    const ts = 10;
    const lv = buildLevel(tone(20, (t) => (t < ts ? 0.05 : 0.8)), sr);
    let rise = -1;
    for (let i = 0; i < lv.values.length; i++) if (lv.values[i] > 0.05) { rise = lv.t0 + i / lv.rate; break; }
    expect(rise).toBeGreaterThan(0);
    expect(Math.abs(rise - ts)).toBeLessThanOrEqual(0.03);
  });
  it('silence and constant tone give zeros', () => {
    expect(Math.max(...buildLevel(new Float32Array(sr * 5), sr).values)).toBe(0);
    expect(Math.max(...buildLevel(tone(5, () => 0.3), sr).values)).toBe(0);
  });
  it('rate and t0 follow the hop and window; very short input has no values and does not throw', () => {
    const lv = buildLevel(tone(2, () => 0.5), sr);
    expect(lv.rate).toBeCloseTo(sr / Math.round(sr * 0.02), 6);
    expect(lv.t0).toBeCloseTo(Math.round(sr * 0.05) / sr, 9);
    expect(buildLevel(new Float32Array(100), sr).values.length).toBe(0);
  });
  it('a partly corrupt input stays finite and within 0..1', () => {
    const x = tone(10, (t) => (t < 5 ? 0.05 : 0.8));
    x[Math.floor(2 * sr)] = NaN;
    x[Math.floor(3 * sr)] = Infinity;
    x[Math.floor(4 * sr)] = -Infinity;
    const lv = buildLevel(x, sr);
    expect(lv.values.length).toBeGreaterThan(0);
    for (const v of lv.values) { expect(Number.isFinite(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    expect(lv.values[Math.round((8 - lv.t0) * lv.rate)]).toBeGreaterThan(0.8);
  });
  it('is deterministic', () => {
    const x = tone(8, (t) => 0.1 + 0.5 * Math.abs(Math.sin(t)));
    expect(buildLevel(x, sr)).toEqual(buildLevel(x, sr));
  });
});

describe('stem sources', () => {
  const analysis = (stemLevels: AnalysisResult['stemLevels']) => ({ hits: { kick: [], snare: [], hat: [] }, energy: { rate: 10, t0: 0, low: new Float32Array(1), mid: new Float32Array(1), high: new Float32Array(1) }, stemLevels }) as unknown as AnalysisResult;
  it('maps each level source to its stem', () => {
    expect(STEM_OF_SOURCE).toEqual({ drumsLevel: 'drums', bassLevel: 'bass', vocalsLevel: 'vocals', otherLevel: 'other' });
  });
  it('reads the curve when present and is null otherwise', () => {
    const a = analysis({ bass: { rate: 10, t0: 0, values: Float32Array.from([0, 1]) } });
    expect(signalFn('bassLevel', a, null)!(0.1)).toBeCloseTo(1, 6);
    expect(signalFn('vocalsLevel', a, null)).toBeNull();
    expect(signalFn('drumsLevel', analysis({ drums: { rate: 10, t0: 0, values: new Float32Array(0) } }), null)).toBeNull();
  });
});

describe('waveformSource in the loader', () => {
  it('defaults to mix and validates', () => {
    expect(defaultProject.waveformSource).toBe('mix');
    expect(sanitizeProject({ waveformSource: 'bass' }, new Set()).waveformSource).toBe('bass');
    expect(sanitizeProject({ waveformSource: 'guitar' }, new Set()).waveformSource).toBe('mix');
    expect(sanitizeProject({ waveformSource: 7 }, new Set()).waveformSource).toBe('mix');
  });
  it('accepts the new reaction sources', () => {
    const m = { id: 'm1', dial: 'zoom', source: 'bassLevel', amount: 0.5, curve: 'linear', attack: 0, release: 0.2, threshold: 0, invert: false };
    const p = sanitizeProject({ reaction: { preset: 'custom', textSwap: 'off', mappings: [m] } }, new Set());
    expect(p.reaction.mappings[0].source).toBe('bassLevel');
  });
});
