import { describe, it, expect } from 'vitest';
import { computeSpectrum } from '../../src/analysis/dsp/spectrum';
import { buildEnergy } from '../../src/analysis/energy';
import { drumPattern } from '../helpers/synth';

const sr = 22050;
const spec = computeSpectrum(drumPattern({ bpm: 120, offset: 0, seconds: 20, snare: true, hat: true }), sr);

describe('buildEnergy', () => {
  const e = buildEnergy(spec);
  it('has one value per spectrum frame, rate and t0 set', () => {
    expect(e.low.length).toBe(spec.frames); expect(e.mid.length).toBe(spec.frames); expect(e.high.length).toBe(spec.frames);
    expect(e.rate).toBeCloseTo(spec.frameRate, 6);
    expect(e.t0).toBeCloseTo(512 / sr, 6);
  });
  it('is normalised to 0..1 and uses most of the range', () => {
    for (const band of [e.low, e.mid, e.high]) {
      let max = 0;
      for (const v of band) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); max = Math.max(max, v); }
      expect(max).toBeGreaterThan(0.7);
    }
  });
  it('low energy is higher right after a kick than just before the next one', () => {
    // 120 BPM kicks every 0.5 s starting at t = 0; compare value just after the kick at 2.0 s with value just before 2.5 s
    const at = (t: number) => e.low[Math.round((t - e.t0) * e.rate)];
    expect(at(2.03)).toBeGreaterThan(at(2.47));
  });
  it('a constant signal gives zeros', () => {
    const flat = buildEnergy(computeSpectrum(new Float32Array(sr * 3).fill(0.2), sr));
    expect(Math.max(...flat.low)).toBe(0);
  });
});
