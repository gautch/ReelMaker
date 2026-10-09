import { barLength } from '../analysis/tempoMath';
import type { AnalysisResult } from '../analysis/types';
import type { DialId, Reaction, Tempo } from '../model/types';
import { mappingValue } from './mapping';
import { markerPulse, signalFn } from './signals';

export const DIAL_SCALE: Record<DialId, number> = { darken: 0.5, flash: 0.6, zoom: 0.08, textScale: 0.5, waveGain: 1, textNudge: 0.03 };
export const DIAL_LIMIT: Record<DialId, number> = { darken: 0.35, flash: 0.6, zoom: 0.08, textScale: 1.5, waveGain: 1, textNudge: 0.05 };

export interface Modulation { deltas: Record<DialId, number>; textSwapIndex: number }

export const ZERO_MODULATION: Modulation = Object.freeze({
  deltas: Object.freeze({ darken: 0, flash: 0, zoom: 0, textScale: 0, waveGain: 0, textNudge: 0 }),
  textSwapIndex: 0,
});

/** What markers feed the reaction layer: point marker times in the clip (the Marker source) and next-line count. */
export interface MarkerSignals { pulses: readonly number[]; nextLines: number }
export const NO_MARKER_SIGNALS: MarkerSignals = Object.freeze({ pulses: Object.freeze([]) as readonly number[], nextLines: 0 });

const KICK_GAP = 0.4;
/** A kick within this distance of the clip start is the opening kick: it keeps the title (and starts the gap) but does not swap. */
const KICK_OPEN = 0.05;

function swapCount(reaction: Reaction, analysis: AnalysisResult, tempo: Tempo | null, t: number, clipStart: number): number | null {
  if (reaction.textSwap === 'kick') {
    let count = 0, last = -Infinity;
    for (const h of analysis.hits.kick) {
      if (h.t > t) break;
      if (h.t - clipStart < KICK_OPEN) {
        if (h.t - clipStart > -KICK_OPEN) last = h.t; // the opening kick
        continue;
      }
      if (h.t - last >= KICK_GAP) { count++; last = h.t; }
    }
    return count;
  }
  if (!tempo) return null;
  const len = barLength(tempo.bpm);
  const firstBar = tempo.offset + Math.ceil((clipStart - tempo.offset) / len - 1e-9) * len;
  const bars = Math.max(0, Math.floor((t - firstBar) / len + 1e-9));
  return reaction.textSwap === '2bars' ? Math.floor(bars / 2) : bars;
}

export function reactionAt(reaction: Reaction, analysis: AnalysisResult | null, tempo: Tempo | null, alternateCount: number, t: number, clipStart = 0, marks: MarkerSignals = NO_MARKER_SIGNALS): Modulation {
  if (!analysis && marks.pulses.length === 0 && marks.nextLines === 0) return ZERO_MODULATION;
  const sums: Record<DialId, number> = { darken: 0, flash: 0, zoom: 0, textScale: 0, waveGain: 0, textNudge: 0 };
  for (const m of reaction.mappings) {
    const fn = analysis ? signalFn(m.source, analysis, tempo, marks.pulses) : m.source === 'marker' ? (x: number) => markerPulse(marks.pulses, x) : null;
    if (!fn) continue;
    sums[m.dial] += mappingValue(m, fn, t) * DIAL_SCALE[m.dial];
  }
  const deltas = { ...sums };
  (Object.keys(deltas) as DialId[]).forEach((d) => { deltas[d] = Math.min(DIAL_LIMIT[d], deltas[d]); });
  let textSwapIndex = 0;
  if (alternateCount > 0) {
    const count = analysis && reaction.textSwap !== 'off' ? swapCount(reaction, analysis, tempo, t, clipStart) ?? 0 : 0;
    textSwapIndex = (count + marks.nextLines) % (alternateCount + 1);
  }
  return { deltas, textSwapIndex };
}
