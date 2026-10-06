export const LOW_CONFIDENCE = 0.6;
type Stage = 'spectrum' | 'stems' | 'tempo' | 'hits' | 'sections';

export function confidenceState(conf: number | null, userSet: boolean): 'user' | 'ok' | 'low' | 'none' {
  if (userSet) return 'user';
  if (conf === null) return 'none';
  return conf < LOW_CONFIDENCE ? 'low' : 'ok';
}

const LABELS: Record<Stage, string> = { spectrum: 'Reading audio', stems: 'Reading stems', tempo: 'Finding tempo', hits: 'Finding drum hits', sections: 'Finding sections' };
export const stageLabel = (s: Stage) => LABELS[s];

const WEIGHTS: Record<Stage, [number, number]> = { spectrum: [0, 0.7], stems: [0.7, 0], tempo: [0.7, 0.1], hits: [0.8, 0.1], sections: [0.9, 0.1] };
// With stems, reading the mix takes a smaller share so the stems stage fits before the tempo stage.
const WEIGHTS_WITH_STEMS: Record<Stage, [number, number]> = { ...WEIGHTS, spectrum: [0, 0.4], stems: [0.4, 0.3] };
export function overallProgress(stage: Stage, fraction: number, withStems = false): number {
  const [base, weight] = (withStems ? WEIGHTS_WITH_STEMS : WEIGHTS)[stage];
  return base + weight * Math.max(0, Math.min(1, fraction));
}

/** The 'from drums stem' / 'from the mix' line shows only for a detected (not user-set) tempo and when stems are in use. */
export const showTempoSource = (userEdited: boolean, stemCount: number): boolean => !userEdited && stemCount > 0;
