import { normalizeOffset } from '../tempoMath';
import { ONSET_DELAY_SAMPLES, type Spectrum } from './spectrum';
import { clamp01, lerpAt, percentile } from './util';

export interface TempoEstimate {
  bpm: number;
  offset: number;
  confidence: number;
  alternatives: { bpm: number; score: number }[]; // score relative to the best (0..1)
}

const MIN_SCAN = 55;
const MAX_SCAN = 215;
const STEP = 0.25;

const prior = (bpm: number) => Math.exp(-0.5 * Math.pow(Math.log2(bpm / 130) / 0.9, 2));

function normalize(env: Float32Array): Float32Array {
  const p = percentile(env, 0.95) + 1e-9;
  const out = new Float32Array(env.length);
  for (let i = 0; i < env.length; i++) out[i] = env[i] / p;
  return out;
}

export function onsetFunction(spec: Spectrum): Float32Array {
  const lo = normalize(spec.flux.low), mid = normalize(spec.flux.mid), hi = normalize(spec.flux.high);
  const n = spec.frames;
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = 1.0 * lo[i] + 0.8 * mid[i] + 0.4 * hi[i];
  const w = Math.max(1, Math.round(0.4 * spec.frameRate));
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + raw[i];
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - w), b = Math.min(n - 1, i + w);
    const mean = (prefix[b + 1] - prefix[a]) / (b - a + 1);
    out[i] = Math.max(0, raw[i] - mean);
  }
  return out;
}

function autocorr(x: Float32Array, maxLag: number): Float32Array {
  const n = x.length;
  const ac = new Float32Array(maxLag + 1);
  for (let lag = 1; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += x[i] * x[i + lag];
    ac[lag] = n - lag > 0 ? s / (n - lag) : 0;
  }
  return ac;
}

function pickPeaks(bpms: number[], scores: number[], minSep = 4): { bpm: number; score: number }[] {
  const cand: { bpm: number; score: number }[] = [];
  for (let i = 1; i < scores.length - 1; i++) {
    if (scores[i] >= scores[i - 1] && scores[i] > scores[i + 1]) cand.push({ bpm: bpms[i], score: scores[i] });
  }
  cand.sort((a, b) => b.score - a.score);
  const kept: { bpm: number; score: number }[] = [];
  for (const c of cand) if (kept.every((k) => Math.abs(k.bpm - c.bpm) >= minSep)) kept.push(c);
  return kept;
}

const RELATED = [1, 0.5, 2, 1 / 3, 3, 2 / 3, 1.5];
const related = (a: number, b: number) => RELATED.some((r) => Math.abs(a / b - r) / r < 0.04);

function gridFit(odf: Float32Array, frameRate: number, bpm: number): { score: number; phase: number } {
  const bf = (60 / bpm) * frameRate;
  let best = -1, bestPhase = 0;
  for (let p = 0; p < bf; p += 0.5) {
    let s = 0, c = 0;
    for (let pos = p; pos < odf.length - 1; pos += bf) { s += lerpAt(odf, pos); c++; }
    const m = c > 0 ? s / c : 0;
    if (m > best) { best = m; bestPhase = p; }
  }
  return { score: best, phase: bestPhase };
}

function peakNear(a: Float32Array, pos: number, r: number): number {
  const c = Math.round(pos);
  let m = -Infinity;
  for (let i = Math.max(0, c - r); i <= Math.min(a.length - 1, c + r); i++) if (a[i] > m) m = a[i];
  return m;
}

export function estimateTempo(spec: Spectrum): TempoEstimate {
  const fr = spec.frameRate;
  const odf = onsetFunction(spec);
  const maxLag = 2 * Math.ceil((60 / MIN_SCAN) * fr) + 4;
  const ac = autocorr(odf, maxLag);

  const bpms: number[] = [], scores: number[] = [];
  for (let bpm = MIN_SCAN; bpm <= MAX_SCAN + 1e-9; bpm += STEP) {
    const L = (60 / bpm) * fr;
    bpms.push(bpm);
    scores.push((lerpAt(ac, L) + 0.5 * lerpAt(ac, 2 * L) + 0.25 * lerpAt(ac, L / 2)) * prior(bpm));
  }
  const peaks = pickPeaks(bpms, scores);
  if (peaks.length === 0 || peaks[0].score <= 0) {
    return { bpm: 120, offset: 0, confidence: 0, alternatives: [] };
  }
  const best = peaks[0];
  const mean = scores.reduce((s, v) => s + v, 0) / scores.length;
  const runnerUp = peaks.find((p) => !related(p.bpm, best.bpm))?.score ?? 0;
  const confidence = clamp01(0.5 * (1 - runnerUp / best.score) + 0.5 * clamp01((best.score / mean - 1) / 3));

  let bestBpm = best.bpm, bestScore = -1;
  for (let b = best.bpm - 1.5; b <= best.bpm + 1.5 + 1e-9; b += 0.05) {
    const fit = gridFit(odf, fr, b);
    if (fit.score > bestScore) { bestScore = fit.score; bestBpm = b; }
  }
  const bpm = Math.round(bestBpm * 10) / 10;
  const fit = gridFit(odf, fr, bpm);

  const bf = (60 / bpm) * fr;
  const sums = [0, 0, 0, 0], counts = [0, 0, 0, 0];
  // Downbeat: the beat position whose low-band energy peak is highest (log-compressed flux saturates and
  // snare noise leaks into it, so absolute low-band energy separates the louder bar-1 kick much better).
  for (let k = 0, pos = fit.phase; pos < spec.energy.low.length - 4; k++, pos += bf) {
    sums[k % 4] += peakNear(spec.energy.low, pos, 3);
    counts[k % 4]++;
  }
  let bestJ = 0, bestMean = -Infinity;
  for (let j = 0; j < 4; j++) {
    const m = counts[j] > 0 ? sums[j] / counts[j] : 0;
    if (m > bestMean) { bestMean = m; bestJ = j; }
  }
  const offset = normalizeOffset((fit.phase + bestJ * bf) / fr + ONSET_DELAY_SAMPLES / spec.sampleRate, bpm);

  return {
    bpm, offset, confidence,
    alternatives: peaks.slice(1, 5).map((p) => ({ bpm: p.bpm, score: p.score / best.score })),
  };
}
