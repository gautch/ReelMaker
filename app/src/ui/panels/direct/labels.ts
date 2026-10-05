import type { Curve, DialId, ReactionPreset, SignalSource, TextSwapMode } from '../../../model/types';

export const DIALS: { id: DialId; label: string }[] = [
  { id: 'darken', label: 'Overlay darkness' }, { id: 'flash', label: 'Flash' }, { id: 'zoom', label: 'Zoom punch' },
  { id: 'textScale', label: 'Text scale' }, { id: 'waveGain', label: 'Waveform response' },
];

export const SOURCES: { id: SignalSource; label: string }[] = [
  { id: 'kick', label: 'Kick' }, { id: 'snare', label: 'Snare' }, { id: 'hat', label: 'Hat' },
  { id: 'low', label: 'Low energy' }, { id: 'mid', label: 'Mid energy' }, { id: 'high', label: 'High energy' },
  { id: 'beatPhase', label: 'Beat phase' }, { id: 'barPhase', label: 'Bar phase' },
];

export const PRESETS: { id: Exclude<ReactionPreset, 'custom'>; label: string }[] = [
  { id: 'off', label: 'Off' }, { id: 'subtle', label: 'Subtle' }, { id: 'punchy', label: 'Punchy' }, { id: 'heavy', label: 'Heavy' },
];

export const CURVES: { id: Curve; label: string }[] = [
  { id: 'linear', label: 'Linear' }, { id: 'ease', label: 'Ease' }, { id: 'exp', label: 'Exponential' },
];

export const TEXT_SWAP_MODES: { id: TextSwapMode; label: string }[] = [
  { id: 'off', label: 'Off' }, { id: 'bar', label: 'Every bar' }, { id: '2bars', label: 'Every 2 bars' }, { id: 'kick', label: 'Each kick' },
];
