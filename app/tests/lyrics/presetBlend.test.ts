import { describe, expect, it } from 'vitest';
import { SHAPE_STEPS, blendPreset, quantizeIntensity } from '../../src/lyrics/blend';
import { gold } from '../../src/lyrics/presets/gold';

// Same keys at every depth (arrays compared by length and element shape).
function shape(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(shape);
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) o[k] = shape((v as Record<string, unknown>)[k]);
    return o;
  }
  return typeof v;
}

describe('blendPreset', () => {
  it('returns exactly simple at 0 and extreme at 1', () => {
    expect(blendPreset(gold, 0)).toEqual(gold.simple);
    expect(blendPreset(gold, 1)).toEqual(gold.extreme);
  });

  it('interpolates numbers linearly at 0.5', () => {
    const mid = blendPreset(gold, 0.5);
    expect(mid.fx.bloom).toBeCloseTo((gold.simple.fx.bloom + gold.extreme.fx.bloom) / 2, 10);
    expect(mid.layers[3].d).toBeCloseTo((gold.simple.layers[3].d + gold.extreme.layers[3].d) / 2, 10);
  });

  it('interpolates #RRGGBB colours linearly per channel at 0.5', () => {
    // simple layer 0 colour #f6c850 and extreme #ffd35a: (f6+ff)/2 = fa.8 -> fb, (c8+d3)/2 = cd.5 -> ce, (50+5a)/2 = 55
    expect(blendPreset(gold, 0.5).layers[0].mat.color).toBe('#fbce55');
  });

  it('keeps both parameter sets the same shape at every depth', () => {
    expect(shape(gold.simple)).toEqual(shape(gold.extreme));
  });
});

describe('quantizeIntensity', () => {
  it('snaps to ten steps', () => {
    expect(SHAPE_STEPS).toBe(10);
    expect(quantizeIntensity(0.52)).toBe(0.5);
    expect(quantizeIntensity(0.56)).toBe(0.6);
    expect(quantizeIntensity(0.5)).toBe(0.5);
    expect(quantizeIntensity(0.04)).toBe(0);
  });

  it('clamps to 0..1', () => {
    expect(quantizeIntensity(-3)).toBe(0);
    expect(quantizeIntensity(7)).toBe(1);
  });
});
