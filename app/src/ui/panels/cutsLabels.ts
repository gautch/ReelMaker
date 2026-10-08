import type { CutEvery, CutTrigger, Cuts } from '../../model/types';

export const CUT_EVERY: { id: CutEvery; label: string }[] = [
  { id: 'beat', label: 'Beat' }, { id: '2beats', label: '2 beats' }, { id: 'bar', label: 'Bar' }, { id: '2bars', label: '2 bars' },
  { id: '4bars', label: '4 bars' }, { id: 'kick', label: 'Kick' }, { id: 'snare', label: 'Snare' },
];

// The Cut every options; the Direction select keeps CUT_EVERY (markers do not drive direction).
export const CUT_TRIGGERS: { id: CutTrigger; label: string }[] = [...CUT_EVERY, { id: 'marker', label: 'Markers' }];

export const ORDERS: { id: Cuts['order']; label: string }[] = [
  { id: 'sequence', label: 'Sequence' }, { id: 'shuffle', label: 'Shuffle' },
];

export const PLAYBACKS: { id: Cuts['playback']; label: string }[] = [
  { id: 'running', label: 'Keep running' }, { id: 'restart', label: 'Restart at each cut' },
];
