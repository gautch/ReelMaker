import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import { presetReaction } from '../src/model/reactionPresets';
import { addMapping, editMapping, removeMapping, setPreset, setTextSwap, usableAlternates } from '../src/reaction/edit';

describe('reaction presets', () => {
  it('off has no mappings, others have some', () => {
    expect(presetReaction('off').mappings).toHaveLength(0);
    for (const p of ['subtle', 'punchy', 'heavy'] as const) expect(presetReaction(p).mappings.length).toBeGreaterThan(0);
  });
  it('mapping ids are unique within a preset and across calls', () => {
    const a = presetReaction('heavy'), b = presetReaction('heavy');
    const ids = [...a.mappings, ...b.mappings].map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('all values are in range', () => {
    for (const p of ['subtle', 'punchy', 'heavy'] as const) for (const m of presetReaction(p).mappings) {
      expect(m.amount).toBeGreaterThanOrEqual(0); expect(m.amount).toBeLessThanOrEqual(1);
      expect(m.threshold).toBeGreaterThanOrEqual(0); expect(m.threshold).toBeLessThan(1);
      expect(m.attack).toBeGreaterThanOrEqual(0); expect(m.release).toBeGreaterThanOrEqual(0);
    }
  });
  it('new projects start on subtle', () => {
    expect(defaultProject.reaction.preset).toBe('subtle');
    expect(defaultProject.reaction.mappings.length).toBeGreaterThan(0);
    expect(defaultProject.textAlternates).toEqual(['', '']);
  });
});

describe('reaction edit helpers', () => {
  const base = presetReaction('punchy');
  it('editing a mapping marks the reaction custom and leaves others alone', () => {
    const id = base.mappings[0].id;
    const r = editMapping(base, id, { amount: 0.1 });
    expect(r.preset).toBe('custom');
    expect(r.mappings[0].amount).toBe(0.1);
    expect(r.mappings[1]).toEqual(base.mappings[1]);
  });
  it('add and remove', () => {
    const added = addMapping(base, 'flash', 'hat');
    expect(added.preset).toBe('custom');
    expect(added.mappings).toHaveLength(base.mappings.length + 1);
    const m = added.mappings[added.mappings.length - 1];
    expect(m).toMatchObject({ dial: 'flash', source: 'hat', invert: false, curve: 'linear' });
    expect(removeMapping(added, m.id).mappings).toHaveLength(base.mappings.length);
  });
  it('setPreset replaces mappings and textSwap', () => {
    const r = setPreset(setTextSwap(base, 'bar'), 'off');
    expect(r.preset).toBe('off'); expect(r.mappings).toHaveLength(0); expect(r.textSwap).toBe('off');
  });
  it('usableAlternates drops blank lines', () => {
    expect(usableAlternates({ ...defaultProject, textAlternates: ['  ', 'ARTIST'] })).toEqual(['ARTIST']);
  });
});
