import type { Cuts, Tempo } from '../model/types';
import type { AnalysisResult } from '../analysis/types';
import type { Marker } from '../model/markers';
import { buildCutPlan, EMPTY_PLAN, type CutPlan } from './schedule';

export function usablePool(cuts: Cuts, media: { id: string }[]): string[] {
  const have = new Set(media.map((m) => m.id));
  return cuts.pool.filter((id) => have.has(id));
}

// One shared empty list, so callers that pass no markers keep hitting the memo.
const NO_MARKERS: readonly Marker[] = [];

export function createPlanner(): (cuts: Cuts, media: { id: string }[], analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number, markers?: readonly Marker[]) => CutPlan {
  let key: { cuts: Cuts; analysis: AnalysisResult | null; tempo: Tempo | null; from: number; to: number; pool: string[]; markers: readonly Marker[] } | null = null;
  let cached: CutPlan | null = null;
  return (cuts, media, analysis, tempo, from, to, markers: readonly Marker[] = NO_MARKERS) => {
    if (!cuts.enabled) return EMPTY_PLAN;
    const pool = usablePool(cuts, media);
    if (cached && key && key.cuts === cuts && key.analysis === analysis && key.tempo === tempo && key.from === from && key.to === to && key.markers === markers
      && key.pool.length === pool.length && key.pool.every((id, i) => id === pool[i])) return cached;
    key = { cuts, analysis, tempo, from, to, pool, markers };
    cached = buildCutPlan(cuts, pool, analysis, tempo, from, to, markers);
    return cached;
  };
}

export function summarizePlan(plan: CutPlan, poolSize: number, clipDur: number): string {
  if (plan.ids.length === 0) return 'No cuts';
  return `${poolSize} clip${poolSize === 1 ? '' : 's'}, a cut about every ${(clipDur / (plan.times.length + 1)).toFixed(1)} s`;
}
