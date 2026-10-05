import { describe, it, expect } from 'vitest';
import { computeSpectrum } from '../../src/analysis/dsp/spectrum';
import { estimateTempo } from '../../src/analysis/dsp/tempo';
import { signedOffsetDelta } from '../../src/analysis/tempoMath';
import { drumPattern, mulberry32 } from '../helpers/synth';

const sr = 22050;
const estimate = (audio: Float32Array) => estimateTempo(computeSpectrum(audio, sr));

describe('estimateTempo on synthetic drum loops', () => {
  for (const bpm of [100, 128, 140, 148]) {
    for (const offset of [0.21, 0.37]) {
      it(`finds ${bpm} BPM with offset ${offset}`, () => {
        const e = estimate(drumPattern({ bpm, offset, seconds: 40, snare: true, hat: true }));
        expect(Math.abs(e.bpm - bpm)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(signedOffsetDelta(e.offset, offset, bpm))).toBeLessThanOrEqual(0.03);
        expect(e.confidence).toBeGreaterThanOrEqual(0.5);
        expect(e.confidence).toBeLessThanOrEqual(1);
      });
    }
  }

  it('also works with a kick-only loop', () => {
    const e = estimate(drumPattern({ bpm: 140, offset: 0.3, seconds: 40 }));
    expect(Math.abs(e.bpm - 140)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(signedOffsetDelta(e.offset, 0.3, 140))).toBeLessThanOrEqual(0.03);
  });

  it('keeps the grid locked across a stop in the middle', () => {
    const e = estimate(drumPattern({ bpm: 140, offset: 0.21, seconds: 48, snare: true, hat: true, gaps: [[16, 26]] }));
    expect(Math.abs(e.bpm - 140)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(signedOffsetDelta(e.offset, 0.21, 140))).toBeLessThanOrEqual(0.03);
  });

  it('reports low confidence for noise', () => {
    const rnd = mulberry32(7);
    const noise = Float32Array.from({ length: sr * 20 }, () => (rnd() * 2 - 1) * 0.3);
    expect(estimate(noise).confidence).toBeLessThanOrEqual(0.5);
  });

  it('is more confident on a clean loop than on noise', () => {
    const rnd = mulberry32(7);
    const noise = Float32Array.from({ length: sr * 20 }, () => (rnd() * 2 - 1) * 0.3);
    const clean = estimate(drumPattern({ bpm: 128, offset: 0.2, seconds: 40, snare: true, hat: true }));
    expect(clean.confidence).toBeGreaterThan(estimate(noise).confidence + 0.1);
  });

  it('still finds the downbeat with a sustained bass tone under the kick', () => {
    const e = estimate(drumPattern({ bpm: 140, offset: 0.21, seconds: 40, snare: true, hat: true, bass: true }));
    expect(Math.abs(e.bpm - 140)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(signedOffsetDelta(e.offset, 0.21, 140))).toBeLessThanOrEqual(0.03);
  });

  it('still finds tempo and offset with a 16th-note sub-bass line', () => {
    const e = estimate(drumPattern({ bpm: 140, offset: 0.21, seconds: 40, snare: true, hat: true, bassline: true }));
    expect(Math.abs(e.bpm - 140)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(signedOffsetDelta(e.offset, 0.21, 140))).toBeLessThanOrEqual(0.03);
    expect(e.confidence).toBeGreaterThanOrEqual(0.5);
  });

  it('returns a low-confidence fallback for a too-short spectrum', () => {
    const e = estimate(drumPattern({ bpm: 140, offset: 0.2, seconds: 1.5, snare: true, hat: true }));
    expect(e.confidence).toBeLessThanOrEqual(0.5);
    expect(Number.isFinite(e.bpm)).toBe(true);
    expect(Number.isFinite(e.offset)).toBe(true);
  });

  it('lists alternative tempos below the best score', () => {
    const e = estimate(drumPattern({ bpm: 128, offset: 0.2, seconds: 40, snare: true, hat: true }));
    expect(e.alternatives.length).toBeGreaterThan(0);
    for (const a of e.alternatives) expect(a.score).toBeLessThanOrEqual(1);
  });
});
