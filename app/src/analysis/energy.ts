import { ONSET_DELAY_SAMPLES, type BandName, type Spectrum } from './dsp/spectrum';
import type { EnergyCurves } from './types';

function normaliseBand(x: Float32Array, rate: number): Float32Array {
  const n = x.length;
  const out = new Float32Array(n);
  if (n === 0) return out;
  const sorted = Float32Array.from(x).sort();
  const lo = sorted[Math.min(n - 1, Math.floor(0.1 * (n - 1)))];
  const hi = sorted[Math.min(n - 1, Math.floor(0.95 * (n - 1)))];
  if (!(hi - lo >= 1e-6)) return out;
  const v = new Float32Array(n);
  for (let i = 0; i < n; i++) v[i] = Math.min(1, Math.max(0, (x[i] - lo) / (hi - lo)));
  const win = Math.max(1, Math.round(0.04 * rate));
  const before = win - 1, after = 0; // trailing (causal): a rise never shows before the hit
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + v[i];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - before), b = Math.min(n - 1, i + after);
    out[i] = (prefix[b + 1] - prefix[a]) / (b - a + 1);
  }
  return out;
}

export function buildEnergy(spec: Spectrum): EnergyCurves {
  const band = (b: BandName) => normaliseBand(spec.energy[b], spec.frameRate);
  return { rate: spec.frameRate, t0: ONSET_DELAY_SAMPLES / spec.sampleRate, low: band('low'), mid: band('mid'), high: band('high') };
}
