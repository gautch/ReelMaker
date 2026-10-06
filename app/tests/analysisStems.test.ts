import { describe, it, expect, vi } from 'vitest';
import { analyze, type AnalysisProgress } from '../src/analysis/analyze';
import { matchHits } from '../src/analysis/metrics';
import { barLength, wrap } from '../src/analysis/tempoMath';
import type { Hit } from '../src/analysis/types';
import { drumPattern } from './helpers/synth';
import { buildLevel } from '../src/analysis/level';

// buildLevel delegates to the real one unless a test makes it throw once.
vi.mock('../src/analysis/level', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/analysis/level')>();
  return { ...real, buildLevel: vi.fn(real.buildLevel) };
});

const sr = 22050;
const bpm = 140;
const offset = 0.21;
const seconds = 30;
const base = { bpm, offset, seconds, sampleRate: sr, kick: true, snare: true, hat: true };
const mix = drumPattern({ ...base, bassline: true });
const drums = drumPattern({ ...base });
const bass = drumPattern({ bpm, offset, seconds, sampleRate: sr, kick: false, bassline: true });

const beat = 60 / bpm;
const trueKicks: Hit[] = [];
for (let t = offset; t < seconds - 0.2; t += beat) trueKicks.push({ t, strength: 1 });

const offsetError = (detected: number) => {
  const d = wrap(detected - offset, barLength(bpm));
  return Math.min(d, barLength(bpm) - d);
};

describe('analyze with stems', () => {
  it('without stems reports the mix as the source and no stem data', () => {
    const r = analyze(mix, sr);
    expect(r.tempoSource).toBe('mix');
    expect(r.stemLevels).toEqual({});
    expect(r.stemNotes).toEqual([]);
  });

  it('takes tempo and hits from a usable drums stem', () => {
    const r = analyze(mix, sr, undefined, [{ id: 'drums', samples: drums, sampleRate: sr }]);
    expect(r.tempoSource).toBe('drums');
    expect(Math.abs(r.detected.bpm - bpm)).toBeLessThanOrEqual(0.5);
    expect(offsetError(r.detected.offset)).toBeLessThanOrEqual(0.03);
    expect(matchHits(r.hits.kick, trueKicks, 0.04).recall).toBeGreaterThanOrEqual(0.9);
    expect(r.stemNotes).toEqual([]);
    const lv = r.stemLevels.drums;
    expect(lv).toBeDefined();
    expect(lv!.values.length).toBeGreaterThan(0);
    expect(lv!.values.every((v) => v >= 0 && v <= 1)).toBe(true);
    expect(r.durationSec).toBeCloseTo(mix.length / sr, 6);
  });

  it('falls back to the mix with a note when the drums stem is silent', () => {
    let r!: ReturnType<typeof analyze>;
    expect(() => { r = analyze(mix, sr, undefined, [{ id: 'drums', samples: new Float32Array(sr * seconds), sampleRate: sr }]); }).not.toThrow();
    expect(r.tempoSource).toBe('mix');
    expect(r.stemNotes.length).toBe(1);
    expect(r.stemNotes[0].toLowerCase()).toContain('drums stem');
    expect(Math.abs(r.detected.bpm - bpm)).toBeLessThanOrEqual(0.5);
  });

  it('falls back to the mix with a note when the drums stem is too short', () => {
    const r = analyze(mix, sr, undefined, [{ id: 'drums', samples: drums.slice(0, sr * 3), sampleRate: sr }]);
    expect(r.tempoSource).toBe('mix');
    expect(r.stemNotes.length).toBe(1);
    expect(r.stemNotes[0].toLowerCase()).toContain('drums stem');
  });

  it('falls back to the mix with a note when the drums stem is much shorter than the mix', () => {
    const r = analyze(mix, sr, undefined, [{ id: 'drums', samples: drums.slice(0, sr * 10), sampleRate: sr }]);
    expect(r.tempoSource).toBe('mix');
    expect(r.stemNotes).toEqual(['The drums stem is too short compared with the mix; using the mix.']);
  });

  it('builds a level curve for a bass stem but keeps the mix as the tempo source', () => {
    const r = analyze(mix, sr, undefined, [{ id: 'bass', samples: bass, sampleRate: sr }]);
    expect(r.tempoSource).toBe('mix');
    expect(r.stemLevels.bass).toBeDefined();
    expect(r.stemLevels.bass!.values.length).toBeGreaterThan(0);
    expect(r.stemLevels.drums).toBeUndefined();
    expect(r.stemNotes).toEqual([]);
  });

  it('reports a stems stage before the tempo stage only when stems are supplied', () => {
    const withStems: AnalysisProgress[] = [];
    analyze(mix, sr, (p) => withStems.push(p), [{ id: 'drums', samples: drums, sampleRate: sr }, { id: 'bass', samples: bass, sampleRate: sr }]);
    const stages = withStems.map((p) => p.stage);
    expect(stages).toContain('stems');
    expect(stages.lastIndexOf('stems')).toBeLessThan(stages.indexOf('tempo'));
    expect(stages.indexOf('stems')).toBeGreaterThan(stages.lastIndexOf('spectrum'));
    const fr = withStems.filter((p) => p.stage === 'stems').map((p) => p.fraction);
    expect(fr.every((f, i) => f >= 0 && f <= 1 && (i === 0 || f >= fr[i - 1]))).toBe(true);
    expect(fr[fr.length - 1]).toBe(1);

    const without: AnalysisProgress[] = [];
    analyze(mix, sr, (p) => without.push(p));
    expect(without.some((p) => p.stage === 'stems')).toBe(false);
  });

  it('uses a drums stem longer than the mix', () => {
    const longer = new Float32Array(drums.length + sr * 5);
    longer.set(drums);
    longer.set(drums.subarray(0, sr * 5), drums.length);
    const r = analyze(mix, sr, undefined, [{ id: 'drums', samples: longer, sampleRate: sr }]);
    expect(r.tempoSource).toBe('drums');
    expect(Math.abs(r.detected.bpm - bpm)).toBeLessThanOrEqual(0.5);
    expect(offsetError(r.detected.offset)).toBeLessThanOrEqual(0.03);
    expect(matchHits(r.hits.kick.filter((h) => h.t < seconds - 0.2), trueKicks, 0.04).recall).toBeGreaterThanOrEqual(0.9);
    expect(r.durationSec).toBeCloseTo(mix.length / sr, 6);
    for (const lane of ['kick', 'snare', 'hat'] as const) expect(r.hits[lane].every((h) => h.t <= r.durationSec)).toBe(true);
  });

  it('uses a drums stem shorter than the mix', () => {
    const shorter = drums.slice(0, sr * 28);
    const r = analyze(mix, sr, undefined, [{ id: 'drums', samples: shorter, sampleRate: sr }]);
    expect(r.tempoSource).toBe('drums');
    expect(Math.abs(r.detected.bpm - bpm)).toBeLessThanOrEqual(0.5);
    expect(offsetError(r.detected.offset)).toBeLessThanOrEqual(0.03);
    expect(matchHits(r.hits.kick, trueKicks.filter((h) => h.t < 27.8), 0.04).recall).toBeGreaterThanOrEqual(0.9);
    expect(r.hits.kick.every((h) => h.t <= 28.1)).toBe(true);
  });

  it('skips only the level of a stem whose level curve fails, with a note', () => {
    vi.mocked(buildLevel).mockImplementationOnce(() => { throw new Error('boom'); });
    const r = analyze(mix, sr, undefined, [{ id: 'bass', samples: bass, sampleRate: sr }, { id: 'drums', samples: drums, sampleRate: sr }]);
    expect(r.stemLevels.bass).toBeUndefined();
    expect(r.stemLevels.drums).toBeDefined();
    expect(r.tempoSource).toBe('drums');
    expect(r.stemNotes.length).toBe(1);
    expect(r.stemNotes[0].toLowerCase()).toContain('bass stem');
  });

  it('keeps the drums fallback note when another stem also adds a note', () => {
    vi.mocked(buildLevel).mockImplementationOnce(() => { throw new Error('boom'); });
    const r = analyze(mix, sr, undefined, [{ id: 'bass', samples: bass, sampleRate: sr }, { id: 'drums', samples: new Float32Array(sr * seconds), sampleRate: sr }]);
    expect(r.tempoSource).toBe('mix');
    expect(r.stemNotes.length).toBe(2);
    expect(r.stemNotes.some((n) => n.toLowerCase().includes('bass stem'))).toBe(true);
    expect(r.stemNotes.some((n) => n.toLowerCase().includes('drums stem could not be used'))).toBe(true);
  });
});
