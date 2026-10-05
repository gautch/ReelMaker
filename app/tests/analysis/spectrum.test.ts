import { describe, it, expect } from 'vitest';
import { fft } from '../../src/analysis/dsp/fft';
import { computeSpectrum, onsetTime, HOP } from '../../src/analysis/dsp/spectrum';
import { percentile } from '../../src/analysis/dsp/util';
import { drumPattern } from '../helpers/synth';

describe('fft', () => {
  it('puts a pure tone in the right bin', () => {
    const n = 1024;
    const re = new Float32Array(n), im = new Float32Array(n);
    for (let i = 0; i < n; i++) re[i] = Math.sin((2 * Math.PI * 8 * i) / n);
    fft(re, im);
    const mag = (k: number) => Math.hypot(re[k], im[k]);
    expect(mag(8)).toBeCloseTo(n / 2, 0);
    expect(mag(9)).toBeLessThan(1);
    expect(mag(100)).toBeLessThan(1);
    expect(mag(n - 8)).toBeCloseTo(n / 2, 0);
  });
});

describe('computeSpectrum', () => {
  const sr = 22050;
  const bpm = 140, offset = 0.21;
  const audio = drumPattern({ bpm, offset, seconds: 20 });
  const spec = computeSpectrum(audio, sr);

  it('reports frame geometry', () => {
    expect(spec.frameRate).toBeCloseTo(sr / HOP, 6);
    expect(spec.frames).toBe(Math.floor((audio.length - 1024) / HOP) + 1);
    expect(spec.flux.low.length).toBe(spec.frames);
  });

  it('shows low-band flux peaks at the kicks', () => {
    const median = percentile(spec.flux.low, 0.5);
    const beat = 60 / bpm;
    let hit = 0, total = 0;
    for (let t = offset + beat; t < 18; t += beat) {
      total++;
      let best = 0;
      for (let i = 0; i < spec.frames; i++) {
        if (Math.abs(onsetTime(spec, i) - t) <= 0.06) best = Math.max(best, spec.flux.low[i]);
      }
      if (best > 3 * Math.max(median, 1e-6)) hit++;
    }
    expect(hit / total).toBeGreaterThan(0.95);
  });

  it('is flat for silence', () => {
    const s = computeSpectrum(new Float32Array(sr * 2), sr);
    expect(Math.max(...s.flux.mid)).toBe(0);
    expect(Math.max(...s.rms)).toBe(0);
  });

  it('calls the progress callback up to 1', () => {
    const seen: number[] = [];
    computeSpectrum(audio, sr, (f) => seen.push(f));
    expect(seen[seen.length - 1]).toBe(1);
    expect(seen.every((f, i) => i === 0 || f >= seen[i - 1])).toBe(true);
  });
});
