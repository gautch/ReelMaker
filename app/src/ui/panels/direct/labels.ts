import type { StemId } from '../../../model/stems';
import type { Curve, DialId, ReactionPreset, SignalSource, TextSwapMode } from '../../../model/types';
import { STEM_OF_SOURCE } from '../../../reaction/signals';

export const DIALS: { id: DialId; label: string }[] = [
  { id: 'darken', label: 'Overlay darkness' }, { id: 'flash', label: 'Flash' }, { id: 'zoom', label: 'Zoom punch' },
  { id: 'textScale', label: 'Text scale' }, { id: 'waveGain', label: 'Waveform response' },
  { id: 'textNudge', label: 'Text nudge' },
];

export const SOURCES: { id: SignalSource; label: string }[] = [
  { id: 'kick', label: 'Kick' }, { id: 'snare', label: 'Snare' }, { id: 'hat', label: 'Hat' },
  { id: 'low', label: 'Low energy' }, { id: 'mid', label: 'Mid energy' }, { id: 'high', label: 'High energy' },
  { id: 'beatPhase', label: 'Beat phase' }, { id: 'barPhase', label: 'Bar phase' }, { id: 'marker', label: 'Marker' },
  { id: 'drumsLevel', label: 'Drums level' }, { id: 'bassLevel', label: 'Bass level' },
  { id: 'vocalsLevel', label: 'Vocals level' }, { id: 'otherLevel', label: 'Other level' },
];

const stemOf = (source: SignalSource): StemId | null => (source in STEM_OF_SOURCE ? STEM_OF_SOURCE[source as keyof typeof STEM_OF_SOURCE] : null);

/** True when the source is a stem level whose stem is not loaded (the mapping then contributes 0). */
export function unloadedStemSource(source: SignalSource, loaded: Partial<Record<StemId, unknown>>): boolean {
  const stem = stemOf(source);
  return stem !== null && !loaded[stem];
}

/** Sources offered in a row's picker: level sources only for loaded stems, plus the row's current source. */
export function sourceOptions(loaded: Partial<Record<StemId, unknown>>, current?: SignalSource): { id: SignalSource; label: string }[] {
  return SOURCES.filter((s) => s.id === current || !unloadedStemSource(s.id, loaded));
}

export const PRESETS: { id: Exclude<ReactionPreset, 'custom'>; label: string }[] = [
  { id: 'off', label: 'Off' }, { id: 'subtle', label: 'Subtle' }, { id: 'punchy', label: 'Punchy' }, { id: 'heavy', label: 'Heavy' },
];

export const CURVES: { id: Curve; label: string }[] = [
  { id: 'linear', label: 'Linear' }, { id: 'ease', label: 'Ease' }, { id: 'exp', label: 'Exponential' },
];

export const TEXT_SWAP_MODES: { id: TextSwapMode; label: string }[] = [
  { id: 'off', label: 'Off' }, { id: 'bar', label: 'Every bar' }, { id: '2bars', label: 'Every 2 bars' }, { id: 'kick', label: 'Each kick' },
];
