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

describe('rowsLayers shineUv', () => {
  const face = (rows: string[], skew = 0) => rowsLayers(font, rows, layers(0), skew)[0];
  const range = (g: THREE.BufferGeometry, axis: 0 | 1, keep: (y: number) => boolean = () => true) => {
    const uv = g.attributes.shineUv, p = g.attributes.position;
    const v: number[] = [];
    for (let i = 0; i < p.count; i++) if (keep(p.getY(i))) v.push(axis ? uv.getY(i) : uv.getX(i));
    return [Math.min(...v), Math.max(...v)];
  };
  it('measures every row from its own baseline in cap heights', () => {
    const g = face(['HH', 'HH']);
    const top = range(g, 1, (y) => y > 0), bottom = range(g, 1, (y) => y < 0);
    expect(top[0]).toBeCloseTo(bottom[0], 4);
    expect(top[1]).toBeCloseTo(bottom[1], 4);
    expect(Math.abs(top[1] - 1)).toBeLessThan(0.1);
    const [left, right] = range(g, 0);
    expect(left).toBeGreaterThan(-0.6);
    expect(right).toBeLessThan(0.6);
  });
  it('does not move the line for a descender', () => {
    const hg = range(face(['Hg']), 1);
    expect(Math.abs(hg[1] - range(face(['HH']), 1)[1])).toBeLessThan(0.05);
    expect(hg[0]).toBeLessThan(-0.1);
  });
  it('is the same with and without skew', () => {
    expect(face(['AB'], 0.22).attributes.shineUv.array).toEqual(face(['AB']).attributes.shineUv.array);
  });
});

describe('rowsLayers drop', () => {
  const body = (dropX?: number) => rowsLayers(font, ['AB'], layers(1), 0, 1.15, dropX)[3];
  it('moves the back of a layer sideways in step with depth; the up and down lean is the camera\'s', () => {
    const flat = body(), dropped = body(0.2);
    const a = flat.attributes.position, b = dropped.attributes.position;
    expect(b.count).toBe(a.count);
    for (let i = 0; i < a.count; i++) {
      expect(b.getZ(i)).toBeCloseTo(a.getZ(i), 5);
      expect(b.getY(i)).toBeCloseTo(a.getY(i), 5);
      expect(b.getX(i)).toBeCloseTo(a.getX(i) - 0.2 * a.getZ(i), 5);
    }
    expect(box(dropped).max.x).toBeGreaterThan(box(flat).max.x);
  });
});

describe('a row with no outlines', () => {
  it('is left out instead of breaking the merge', () => {
    const montserrat = loadNodeFont('montserrat');
    const geos = rowsLayers(montserrat, ['Hello', '\u200B'], layers(0), 0);
    geos.forEach((g, i) => expect(g.attributes.position.count).toBe(rowsLayers(montserrat, ['Hello'], layers(0), 0)[i].attributes.position.count));
    rowsLayers(montserrat, ['\u200B'], layers(0), 0).forEach((g) => expect(g.attributes.position.count).toBe(0));
  });
});

describe('rowsLayers align', () => {
  const rows = ['I', 'WWWWWW'];
  // the left and right edge of each row: the I is the upper row, so split the vertices at y = 0
  const edges = (align: -1 | 0 | 1) => {
    const p = rowsLayers(font, rows, layers(0), 0, 1.15, 0, align)[0].attributes.position;
    const out = [[Infinity, -Infinity], [Infinity, -Infinity]];
    for (let i = 0; i < p.count; i++) {
      const row = out[p.getY(i) > 0 ? 0 : 1];
      row[0] = Math.min(row[0], p.getX(i));
      row[1] = Math.max(row[1], p.getX(i));
    }
    return out;
  };
  it('lines the rows up on the chosen side and keeps the block centred', () => {
    const [li, lw] = edges(-1);
    expect(li[0]).toBeCloseTo(lw[0], 1);
    expect(lw[0]).toBeCloseTo(-lw[1], 1);
    const [ri, rw] = edges(1);
    expect(ri[1]).toBeCloseTo(rw[1], 1);
    const [ci] = edges(0);
    expect((ci[0] + ci[1]) / 2).toBeCloseTo(0, 1);
  });
});
