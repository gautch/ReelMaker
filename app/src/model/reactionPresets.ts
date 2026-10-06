import type { DialId, Mapping, Reaction, SignalSource } from './types';

let counter = 0;
export const newMappingId = () => `m${++counter}`;

// After loading a project, make newMappingId() exceed every loaded `m<N>` id. Never lowers the counter; ignores suffixes above 1e9 (a huge counter would stop ++ from changing it).
export function reseedMappingIds(mappings: { id: string }[]): void {
  for (const mp of mappings) {
    const hit = /^m(\d+)$/.exec(mp.id);
    if (hit && Number(hit[1]) <= 1e9) counter = Math.max(counter, Number(hit[1]));
  }
}

const m = (dial: DialId, source: SignalSource, amount: number, release: number, extra: Partial<Mapping> = {}): Mapping => ({
  id: newMappingId(), dial, source, amount, curve: 'linear', attack: 0, release, threshold: 0, invert: false, ...extra,
});

export function presetReaction(p: 'off' | 'subtle' | 'punchy' | 'heavy'): Reaction {
  switch (p) {
    case 'off':
      return { preset: 'off', mappings: [], textSwap: 'off' };
    case 'subtle':
      return { preset: 'subtle', textSwap: 'off', mappings: [
        m('darken', 'low', 0.3, 0.25), m('zoom', 'kick', 0.5, 0.15), m('flash', 'snare', 0.25, 0.12),
      ] };
    case 'punchy':
      return { preset: 'punchy', textSwap: 'off', mappings: [
        m('zoom', 'kick', 1, 0.18), m('flash', 'kick', 0.6, 0.1), m('darken', 'low', 0.4, 0.25),
        m('textScale', 'snare', 0.6, 0.15), m('waveGain', 'hat', 0.6, 0.08),
      ] };
    case 'heavy':
      return { preset: 'heavy', textSwap: 'off', mappings: [
        m('zoom', 'kick', 1, 0.2), m('flash', 'kick', 1, 0.12), m('darken', 'low', 0.6, 0.3),
        m('textScale', 'snare', 1, 0.18), m('waveGain', 'hat', 1, 0.1),
        m('darken', 'barPhase', 0.25, 0.05, { curve: 'exp' }),
      ] };
  }
}
