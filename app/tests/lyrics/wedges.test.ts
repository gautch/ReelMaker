import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { blendPreset } from '../../src/lyrics/blend';
import { toTypeface } from '../../src/lyrics/fonts';
import { faceShift, textLayers } from '../../src/lyrics/geometry';
import { gold } from '../../src/lyrics/presets/gold';

const file = readFileSync('node_modules/@fontsource/bowlby-one/files/bowlby-one-latin-400-normal.woff');
const font = new Font(toTypeface(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)) as never);

type Tri = number[][];

// Number of probe points that lie well outside the glyph yet are covered by a triangle of the layer geometry.
// "Well outside" = farther from the outline than the layer's own outward offset plus 0.05 em, so rounded
// bevels and mitred corners do not count, only wedges across empty space.
function strayCount(ch: string, q: number, layerIndex: number): number {
  const rings = font.generateShapes(ch, 1).flatMap((s) => {
    const e = s.extractPoints(7);
    return [e.shape, ...e.holes];
  });
  const inside = (x: number, y: number) => {
    let c = false;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i].y > y !== r[j].y > y && x < ((r[j].x - r[i].x) * (y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) c = !c;
    return c;
  };
  const dist = (x: number, y: number) => {
    let best = 1e9;
    for (const r of rings) {
      for (let i = 0; i < r.length; i++) {
        const a = r[i];
        const b = r[(i + 1) % r.length];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1e-12)));
        best = Math.min(best, Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy)));
      }
    }
    return best;
  };
  const layers = blendPreset(gold, q).layers;
  const shift = faceShift(layers);
  const geo = textLayers(font, ch, layers)[layerIndex];
  const p = geo.attributes.position;
  const tris: Tri[] = [];
  for (let i = 0; i < p.count; i += 3) tris.push([0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k)]));
  const allow = layers[layerIndex].off + shift + 0.05;
  let stray = 0;
  for (let y = -0.1; y < 1.2; y += 0.04) {
    for (let x = -0.1; x < 1.3; x += 0.04) {
      if (inside(x, y) || dist(x, y) <= allow) continue;
      for (const [a, b, c] of tris) {
        const ar = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        if (Math.abs(ar) < 1e-7) continue;
        const s1 = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / ar;
        const s2 = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / ar;
        if (s1 >= 0 && s2 >= 0 && s1 + s2 <= 1) {
          stray++;
          break;
        }
      }
    }
  }
  return stray;
}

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
