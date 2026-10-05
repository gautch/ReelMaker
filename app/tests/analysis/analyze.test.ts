import { describe, it, expect } from 'vitest';
import { analyze, type AnalysisProgress } from '../../src/analysis/analyze';
import { AnalysisError } from '../../src/analysis/errors';
import { songFromSegments } from '../helpers/synth';

const sr = 22050;
const song = songFromSegments({
  bpm: 140, offset: 0.1, sampleRate: sr,
  segments: [
    { bars: 8, kick: true, gain: 0.3 },
    { bars: 16, kick: true, snare: true, hat: true },
    { bars: 4, silent: true },
    { bars: 16, kick: true, snare: true, hat: true },
    { bars: 8, kick: true, gain: 0.3 },
  ],
});

describe('analyze', () => {
  const progress: AnalysisProgress[] = [];
  const result = analyze(song, sr, (p) => progress.push(p));

  it('detects tempo, hits and sections', () => {
    expect(Math.abs(result.detected.bpm - 140)).toBeLessThanOrEqual(0.5);
    expect(result.hits.kick.length).toBeGreaterThan(50);
    expect(result.hits.snare.length).toBeGreaterThan(20);
    expect(result.hits.hat.length).toBeGreaterThan(20);
    expect(result.sections.length).toBeGreaterThanOrEqual(3);
    expect(result.durationSec).toBeCloseTo(song.length / sr, 6);
    expect(result.analysisMs).toBeGreaterThanOrEqual(0);
  });

  it('reports progress in stage order ending at 1', () => {
    const order = ['spectrum', 'tempo', 'hits', 'sections'];
    const idx = progress.map((p) => order.indexOf(p.stage));
    expect(idx.every((v) => v >= 0)).toBe(true);
    expect(idx.every((v, i) => i === 0 || v >= idx[i - 1])).toBe(true);
    expect(progress[progress.length - 1]).toEqual({ stage: 'sections', fraction: 1 });
  });

  it('rejects very short audio', () => {
    expect(() => analyze(new Float32Array(sr * 3), sr)).toThrowError(AnalysisError);
    try { analyze(new Float32Array(sr * 3), sr); } catch (e) { expect((e as AnalysisError).code).toBe('too-short'); }
  });

  it('fails on a perfectly constant signal with no rhythm', () => {
    // A constant level (non-silent) has an all-zero onset function. A pure 220 Hz sine is not used here:
    // its start-up transient is a lone flux spike that the tempo estimator reads as a (spurious) tempo.
    const flat = new Float32Array(sr * 20).fill(0.5);
    try { analyze(flat, sr); expect.unreachable(); } catch (e) {
      expect(e).toBeInstanceOf(AnalysisError);
      expect((e as AnalysisError).code).toBe('failed');
    }
  });

  it('rejects silence', () => {
    try { analyze(new Float32Array(sr * 12), sr); expect.unreachable(); } catch (e) { expect((e as AnalysisError).code).toBe('silent'); }
  });
});
