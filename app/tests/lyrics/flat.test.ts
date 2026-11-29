import { describe, expect, it } from 'vitest';
import { DEFAULT_FLAT, FLAT_FONTS, STAMP_FLAT, clampFlat, wearAt } from '../../src/lyrics/flat';

describe('clampFlat', () => {
  it('starts as white Inter with a thin black outline and no box', () => {
    expect(DEFAULT_FLAT).toEqual({ font: 'inter', text: '#ffffff', outline: '#000000', box: '#000000', glow: '#ffd54a', outlineWidth: 30, boxOn: false, boxOpacity: 60, glowAmount: 0, light: 0, gloss: 0, wear: 0, overspray: 0, flicker: true, stamp: false });
  });
  it('turns junk into the defaults and keeps good fields', () => {
    for (const bad of [undefined, null, 'x', 5, []]) expect(clampFlat(bad)).toEqual(DEFAULT_FLAT);
    expect(clampFlat({ font: 'comic', text: 'red', outline: '#12ABef', outlineWidth: 500, boxOn: 'yes', boxOpacity: -1, glowAmount: NaN, light: 40 }))
      .toEqual({ ...DEFAULT_FLAT, outline: '#12abef', outlineWidth: 100, boxOpacity: 0, light: 40 });
    expect(clampFlat({ font: 'oswald', boxOn: true })).toEqual({ ...DEFAULT_FLAT, font: 'oswald', boxOn: true });
  });
  it('offers each font once', () => {
    expect(FLAT_FONTS.map((f) => f.id)).toEqual(['inter', 'oswald', 'merriweather', 'montserrat', 'anton', 'lobster', 'stardos', 'saira-stencil']);
  });
});

describe('wearAt', () => {
  const worn = { ...DEFAULT_FLAT, wear: 40, overspray: 60 };
  it('adds none at 0, however intense, and more with intensity, never past full', () => {
    expect(wearAt(DEFAULT_FLAT, 1, 3, 'a')).toMatchObject({ wear: 0, spray: 0 });
    expect(wearAt(worn, 0, 3, 'a')).toMatchObject({ wear: 0.4, spray: 0.6 });
    expect(wearAt(worn, 1, 3, 'a').wear).toBeCloseTo(0.6);
    expect(wearAt(worn, 1, 3, 'a').spray).toBeCloseTo(0.9);
    expect(wearAt({ ...worn, wear: 100 }, 1, 3, 'a').wear).toBe(1);
  });
  it('jumps about eight times a second with flicker, the same way every time', () => {
    const seed = (t: number) => wearAt(worn, 0, t, 'hello').seed;
    expect(seed(1.01)).toBe(seed(1.1));
    expect(seed(1.01)).not.toBe(seed(1.13));
    expect(seed(1.13)).toBe(seed(1.13));
  });
  it('holds still without flicker, differing from line to line', () => {
    const still = { ...worn, flicker: false };
    expect(wearAt(still, 0, 1, 'hello').seed).toBe(wearAt(still, 0, 9, 'hello').seed);
    expect(wearAt(still, 0, 1, 'hello').seed).not.toBe(wearAt(still, 0, 1, 'world').seed);
  });
  it('has a Stamp starting point: stencil, black ink, no outline or box, worn and flickering', () => {
    expect(clampFlat(STAMP_FLAT)).toEqual(STAMP_FLAT);
    expect(STAMP_FLAT).toMatchObject({ font: 'stardos', outlineWidth: 0, boxOn: false, flicker: true, stamp: true });
    expect(STAMP_FLAT.wear).toBeGreaterThan(0);
    expect(STAMP_FLAT.overspray).toBeGreaterThan(0);
  });
});

describe('wearAt big patches', () => {
  it('keeps them where they are while the fine grain flickers, so large areas do not flash', () => {
    const at = (t: number, text = 'hello') => wearAt({ ...DEFAULT_FLAT, wear: 40 }, 0, t, text);
    expect(at(1).still).toBe(at(9).still);
    expect(at(1).seed).not.toBe(at(9).seed);
    expect(at(1).still).not.toBe(at(1, 'world').still);
  });
});
