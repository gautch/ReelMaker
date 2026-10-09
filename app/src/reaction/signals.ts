import { barLength } from '../analysis/tempoMath';
import type { AnalysisResult, Hit } from '../analysis/types';
import type { SignalSource, Tempo } from '../model/types';
import type { StemId } from '../model/stems';

export const HIT_DECAY = { kick: 0.18, snare: 0.14, hat: 0.06 } as const;

export function hitEnvelope(hits: Hit[], t: number, decay: number): number {
  let lo = 0, hi = hits.length - 1, idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (hits[mid].t <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (idx < 0) return 0;
  return hits[idx].strength * Math.exp(-(t - hits[idx].t) / decay);
}

export const STEM_OF_SOURCE: Record<'drumsLevel' | 'bassLevel' | 'vocalsLevel' | 'otherLevel', StemId> = {
  drumsLevel: 'drums', bassLevel: 'bass', vocalsLevel: 'vocals', otherLevel: 'other',
};

export function curveAt(values: Float32Array, rate: number, t0: number, t: number): number {
  if (values.length === 0) return 0;
  const x = Math.min(values.length - 1, Math.max(0, (t - t0) * rate));
  const i = Math.floor(x);
  const j = Math.min(values.length - 1, i + 1);
  return values[i] + (values[j] - values[i]) * (x - i);
}

export function phase(tempo: Tempo, t: number, unit: 'beat' | 'bar'): number {
  const len = unit === 'beat' ? 60 / tempo.bpm : barLength(tempo.bpm);
  const x = (t - tempo.offset) / len;
  return x - Math.floor(x);
}

/** The Marker source: value 1 for this long after every point marker in the clip. */
export const MARKER_PULSE = 0.05;

/** Precondition: times are sorted ascending. */
export function markerPulse(times: readonly number[], t: number): number {
  let lo = 0, hi = times.length - 1, idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return idx >= 0 && t - times[idx] < MARKER_PULSE ? 1 : 0;
}

export function signalFn(source: SignalSource, a: AnalysisResult, tempo: Tempo | null, pulses: readonly number[] = []): ((t: number) => number) | null {
  switch (source) {
    case 'kick': case 'snare': case 'hat': return (t) => hitEnvelope(a.hits[source], t, HIT_DECAY[source]);
    case 'low': case 'mid': case 'high': return (t) => curveAt(a.energy[source], a.energy.rate, a.energy.t0, t);
    case 'drumsLevel': case 'bassLevel': case 'vocalsLevel': case 'otherLevel': {
      const c = a.stemLevels?.[STEM_OF_SOURCE[source]];
      return c && c.values.length > 0 ? (t) => curveAt(c.values, c.rate, c.t0, t) : null;
    }
    case 'beatPhase': return tempo ? (t) => phase(tempo, t, 'beat') : null;
    case 'barPhase': return tempo ? (t) => phase(tempo, t, 'bar') : null;
    case 'marker': return (t) => markerPulse(pulses, t);
  }
}
