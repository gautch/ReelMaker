import type { LevelCurve } from './types';

export type { LevelCurve };

export function buildLevel(samples: Float32Array, sampleRate: number): LevelCurve {
  const hop = Math.max(1, Math.round(sampleRate * 0.02));
  const window = Math.max(1, Math.round(sampleRate * 0.05));
  const rate = sampleRate / hop;
  const t0 = window / sampleRate; // end of the window, like the onset convention
  if (samples.length < window) return { rate, t0, values: new Float32Array(0) };
  const n = Math.floor((samples.length - window) / hop) + 1;
  const db = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = i * hop;
    let sum = 0;
    for (let k = a; k < a + window; k++) { const x = samples[k]; if (Number.isFinite(x)) sum += x * x; }
    db[i] = 20 * Math.log10(Math.sqrt(sum / window) + 1e-6);
  }
  const out = new Float32Array(n);
  const sorted = Float32Array.from(db).sort();
  const lo = sorted[Math.min(n - 1, Math.floor(0.1 * (n - 1)))];
  const hi = sorted[Math.min(n - 1, Math.floor(0.95 * (n - 1)))];
  if (!(hi - lo >= 3)) return { rate, t0, values: out };
  const v = new Float32Array(n);
  for (let i = 0; i < n; i++) v[i] = Math.min(1, Math.max(0, (db[i] - lo) / (hi - lo)));
  const win = Math.max(1, Math.round(0.04 * rate));
  const before = win - 1, after = 0; // trailing (causal): a rise never shows before the loud sound
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + v[i];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - before), b = Math.min(n - 1, i + after);
    out[i] = (prefix[b + 1] - prefix[a]) / (b - a + 1);
  }
  return { rate, t0, values: out };
}
