import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_PLACE, clampPlace, faceExtent, placeShift, type Placement } from '../../src/lyrics/place';

const view = { w: 4, h: 4 }, block = { w: 2, h: 1 };
const at = (p: Partial<Placement>, b = block) => placeShift({ ...DEFAULT_PLACE, ...p }, faceExtent(b, 1, view));

describe('placeShift', () => {
  it('does not move anything at the default', () => {
    expect(at({})).toEqual({ x: 0, y: 0 });
  });
  it('puts the edge of the text 8% in from the chosen side', () => {
    expect(at({ col: -1 }).x).toBeCloseTo(-0.17);
    expect(at({ col: 1 }).x).toBeCloseTo(0.17);
    expect(at({ row: 1 }).y).toBeCloseTo(0.295);
    expect(at({ row: -1 }).y).toBeCloseTo(-0.295);
  });
  it('adds the nudge, right and up positive', () => {
    expect(at({ x: 10, y: -20 })).toEqual({ x: 0.1, y: -0.2 });
  });
  it('never sends a block that is too big to the opposite side, and stays finite', () => {
    expect(at({ col: -1, row: 1 }, { w: 9, h: 9 })).toEqual({ x: 0, y: 0 });
    const bad = at({ col: -1, row: 1 }, { w: NaN, h: Infinity });
    expect(Number.isFinite(bad.x) && Number.isFinite(bad.y)).toBe(true);
  });
});

describe('clampPlace', () => {
  it('turns anything into a valid placement', () => {
    expect(clampPlace('x')).toEqual(DEFAULT_PLACE);
    expect(clampPlace(undefined)).toEqual(DEFAULT_PLACE);
    expect(clampPlace({ col: 5, row: -1, x: 999, size: 1 })).toEqual({ col: 0, row: -1, x: 50, y: 0, size: 25 });
    expect(clampPlace({ col: '1', x: NaN, y: -999, size: 500 })).toEqual({ col: 0, row: 0, x: 0, y: -50, size: 100 });
  });
});

describe('a turned line', () => {
  const view = { w: 2.25, h: 4 }, dist = 6.97, block = { w: 4, h: 1.4 }, scale = 0.4;
  const rot = { x: -Math.PI / 6, y: Math.PI / 6 };
  /** The corners of the face on screen, as fractions of the frame from its middle, using three's own projection. */
  function corners(): { x: number; y: number }[] {
    const cam = new THREE.PerspectiveCamera((2 * Math.atan(view.h / 2 / dist) * 180) / Math.PI, view.w / view.h, 0.1, 100);
    cam.position.z = dist;
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    return [-1, 1].flatMap((sx) => [-1, 1].map((sy) => {
      const v = new THREE.Vector3((sx * block.w) / 2, (sy * block.h) / 2, 0).multiplyScalar(scale).applyEuler(new THREE.Euler(rot.x, rot.y, 0)).project(cam);
      return { x: v.x / 2, y: v.y / 2 };
    }));
  }
  it('stops its furthest corner at the margin on every side', () => {
    const extent = faceExtent(block, scale, view, rot, dist);
    for (const col of [-1, 1] as const) for (const row of [-1, 1] as const) {
      const s = placeShift({ ...DEFAULT_PLACE, col, row }, extent);
      const c = corners();
      expect(col < 0 ? Math.min(...c.map((p) => p.x)) + s.x : Math.max(...c.map((p) => p.x)) + s.x).toBeCloseTo(col * 0.42, 5);
      expect(row < 0 ? Math.min(...c.map((p) => p.y)) + s.y : Math.max(...c.map((p) => p.y)) + s.y).toBeCloseTo(row * 0.42, 5);
    }
  });
});
