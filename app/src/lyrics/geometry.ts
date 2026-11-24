import * as THREE from 'three';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Layer } from './blend';

// Outline points closer than this are merged before extruding. The font has tiny chamfers (about 0.03 em)
// at inner corners such as the L's, which fold over and make earcut fill a wedge across the corner.
export const MIN_SEGMENT = 0.02;

// Rounding noise from the glyph's x offset (about 1e-16) is enough to flip earcut on near-collinear points.
const snap = (v: number) => Math.round(v * 1e6) / 1e6;

function thin(pts: THREE.Vector2[]): THREE.Vector2[] {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) if (out[out.length - 1].distanceTo(pts[i]) >= MIN_SEGMENT) out.push(pts[i]);
  if (out.length > 2 && out[0].distanceTo(out[out.length - 1]) < MIN_SEGMENT) out.pop();
  return out;
}

// three.js insets the cap when bevelOffset is negative (cap at off - bevelSize), and on this font that inset
// folds and earcut fills wedges across notches (F, G, M, N at some intensities). So every layer is moved outward by
// the same amount until no bevelOffset is negative. The look is unchanged except that the whole letter is a
// little bolder (at most the face bevel size, about 0.045 em).
export function faceShift(layers: Layer[]): number {
  return Math.max(0, ...layers.map((l) => Math.max(l.bevS, 0.002) - l.off));
}

// One extruded, bevelled layer of the text, front cap at z = l.zf (not yet centred). l.off must already include faceShift.
export function layerGeometry(font: Font, text: string, l: Layer): THREE.BufferGeometry {
  const bt = Math.max(l.bevT, 0.002);
  const bs = Math.max(l.bevS, 0.002);
  const opts = { depth: l.d, curveSegments: 7, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelOffset: l.off - bs, bevelSegments: 5 };
  // Each outline is extruded around its own origin and moved back: earcut triangulates near-degenerate font points
  // differently at different x, which made the last letter of a string ragged.
  const parts = font.generateShapes(text, 1).map((s) => {
    const e = s.extractPoints(7);
    const ox = Math.min(...e.shape.map((p) => p.x));
    const oy = Math.min(...e.shape.map((p) => p.y));
    const local = (pts: THREE.Vector2[]) => thin(pts).map((p) => new THREE.Vector2(snap(p.x - ox), snap(p.y - oy)));
    const out = new THREE.Shape(local(e.shape));
    out.holes = e.holes.map((h) => new THREE.Path(local(h)));
    const g = new THREE.ExtrudeGeometry(out, opts);
    g.translate(ox, oy, 0);
    return g;
  });
  const g = parts.length ? mergeGeometries(parts, false) : new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3)); // blank text has no outlines
  parts.forEach((p) => p.dispose());
  g.translate(0, 0, l.zf - l.d - bt);
  return g;
}

// All layers of one text at one blended parameter set, shifted so none of them insets.
export function textLayers(font: Font, text: string, layers: Layer[]): THREE.BufferGeometry[] {
  const shift = faceShift(layers);
  return layers.map((l) => layerGeometry(font, text, { ...l, off: l.off + shift }));
}
