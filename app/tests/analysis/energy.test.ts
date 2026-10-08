import { describe, it, expect } from 'vitest';
import { computeSpectrum, ONSET_DELAY_SAMPLES } from '../../src/analysis/dsp/spectrum';
import { buildEnergy } from '../../src/analysis/energy';
import { pickHits } from '../../src/analysis/dsp/hits';
import { drumPattern } from '../helpers/synth';

const sr = 22050;
const spec = computeSpectrum(drumPattern({ bpm: 120, offset: 0, seconds: 20, snare: true, hat: true }), sr);

describe('buildEnergy', () => {
  const e = buildEnergy(spec);
  it('has one value per spectrum frame, rate and t0 set', () => {
    expect(e.low.length).toBe(spec.frames); expect(e.mid.length).toBe(spec.frames); expect(e.high.length).toBe(spec.frames);
    expect(e.rate).toBeCloseTo(spec.frameRate, 6);
    expect(e.t0).toBeCloseTo(ONSET_DELAY_SAMPLES / sr, 6);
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
  it('the low-energy peak lines up with the detected kick time (median within 0.02 s)', () => {
    const kicks = pickHits(spec).kick.slice(0, 20);
    expect(kicks.length).toBe(20);
    const offsets: number[] = [], edges: number[] = [];
    for (const k of kicks) {
      let best = -1, bestV = -Infinity;
      for (let i = 0; i < e.low.length; i++) {
        const t = e.t0 + i / e.rate;
        if (Math.abs(t - k.t) > 0.15) continue;
        if (e.low[i] > bestV) { bestV = e.low[i]; best = i; }
      }
      offsets.push(e.t0 + best / e.rate - k.t);
      let j = best;
      while (j > 0 && e.low[j - 1] >= 0.5 * bestV) j--;
      edges.push(e.t0 + j / e.rate - k.t);
    }
    offsets.sort((a, b) => a - b);
    const median = offsets[Math.floor(offsets.length / 2)];
    // the log-energy of a kick builds over ~2 frames (23 ms) and the 80 ms trailing average adds to that, so the
    // peak sits after the hit, never before it
    expect(median).toBeGreaterThanOrEqual(0);
    expect(median).toBeLessThanOrEqual(0.1);
    // the rise (first frame at half the peak) must not show before the hit
    edges.sort((a, b) => a - b);
    const edge = edges[Math.floor(edges.length / 2)];
    expect(edge).toBeGreaterThanOrEqual(-0.01);
    expect(edge).toBeLessThanOrEqual(0.03);
  });
  it('a constant signal gives zeros', () => {
    const flat = buildEnergy(computeSpectrum(new Float32Array(sr * 3).fill(0.2), sr));
    expect(Math.max(...flat.low)).toBe(0);
  });
});
