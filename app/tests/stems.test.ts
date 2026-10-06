import { describe, it, expect } from 'vitest';
import { STEM_IDS, stemLengthStatus, stemLengthWarning } from '../src/model/stems';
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
  it('silence and constant tone give zeros', () => {
    expect(Math.max(...buildLevel(new Float32Array(sr * 5), sr).values)).toBe(0);
    expect(Math.max(...buildLevel(tone(5, () => 0.3), sr).values)).toBe(0);
  });
  it('rate and t0 follow the hop and window; very short input has no values and does not throw', () => {
    const lv = buildLevel(tone(2, () => 0.5), sr);
    expect(lv.rate).toBeCloseTo(sr / Math.round(sr * 0.02), 6);
    expect(lv.t0).toBeCloseTo(Math.round(sr * 0.05) / 2 / sr, 9);
    expect(buildLevel(new Float32Array(100), sr).values.length).toBe(0);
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
