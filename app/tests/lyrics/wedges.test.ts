import { describe, expect, it } from 'vitest';
import { blendPreset } from '../../src/lyrics/blend';
import { faceShift, textLayers } from '../../src/lyrics/geometry';
import { gold } from '../../src/lyrics/presets/gold';
import { loadNodeFont, strayCount as stray } from './wedgeHelpers';

const font = loadNodeFont('bowlby');
const strayCount = (ch: string, q: number, layerIndex: number) => stray(font, gold, ch, q, layerIndex);

describe('text layers have no wedges across empty space', () => {
  // Intensities where the face layer used to fill part of the letter's notch or counter.
  const cases: [string, number][] = [
    ['L', 0], ['L', 1], ['M', 0.2], ['M', 0.3], ['M', 0.45], ['G', 0.7], ['G', 0.8], ['G', 1],
    ['F', 0.8], ['F', 1], ['N', 0.35], ['N', 0.6], ['N', 1],
  ];
  for (const [ch, q] of cases) {
    it(`${ch} at intensity ${q}: face and rim layers`, () => {
      expect(strayCount(ch, q, 0)).toBe(0);
      expect(strayCount(ch, q, 1)).toBe(0);
    });
  }
});

describe('faceShift', () => {
  it('leaves no layer with a negative bevel offset', () => {
    for (const q of [0, 0.25, 0.5, 0.8, 1]) {
      const layers = blendPreset(gold, q).layers;
      const shift = faceShift(layers);
      for (const l of layers) expect(l.off + shift - Math.max(l.bevS, 0.002)).toBeGreaterThanOrEqual(-1e-12);
    }
  });
});

describe('position in the string does not change a letter', () => {
  // earcut on near-degenerate font points can triangulate a shifted copy differently, which showed as a ragged L at the end of FGML
  it('triangle count of a string is the sum of its letters, per layer', () => {
    for (const q of [0.5, 1]) {
      const layers = blendPreset(gold, q).layers;
      const count = (t: string) => textLayers(font, t, layers).map((g) => g.attributes.position.count);
      const parts = [...'FGML'].map(count);
      const whole = count('FGML');
      whole.forEach((n, i) => expect(n).toBe(parts.reduce((a, p) => a + p[i], 0)));
    }
  });
});

describe('merging close points does not depend on position either', () => {
  // edges of exactly MIN_SEGMENT (A B F Y a g ; -) flip across the threshold through float noise unless coordinates are rounded first
  it('a letter after a prefix has the same vertex count as alone', () => {
    const layers = blendPreset(gold, 0.5).layers;
    const count = (t: string) => textLayers(font, t, layers).map((g) => g.attributes.position.count);
    for (const pre of ['I', 'MM', 'AWARD ']) for (const c of 'ABFYag') {
      const a = count(pre), b = count(c);
      count(pre + c).forEach((n, i) => expect(n, pre + c).toBe(a[i] + b[i]));
    }
  });
});

describe('blank text', () => {
  it('gives empty geometry instead of throwing', () => {
    const layers = blendPreset(gold, 0.5).layers;
    for (const t of [' ', '   ']) textLayers(font, t, layers).forEach((g) => expect(g.attributes.position.count).toBe(0));
  });
});
