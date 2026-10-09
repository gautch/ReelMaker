import { describe, it, expect } from 'vitest';
import { CURVES, DIALS, PRESETS, SOURCES, TEXT_SWAP_MODES, sourceOptions, unloadedStemSource } from '../src/ui/panels/direct/labels';
import { presetReaction } from '../src/model/reactionPresets';

describe('direct labels', () => {
  it('cover every dial, source, preset, curve and swap mode', () => {
    expect(DIALS.map((d) => d.id)).toEqual(['darken', 'flash', 'zoom', 'textScale', 'waveGain', 'textNudge']);
    expect(DIALS[DIALS.length - 1]).toEqual({ id: 'textNudge', label: 'Text nudge' });
    expect(SOURCES.map((s) => s.id)).toEqual(['kick', 'snare', 'hat', 'low', 'mid', 'high', 'beatPhase', 'barPhase', 'marker', 'drumsLevel', 'bassLevel', 'vocalsLevel', 'otherLevel']);
    expect(SOURCES[8]).toEqual({ id: 'marker', label: 'Marker' });
    expect(SOURCES.slice(9).map((s) => s.label)).toEqual(['Drums level', 'Bass level', 'Vocals level', 'Other level']);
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

describe('sourceOptions', () => {
  const base = ['kick', 'snare', 'hat', 'low', 'mid', 'high', 'beatPhase', 'barPhase', 'marker'];
  it('hides every level source with no stems loaded', () => {
    expect(sourceOptions({}).map((s) => s.id)).toEqual(base);
  });
  it('lists a level source only when its stem is loaded', () => {
    expect(sourceOptions({ bass: true, other: true }).map((s) => s.id)).toEqual([...base, 'bassLevel', 'otherLevel']);
  });
  it('keeps the source the row already uses', () => {
    expect(sourceOptions({}, 'vocalsLevel').map((s) => s.id)).toEqual([...base, 'vocalsLevel']);
    expect(sourceOptions({ drums: true }, 'kick').map((s) => s.id)).toEqual([...base, 'drumsLevel']);
  });
});

describe('unloadedStemSource', () => {
  it('is true only for a level source whose stem is not loaded', () => {
    expect(unloadedStemSource('bassLevel', {})).toBe(true);
    expect(unloadedStemSource('bassLevel', { bass: true })).toBe(false);
    expect(unloadedStemSource('kick', {})).toBe(false);
    expect(unloadedStemSource('barPhase', {})).toBe(false);
  });
});
