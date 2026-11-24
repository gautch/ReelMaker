import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { blendPreset } from '../../src/lyrics/blend';
import { rowsLayers, textLayers } from '../../src/lyrics/geometry';
import { PRESETS } from '../../src/lyrics/presets';
import { loadNodeFont } from './wedgeHelpers';

const gold = PRESETS.gold;
const font = loadNodeFont('bowlby');
const layers = (q: number) => blendPreset(gold, q).layers;
const counts = (g: THREE.BufferGeometry[]) => g.map((x) => x.attributes.position.count);
const box = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!; };

describe('rowsLayers', () => {
  it('has the vertices of the rows built alone, per layer, and only finite positions', () => {
    for (const q of [0, 1]) {
      const rows = rowsLayers(font, ['AB', 'CD'], layers(q), 0);
      const a = counts(textLayers(font, 'AB', layers(q))), b = counts(textLayers(font, 'CD', layers(q)));
      counts(rows).forEach((n, i) => expect(n).toBe(a[i] + b[i]));
      for (const g of rows) for (const v of g.attributes.position.array) expect(Number.isFinite(v)).toBe(true);
    }
  });
  it('stacks rows apart in y and centres the block on the origin', () => {
    const one = box(rowsLayers(font, ['AB'], layers(0), 0)[0]);
    const two = rowsLayers(font, ['AB', 'CDEFGH'], layers(0), 0);
    const b = box(two[0]);
    expect(b.max.y - b.min.y).toBeGreaterThan((one.max.y - one.min.y) + 1);
    expect((b.max.y + b.min.y) / 2).toBeCloseTo(0, 1);
    expect((b.max.x + b.min.x) / 2).toBeCloseTo(0, 1);
  });
  it('centres each row on its own width', () => {
    const g = rowsLayers(font, ['I', 'WWWWWW'], layers(0), 0)[0];
    const p = g.attributes.position;
    const top: number[] = [];
    let ymax = -1e9;
    for (let i = 0; i < p.count; i++) ymax = Math.max(ymax, p.getY(i));
    for (let i = 0; i < p.count; i++) if (p.getY(i) > ymax - 0.5) top.push(p.getX(i));
    expect((Math.max(...top) + Math.min(...top)) / 2).toBeCloseTo(0, 1);
  });
  it('gives empty geometry for no rows or blank rows without throwing', () => {
    for (const rows of [[], [''], ['  ']]) rowsLayers(font, rows, layers(0.5), 0).forEach((g) => expect(g.attributes.position.count).toBe(0));
  });
  it('shears with skew: the top moves right, the bottom left, same vertex count', () => {
    const flat = rowsLayers(font, ['AB'], layers(0), 0)[0];
    const lean = rowsLayers(font, ['AB'], layers(0), 0.22)[0];
    expect(lean.attributes.position.count).toBe(flat.attributes.position.count);
    const bf = box(flat), bl = box(lean);
    expect(bl.max.x).toBeGreaterThan(bf.max.x);
    expect(bl.min.x).toBeLessThan(bf.min.x);
    const topX = (g: THREE.BufferGeometry) => { const p = g.attributes.position; let best = 0, y = -1e9; for (let i = 0; i < p.count; i++) if (p.getY(i) > y) { y = p.getY(i); best = p.getX(i); } return best; };
    expect(topX(lean)).toBeGreaterThan(topX(flat));
  });
  it('does not throw on a 60-character word or on glyphs the font lacks, and stays finite', () => {
    for (const rows of [['A'.repeat(60)], ['Ж Привет'], ['日本語'], ['😀']]) {
      for (const g of rowsLayers(font, rows, layers(1), 0.22)) for (const v of g.attributes.position.array) expect(Number.isFinite(v)).toBe(true);
    }
  });
});
