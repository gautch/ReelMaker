import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { containScale } from '../../src/lyrics/fit';

const view = { w: 2.25, h: 4 }, dist = 6.97; // a 9:16 frame
const sway = { x: 0.05, y: 0.2 };
// A short word with a very deep extrusion behind it.
const box = { min: { x: -1, y: -0.8, z: -2.5 }, max: { x: 1, y: 0.4, z: 0 } };
const scale = 0.8;

/** Furthest a corner lands from the middle, as a part of half the frame, projected with three's own maths. */
function reach(k: number, rx: number, ry: number): number {
  const cam = new THREE.PerspectiveCamera((2 * Math.atan(view.h / 2 / dist) * 180) / Math.PI, view.w / view.h, 0.1, 100);
  cam.position.z = dist;
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  let m = 0;
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const v = new THREE.Vector3(x, y, z).multiplyScalar(k).applyEuler(new THREE.Euler(rx, ry, 0)).project(cam);
    m = Math.max(m, Math.abs(v.x), Math.abs(v.y));
  }
  return m;
}

describe('containScale', () => {
  const rot = { x: -Math.PI / 6, y: Math.PI / 6 };
  it('shrinks a turned deep block until every corner is inside the frame, sway included', () => {
    expect(reach(scale, rot.x, rot.y)).toBeGreaterThan(1);
    const k = containScale({ box, scale, rot, sway, dist, view });
    expect(k).toBeLessThan(1);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) expect(reach(scale * k, rot.x + sx * sway.x, rot.y + sy * sway.y)).toBeLessThanOrEqual(1);
  });
  it('leaves a block that already fits alone', () => {
    expect(containScale({ box, scale: 0.2, rot, sway, dist, view })).toBe(1);
  });
  it('does not shrink or blow up for an empty or broken box', () => {
    const empty = { min: { x: Infinity, y: Infinity, z: Infinity }, max: { x: -Infinity, y: -Infinity, z: -Infinity } };
    expect(containScale({ box: empty, scale, rot, sway, dist, view })).toBe(1);
  });
});
