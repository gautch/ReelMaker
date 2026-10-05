import { newMappingId, presetReaction } from '../model/reactionPresets';
import type { DialId, Mapping, Project, Reaction, ReactionPreset, SignalSource, TextSwapMode } from '../model/types';

export const setPreset = (_r: Reaction, p: Exclude<ReactionPreset, 'custom'>): Reaction => presetReaction(p);

export const editMapping = (r: Reaction, id: string, patch: Partial<Omit<Mapping, 'id'>>): Reaction => ({
  ...r, preset: 'custom', mappings: r.mappings.map((m) => (m.id === id ? { ...m, ...patch } : m)),
});

export const addMapping = (r: Reaction, dial: DialId, source: SignalSource = 'kick'): Reaction => ({
  ...r, preset: 'custom',
  mappings: [...r.mappings, { id: newMappingId(), dial, source, amount: 0.6, curve: 'linear', attack: 0, release: 0.15, threshold: 0, invert: false }],
});

export const removeMapping = (r: Reaction, id: string): Reaction => ({ ...r, preset: 'custom', mappings: r.mappings.filter((m) => m.id !== id) });

export const setTextSwap = (r: Reaction, textSwap: TextSwapMode): Reaction => ({ ...r, preset: 'custom', textSwap });

export const usableAlternates = (p: Project): string[] => p.textAlternates.map((s) => s.trim()).filter(Boolean);
