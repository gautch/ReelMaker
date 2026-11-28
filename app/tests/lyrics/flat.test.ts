import { describe, expect, it } from 'vitest';
import { DEFAULT_FLAT, FLAT_FONTS, clampFlat } from '../../src/lyrics/flat';

describe('clampFlat', () => {
  it('starts as white Inter with a thin black outline and no box', () => {
    expect(DEFAULT_FLAT).toEqual({ font: 'inter', text: '#ffffff', outline: '#000000', box: '#000000', glow: '#ffd54a', outlineWidth: 30, boxOn: false, boxOpacity: 60, glowAmount: 0, light: 0, gloss: 0 });
  });
  it('turns junk into the defaults and keeps good fields', () => {
    for (const bad of [undefined, null, 'x', 5, []]) expect(clampFlat(bad)).toEqual(DEFAULT_FLAT);
    expect(clampFlat({ font: 'comic', text: 'red', outline: '#12ABef', outlineWidth: 500, boxOn: 'yes', boxOpacity: -1, glowAmount: NaN, light: 40 }))
      .toEqual({ ...DEFAULT_FLAT, outline: '#12abef', outlineWidth: 100, boxOpacity: 0, light: 40 });
    expect(clampFlat({ font: 'oswald', boxOn: true })).toEqual({ ...DEFAULT_FLAT, font: 'oswald', boxOn: true });
  });
  it('offers each font once', () => {
    expect(FLAT_FONTS.map((f) => f.id)).toEqual(['inter', 'oswald', 'merriweather', 'montserrat', 'anton', 'lobster']);
  });
});
