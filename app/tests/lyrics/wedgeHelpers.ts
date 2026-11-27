import { readFileSync } from 'node:fs';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { blendPreset, type FontId, type Preset } from '../../src/lyrics/blend';
import { toTypeface } from '../../src/lyrics/fonts';
import { faceShift, textLayers } from '../../src/lyrics/geometry';

const FILES: Record<FontId, string> = {
  bowlby: 'bowlby-one/files/bowlby-one-latin-400-normal.woff',
  lilita: 'lilita-one/files/lilita-one-latin-400-normal.woff',
  anton: 'anton/files/anton-latin-400-normal.woff',
  bungee: 'bungee/files/bungee-latin-400-normal.woff',
  lobster: 'lobster/files/lobster-latin-400-normal.woff',
  montserrat: 'montserrat/files/montserrat-latin-900-normal.woff',
  'montserrat-italic': 'montserrat/files/montserrat-latin-900-italic.woff',
};

export function loadNodeFont(id: FontId): Font {
  const file = readFileSync(`node_modules/@fontsource/${FILES[id]}`);
  return new Font(toTypeface(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)) as never);
}

type Tri = number[][];

// Number of probe points that lie well outside the glyph yet are covered by a triangle of the layer geometry.
// "Well outside" = farther from the outline than the layer's own outward offset plus 0.05 em, so rounded
// bevels and mitred corners do not count, only wedges across empty space.
export function strayCount(font: Font, preset: Preset, ch: string, q: number, layerIndex: number): number {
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
  const layers = blendPreset(preset, q).layers;
  const shift = faceShift(layers);
  const geo = textLayers(font, ch, layers)[layerIndex];
  const p = geo.attributes.position;
  const tris: Tri[] = [];
  for (let i = 0; i < p.count; i += 3) tris.push([0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k)]));
  const allow = layers[layerIndex].off + shift + 0.05;
  let stray = 0;
  for (let y = -0.1; y < 1.2; y += 0.04) {
    for (let x = -0.1; x < 1.6; x += 0.04) {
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
