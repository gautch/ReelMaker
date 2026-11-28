import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { DEFAULT_FLAT } from '../../src/lyrics/flat';
import { flatLayers, flatShape } from '../../src/lyrics/flatGeometry';
import { loadNodeFont } from './wedgeHelpers';

const font = loadNodeFont('bowlby');
const plain = { grow: 0, outline: 0.05, skew: 0, box: false, align: 0 as const };
const box = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!; };

describe('flatShape', () => {
  it('is upright and unthickened at Simple, thicker and slanted at Extreme', () => {
    expect(flatShape(DEFAULT_FLAT, 0)).toEqual({ grow: 0, outline: 0.036, skew: 0 });
    expect(flatShape(DEFAULT_FLAT, 1)).toEqual({ grow: 0.03, outline: 0.036, skew: 0.2 });
    expect(flatShape({ ...DEFAULT_FLAT, font: 'anton' }, 1).grow).toBeCloseTo(0.01);
    expect(flatShape({ ...DEFAULT_FLAT, font: 'stardos' }, 1).grow).toBeCloseTo(0.01); // the stencil breaks must stay open
  });
});

describe('flatLayers', () => {
  it('rounds the outline out by exactly its width, with no spikes in the notches', () => {
    for (const text of ['W', 'wvyMN']) {
      const f = flatLayers(font, [text], plain);
      const a = box(f.face), b = box(f.outline!);
      for (const d of [a.min.x - b.min.x, b.max.x - a.max.x, a.min.y - b.min.y, b.max.y - a.max.y]) {
        expect(d).toBeGreaterThan(0.045);
        expect(d).toBeLessThan(0.0501);
      }
    }
  });
  it('thickens the letters by growing them', () => {
    const thin = box(flatLayers(font, ['I'], plain).face), fat = box(flatLayers(font, ['I'], { ...plain, grow: 0.03 }).face);
    expect(fat.max.x - fat.min.x).toBeCloseTo(thin.max.x - thin.min.x + 0.06, 2);
  });
  it('has no outline at width 0 and no box when off', () => {
    const f = flatLayers(font, ['A'], { ...plain, outline: 0 });
    expect(f.outline).toBeNull();
    expect(f.box).toBeNull();
  });
  it('puts one box around each row, hugging its length, and counts it in the block size', () => {
    const f = flatLayers(font, ['I', 'WWWWWW'], { ...plain, box: true });
    const p = f.box!.attributes.position;
    const rows = [[Infinity, -Infinity, Infinity, -Infinity], [Infinity, -Infinity, Infinity, -Infinity]]; // x0 x1 y0 y1
    for (let i = 0; i < p.count; i++) {
      const r = rows[p.getY(i) > 0 ? 0 : 1];
      r[0] = Math.min(r[0], p.getX(i)); r[1] = Math.max(r[1], p.getX(i));
      r[2] = Math.min(r[2], p.getY(i)); r[3] = Math.max(r[3], p.getY(i));
    }
    expect(rows[0][1] - rows[0][0]).toBeLessThan((rows[1][1] - rows[1][0]) / 2);
    expect(rows[0][2]).toBeGreaterThan(rows[1][3]); // the boxes do not overlap
    const face = box(f.face), all = box(f.box!);
    expect(all.min.x).toBeLessThan(face.min.x);
    expect(f.size.w).toBeCloseTo(all.max.x - all.min.x, 2);
    expect(f.size.h).toBeCloseTo(all.max.y - all.min.y, 2);
  });
  it('lines the rows up on the chosen side', () => {
    const p = flatLayers(font, ['I', 'WWWWWW'], { ...plain, align: -1 }).face.attributes.position;
    const left = [Infinity, Infinity];
    for (let i = 0; i < p.count; i++) { const r = p.getY(i) > 0 ? 0 : 1; left[r] = Math.min(left[r], p.getX(i)); }
    expect(left[0]).toBeCloseTo(left[1], 1);
  });
  it('draws nothing for blank rows, box on or off', () => {
    for (const rows of [[], [''], ['  '], ['\u200B']]) {
      const f = flatLayers(rows[0]?.charCodeAt(0) === 0x200b ? loadNodeFont('montserrat') : font, rows, { ...plain, box: true });
      expect(f.face.attributes.position.count).toBe(0);
      expect(f.box).toBeNull();
      expect(f.size).toEqual({ w: 0, h: 0 });
    }
  });
  it('survives characters the font does not have', () => {
    for (const v of flatLayers(font, ['hi \u{1F600} \u6F22'], plain).face.attributes.position.array) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('flatLayers size', () => {
  it('stays light enough to build while playing', () => {
    const long = ['the quick brown fox jumps over the', 'lazy dog and keeps on running home'];
    const f = flatLayers(loadNodeFont('montserrat'), long, { ...plain, grow: 0.03 });
    expect(f.face.attributes.position.count).toBeLessThan(120000);
    expect(f.outline!.attributes.position.count).toBeLessThan(120000);
  });
});
