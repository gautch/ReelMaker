import type { Tempo } from '../../model/types';
import type { SectionGuess, SectionLabel } from '../types';
import { barLength } from '../tempoMath';
import type { Spectrum } from './spectrum';
import { clamp01, percentile } from './util';

const mean = (a: ArrayLike<number>, i0 = 0, i1 = a.length) => {
  let s = 0;
  for (let i = i0; i < i1; i++) s += a[i];
  return i1 > i0 ? s / (i1 - i0) : 0;
};

export function detectSections(spec: Spectrum, tempo: Tempo, duration: number): SectionGuess[] {
  const bl = barLength(tempo.bpm);
  const fr = spec.frameRate;
  const nBars = Math.floor((duration - tempo.offset) / bl + 0.25);
  if (nBars < 4) return [{ start: 0, label: 'verse', confidence: 0.2 }];

  // 1. per-bar features
  const loud = new Float64Array(nBars);
  const raw: number[][] = [];
  for (let b = 0; b < nBars; b++) {
    const f0 = Math.min(spec.frames - 1, Math.max(0, Math.floor((tempo.offset + b * bl) * fr)));
    const f1 = Math.min(spec.frames, Math.max(f0 + 1, Math.floor((tempo.offset + (b + 1) * bl) * fr)));
    loud[b] = 20 * Math.log10(mean(spec.rms, f0, f1) + 1e-6);
    raw.push([
      mean(spec.energy.low, f0, f1), mean(spec.energy.mid, f0, f1), mean(spec.energy.high, f0, f1),
      loud[b], Math.log(mean(spec.centroid, f0, f1) + 1), mean(spec.flux.mid, f0, f1),
    ]);
  }
  const dims = raw[0].length;

  // 2. silent bars
  const silentCut = Math.max(-55, percentile(Array.from(loud), 0.5) - 18);
  const silent = Array.from(loud, (l) => l < silentCut);

  // z-score over non-silent bars only (silent outliers would inflate the std);
  // silent bars get a neutral all-zero vector.
  let ref = raw.map((_, b) => b).filter((b) => !silent[b]);
  const neutralSilent = ref.length >= 2;
  if (!neutralSilent) ref = raw.map((_, b) => b);
  const z = raw.map((v, b) => (neutralSilent && silent[b] ? v.map(() => 0) : v.slice()));
  for (let d = 0; d < dims; d++) {
    const col = ref.map((b) => raw[b][d]);
    const m = mean(col);
    const sd = Math.sqrt(mean(col.map((x) => (x - m) * (x - m)))) || 1;
    for (let b = 0; b < nBars; b++) if (!(neutralSilent && silent[b])) z[b][d] = (raw[b][d] - m) / sd;
  }
  const lowZ = z.map((v) => v[0]);

  // 3. self-similarity and novelty
  const norm = z.map((v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0)));
  const sim = (i: number, j: number) => {
    if (norm[i] < 1e-9 || norm[j] < 1e-9) return 0;
    let s = 0;
    for (let d = 0; d < dims; d++) s += z[i][d] * z[j][d];
    return s / (norm[i] * norm[j]);
  };
  const L = Math.min(4, Math.floor(nBars / 3));
  const nov = new Float64Array(nBars + 1);
  for (let i = L; i <= nBars - L; i++) {
    let v = 0;
    for (let a = -L; a < L; a++) for (let b = -L; b < L; b++) v += ((a < 0) === (b < 0) ? 1 : -1) * sim(i + a, i + b);
    nov[i] = v / ((2 * L) * (2 * L));
  }
  const valid = Array.from(nov.slice(L, nBars - L + 1));
  const validMean = mean(valid);
  const thr = Math.max(0.05, validMean + 0.8 * Math.sqrt(mean(valid.map((x) => (x - validMean) ** 2))));
  const peaks: number[] = [];
  for (let i = L; i <= nBars - L; i++) {
    if (nov[i] > thr && nov[i] >= (nov[i - 1] ?? -Infinity) && nov[i] >= (nov[i + 1] ?? -Infinity)) peaks.push(i);
  }
  peaks.sort((a, b) => nov[b] - nov[a]);
  const novBounds: number[] = [];
  for (const p of peaks) if (novBounds.every((q) => Math.abs(q - p) >= 4)) novBounds.push(p);

  // 4. boundaries (silence has priority)
  const marks = new Map<number, number>(); // bar index -> priority
  for (const p of novBounds) marks.set(p, 1);
  for (let b = 0; b < nBars; b++) {
    if (!silent[b]) continue;
    const runStart = b > 0 && !silent[b - 1];
    const runEnd = b === nBars - 1 || !silent[b + 1];
    if (runStart) marks.set(b, 2);
    if (runEnd && b + 1 < nBars) marks.set(b + 1, 2);
  }
  const sorted = [...marks.keys()].sort((a, b) => a - b);
  const bounds: number[] = [];
  for (const b of sorted) {
    const last = bounds[bounds.length - 1];
    if (last !== undefined && b - last < 2) {
      if ((marks.get(b) ?? 0) > (marks.get(last) ?? 0)) bounds[bounds.length - 1] = b;
    } else bounds.push(b);
  }
  const startBars = [0, ...bounds];

  // 5. per-section stats and labels
  const stats = startBars.map((s, i) => {
    const e = i + 1 < startBars.length ? startBars[i + 1] : nBars;
    const idx = Array.from({ length: Math.max(1, e - s) }, (_, k) => s + k);
    const l = idx.map((b) => Math.max(loud[b], silentCut));
    const meanL = mean(l);
    let slope = 0;
    if (idx.length > 1) {
      const xm = (idx.length - 1) / 2;
      let num = 0, den = 0;
      l.forEach((v, k) => { num += (k - xm) * (v - meanL); den += (k - xm) ** 2; });
      slope = den > 0 ? num / den : 0;
    }
    return {
      loud: meanL, slope, lowZ: mean(idx.map((b) => lowZ[b])),
      silentFrac: idx.filter((b) => silent[b]).length / idx.length,
    };
  });
  const loudVals = stats.map((s) => s.loud);
  const loudHi = percentile(loudVals, 0.7), loudLo = percentile(loudVals, 0.35), loudMid = percentile(loudVals, 0.5);

  const labelOf = (i: number): { label: SectionLabel; confidence: number } => {
    const s = stats[i];
    const last = i === stats.length - 1;
    if (s.silentFrac >= 0.5) return { label: 'break', confidence: 0.9 };
    if (i === 0) return { label: 'intro', confidence: 0.6 };
    if (last && s.loud <= loudMid) return { label: 'outro', confidence: 0.6 };
    if (s.loud >= loudHi) return { label: s.lowZ >= 0 ? 'drop' : 'chorus', confidence: clamp01(0.5 + Math.min(0.3, (s.loud - loudHi) / 20)) };
    if (s.slope >= 0.15 && !last && stats[i + 1].loud >= loudHi) return { label: 'build', confidence: 0.5 };
    if (s.loud <= loudLo && s.lowZ < 0) return { label: 'break', confidence: 0.4 };
    return { label: 'verse', confidence: 0.4 };
  };

  return startBars.map((b, i) => ({ start: i === 0 ? 0 : tempo.offset + b * bl, ...labelOf(i) }));
}
