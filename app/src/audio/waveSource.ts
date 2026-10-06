import { STEM_IDS, STEM_LABELS, type StemId } from '../model/stems';
import type { Peaks } from './peaks';

export type WaveSource = 'mix' | StemId;
type LoadedStems = Partial<Record<StemId, { peaks: Peaks }>>;

/** The source actually used: a stem only when it is loaded, otherwise the mix. */
export function effectiveWaveSource(source: WaveSource, stems: Partial<Record<StemId, unknown>>): WaveSource {
  return source !== 'mix' && stems[source] ? source : 'mix';
}

/**
 * Peaks for the video waveform. Returns the loaded stem's own peaks object, otherwise the very same mix
 * peaks object that was passed in, so identity-keyed caches stay valid.
 */
export function peaksForWaveform(source: WaveSource, mixPeaks: Peaks, stems: LoadedStems): Peaks {
  return source !== 'mix' ? stems[source]?.peaks ?? mixPeaks : mixPeaks;
}

/** Choices for the Waveform source control: Mix, then the loaded stems in stem order. */
export function waveSourceOptions(stems: Partial<Record<StemId, unknown>>): { id: WaveSource; label: string }[] {
  return [{ id: 'mix', label: 'Mix' }, ...STEM_IDS.filter((id) => stems[id]).map((id) => ({ id, label: STEM_LABELS[id] }))];
}
