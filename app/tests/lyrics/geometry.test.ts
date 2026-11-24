import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { blendPreset } from '../../src/lyrics/blend';
import { toTypeface } from '../../src/lyrics/fonts';
import { layerGeometry } from '../../src/lyrics/geometry';
import { gold } from '../../src/lyrics/presets/gold';

const file = readFileSync('node_modules/@fontsource/bowlby-one/files/bowlby-one-latin-400-normal.woff');
const font = new Font(toTypeface(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)) as never);

// True when any front-facing triangle (seen from +z) covers the point.
function covered(g: ReturnType<typeof layerGeometry>, px: number, py: number): boolean {
  const p = g.attributes.position;
  const ix = g.index;
  const n = ix ? ix.count : p.count;
  const at = (i: number) => (ix ? ix.getX(i) : i);
  for (let i = 0; i < n; i += 3) {
    const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
    const ar = (p.getX(b) - p.getX(a)) * (p.getY(c) - p.getY(a)) - (p.getX(c) - p.getX(a)) * (p.getY(b) - p.getY(a));
    if (ar <= 1e-9) continue;
    const s1 = ((p.getX(b) - p.getX(a)) * (py - p.getY(a)) - (px - p.getX(a)) * (p.getY(b) - p.getY(a))) / ar;
    const s2 = ((px - p.getX(a)) * (p.getY(c) - p.getY(a)) - (p.getX(c) - p.getX(a)) * (py - p.getY(a))) / ar;
    if (s1 >= 0 && s2 >= 0 && s1 + s2 <= 1) return true;
  }
  return false;
}

describe('layerGeometry', () => {
  // The L's stem runs to x about 0.49 and its foot top is at y about 0.26; (0.55, 0.40) and (0.62, 0.30)
  // are empty corner space that a broken triangulation filled with a wedge.
  for (const q of [0, 0.05, 0.5, 1]) {
    it(`leaves the L's inner corner empty on the front layer at intensity ${q}`, () => {
      const g = layerGeometry(font, 'L', blendPreset(gold, q).layers[0]);
      expect(covered(g, 0.55, 0.4)).toBe(false);
      if (q < 0.5) expect(covered(g, 0.62, 0.3)).toBe(false);
    });
  }

  it('still covers the middle of the L stem and foot', () => {
    const g = layerGeometry(font, 'L', blendPreset(gold, 0).layers[0]);
    expect(covered(g, 0.3, 0.6)).toBe(true);
    expect(covered(g, 0.6, 0.12)).toBe(true);
  });
});
