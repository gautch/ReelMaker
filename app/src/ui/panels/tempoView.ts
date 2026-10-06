export const LOW_CONFIDENCE = 0.6;
type Stage = 'spectrum' | 'stems' | 'tempo' | 'hits' | 'sections';

export function confidenceState(conf: number | null, userSet: boolean): 'user' | 'ok' | 'low' | 'none' {
  if (userSet) return 'user';
  if (conf === null) return 'none';
  return conf < LOW_CONFIDENCE ? 'low' : 'ok';
}

const LABELS: Record<Stage, string> = { spectrum: 'Reading audio', stems: 'Reading stems', tempo: 'Finding tempo', hits: 'Finding drum hits', sections: 'Finding sections' };
export const stageLabel = (s: Stage) => LABELS[s];

// Without stems the bar steps from 0.6 to 0.7 when the tempo stage starts.
const WEIGHTS: Record<Stage, [number, number]> = { spectrum: [0, 0.6], stems: [0.6, 0.1], tempo: [0.7, 0.1], hits: [0.8, 0.1], sections: [0.9, 0.1] };
export function overallProgress(stage: Stage, fraction: number): number {
  const [base, weight] = WEIGHTS[stage];
  return base + weight * Math.max(0, Math.min(1, fraction));
}
