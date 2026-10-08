import type { CutEvery, Cuts, Tempo } from '../model/types';
import type { AnalysisResult } from '../analysis/types';
import { beatLength } from '../analysis/tempoMath';
import { positionAt } from '../direction/clock';
import type { DirectionClock } from '../direction/clock';
import type { Marker } from '../model/markers';

export interface CutPlan { times: number[]; ids: string[] }
export const EMPTY_PLAN: CutPlan = { times: [], ids: [] };

const GRID_BEATS: Record<string, number> = { beat: 1, '2beats': 2, bar: 4, '2bars': 8, '4bars': 16 };

/** Times of Cut point markers strictly inside (from, to). */
export function cutMarkerTimes(markers: readonly Marker[], from: number, to: number): number[] {
  const out: number[] = [];
  for (const m of markers) if (m.kind === 'point' && m.action === 'cut' && m.t > from + 1e-9 && m.t < to) out.push(m.t);
  return out;
}

function spaced(times: number[], minGap: number, from: number): number[] {
  const out: number[] = [];
  let last = from;
  for (const t of times) if (t - last >= minGap - 1e-9) { out.push(t); last = t; }
  return out;
}

/** The Markers trigger cuts only at Cut markers; any other trigger also cuts at them, its own times yielding within the minimum gap. */
export function cutTimes(cuts: Cuts, analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number, markers: readonly Marker[] = []): number[] {
  if (!cuts.enabled) return [];
  const forced = spaced(cutMarkerTimes(markers, from, to), cuts.minGap, from);
  if (cuts.every === 'marker') return forced;
  const base = triggerTimes(cuts.every, cuts.minGap, analysis, tempo, from, to);
  if (forced.length === 0) return base;
  const kept = base.filter((b) => forced.every((f) => Math.abs(b - f) >= cuts.minGap - 1e-9));
  return [...kept, ...forced].sort((a, b) => a - b);
}

export function triggerTimes(every: CutEvery, minGap: number, analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number): number[] {
  let candidates: number[] = [];
  const beats = GRID_BEATS[every];
  if (beats !== undefined) {
    if (!tempo) return [];
    const period = beats * beatLength(tempo.bpm);
    if (!(period > 0 && isFinite(period))) return [];
    const k0 = Math.ceil((from - tempo.offset) / period - 1e-9);
    for (let k = k0; ; k++) {
      const t = tempo.offset + k * period;
      if (t >= to - 1e-9) break;
      candidates.push(t);
    }
  } else if (every === 'kick' || every === 'snare') {
    if (!analysis) return [];
    candidates = analysis.hits[every].map((h) => h.t);
  }
  const out: number[] = [];
  let last = from;
  for (const t of candidates) {
    if (!(t > from + 1e-9 && t < to)) continue;
    if (t - last >= minGap - 1e-9) { out.push(t); last = t; }
  }
  return out;
}

export function cutIndexAt(times: number[], t: number): number {
  let lo = 0, hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t + 1e-6) lo = mid + 1; else hi = mid;
  }
  return lo;
}

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(pool: string[], seed: number): string[] {
  const rnd = mulberry32(seed);
  const a = pool.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function buildCutPlan(cuts: Cuts, usablePool: string[], analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number, markers: readonly Marker[] = []): CutPlan {
  const n = usablePool.length;
  if (n < 2) return EMPTY_PLAN;
  const times = cutTimes(cuts, analysis, tempo, from, to, markers);
  if (times.length === 0) return EMPTY_PLAN;
  const need = times.length + 1;
  const ids: string[] = [];
  if (cuts.order === 'sequence') {
    for (let i = 0; i < need; i++) ids.push(usablePool[i % n]);
  } else {
    for (let lap = 0; ids.length < need; lap++) {
      const l = shuffled(usablePool, cuts.seed * 7919 + lap);
      if (lap > 0 && l[0] === ids[ids.length - 1]) [l[0], l[1]] = [l[1], l[0]];
      ids.push(...l);
    }
    ids.length = need;
  }
  return { times, ids };
}

export interface BgFrame { t: number; clipStart: number; clipT: number }

export function backgroundAt(plan: CutPlan, fallbackId: string | null, playback: Cuts['playback'], f: BgFrame, clock: DirectionClock | null = null): { mediaId: string | null; layerTime: number } {
  if (clock) {
    const x = f.clipStart + f.clipT;
    if (plan.ids.length === 0) return { mediaId: fallbackId, layerTime: positionAt(clock, x) };
    const n = cutIndexAt(plan.times, f.t);
    const lastCut = n === 0 ? f.clipStart : plan.times[n - 1];
    const layerTime = playback === 'running' ? positionAt(clock, x) : positionAt(clock, x) - positionAt(clock, lastCut);
    return { mediaId: plan.ids[n], layerTime };
  }
  if (plan.ids.length === 0) return { mediaId: fallbackId, layerTime: f.clipT };
  const n = cutIndexAt(plan.times, f.t);
  const layerTime = playback === 'running' ? f.clipT : Math.max(0, f.t - (n === 0 ? f.clipStart : plan.times[n - 1]));
  return { mediaId: plan.ids[n], layerTime };
}

export function upcomingBackground(plan: CutPlan, playback: Cuts['playback'], f: BgFrame, lookahead: number, clock: DirectionClock | null = null): { mediaId: string; layerTime: number } | null {
  const n = cutIndexAt(plan.times, f.t);
  const next = plan.times[n];
  if (next === undefined || next - f.t > lookahead) return null;
  // Restart: the new clip shows its frozen head (position 0) first, so the prefetch target stays time 0 even when the position then turns negative.
  return { mediaId: plan.ids[n + 1], layerTime: playback === 'running' ? (clock ? positionAt(clock, next) : next - f.clipStart) : 0 };
}
