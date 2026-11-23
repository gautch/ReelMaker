import * as THREE from 'three';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import type { Layer } from './blend';

// Outline points closer than this are merged before extruding. The font has tiny chamfers (about 0.03 em)
// at inner corners such as the L's; an inset bevel folds them over and earcut fills a wedge across the corner.
export const MIN_SEGMENT = 0.02;

function thin(pts: THREE.Vector2[]): THREE.Vector2[] {
  if (MIN_SEGMENT <= 0) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) if (out[out.length - 1].distanceTo(pts[i]) >= MIN_SEGMENT) out.push(pts[i]);
  if (out.length > 2 && out[0].distanceTo(out[out.length - 1]) < MIN_SEGMENT) out.pop();
  return out;
}

// One extruded, bevelled layer of the text, front cap at z = l.zf (not yet centred).
export function layerGeometry(font: Font, text: string, l: Layer): THREE.ExtrudeGeometry {
  const shapes = font.generateShapes(text, 1).map((s) => {
    const e = s.extractPoints(7);
    const out = new THREE.Shape(thin(e.shape));
    out.holes = e.holes.map((h) => new THREE.Path(thin(h)));
    return out;
  });
  const bt = Math.max(l.bevT, 0.002);
  const bs = Math.max(l.bevS, 0.002);
  const g = new THREE.ExtrudeGeometry(shapes, { depth: l.d, curveSegments: 7, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelOffset: l.off - bs, bevelSegments: 5 });
  g.translate(0, 0, l.zf - l.d - bt);
  return g;
}
