import { describe, it, expect } from 'vitest';
import { CURVES, DIALS, PRESETS, SOURCES, TEXT_SWAP_MODES } from '../src/ui/panels/direct/labels';
import { presetReaction } from '../src/model/reactionPresets';

describe('direct labels', () => {
  it('cover every dial, source, preset, curve and swap mode', () => {
    expect(DIALS.map((d) => d.id)).toEqual(['darken', 'flash', 'zoom', 'textScale', 'waveGain']);
    expect(SOURCES.map((s) => s.id)).toEqual(['kick', 'snare', 'hat', 'low', 'mid', 'high', 'beatPhase', 'barPhase']);
    expect(PRESETS.map((p) => p.id)).toEqual(['off', 'subtle', 'punchy', 'heavy']);
    expect(CURVES.map((c) => c.id)).toEqual(['linear', 'ease', 'exp']);
    expect(TEXT_SWAP_MODES.map((m) => m.id)).toEqual(['off', 'bar', '2bars', 'kick']);
  });
  it('every preset mapping uses a known dial and source', () => {
    const dials = new Set(DIALS.map((d) => d.id)), sources = new Set(SOURCES.map((s) => s.id));
    for (const p of ['subtle', 'punchy', 'heavy'] as const) for (const m of presetReaction(p).mappings) {
      expect(dials.has(m.dial)).toBe(true); expect(sources.has(m.source)).toBe(true);
    }
  });
});
