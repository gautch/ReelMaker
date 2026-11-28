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
    const local = (pts: THREE.Vector2[]) => thin(pts.map((p) => new THREE.Vector2(snap(p.x - ox), snap(p.y - oy))));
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

/** Bounding box centre and size of one row of text at 1 em, from the outlines (zeros for blank text). */
export function measureRow(font: Font, text: string): { cx: number; cy: number; w: number; h: number } {
  const g = new THREE.ShapeGeometry(font.generateShapes(text, 1));
  g.computeBoundingBox();
  const b = g.boundingBox!;
  g.dispose();
  if (!isFinite(b.min.x)) return { cx: 0, cy: 0, w: 0, h: 0 }; // blank text
  return { cx: (b.min.x + b.max.x) / 2, cy: (b.min.y + b.max.y) / 2, w: b.max.x - b.min.x, h: b.max.y - b.min.y };
}

// Where each vertex sits for the reflection line: x across the row (-0.5 to 0.5), y above the row's baseline in cap heights.
function addShineUv(g: THREE.BufferGeometry, row: { cx: number; w: number }, capH: number): THREE.BufferGeometry {
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (p.getX(i) - row.cx) / (row.w || 1);
    uv[i * 2 + 1] = p.getY(i) / (capH || 1);
  }
  return g.setAttribute('shineUv', new THREE.BufferAttribute(uv, 2));
}

/**
 * Several rows of text as one geometry per layer: rows lined up left, centre or right (`align` -1, 0, 1) inside a centred block, rows `lineGap` ems apart, the whole block centred on
 * the origin, then sheared by `skew` (x += skew * y) and `dropX` (deeper parts step right). No rows (or only blank ones) gives empty geometry per layer.
 */
export function rowsLayers(font: Font, rows: string[], layers: Layer[], skew: number, lineGap = 1.15, dropX = 0, align: -1 | 0 | 1 = 0): THREE.BufferGeometry[] {
  // Zero-width characters survive trim() but draw nothing in some faces, and an empty row cannot be merged with the others.
  const shown = rows.filter((r) => r.trim() !== '' && measureRow(font, r).w > 0);
  if (!shown.length) return layers.map(() => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3)));
  const m = shown.map((r) => measureRow(font, r));
  const base = shown.map((_, i) => ((shown.length - 1) / 2 - i) * lineGap);
  const top = Math.max(...m.map((r, i) => base[i] + r.cy + r.h / 2));
  const bottom = Math.min(...m.map((r, i) => base[i] + r.cy - r.h / 2));
  const mid = (top + bottom) / 2;
  const capH = measureRow(font, 'H').h;
  const widest = Math.max(...m.map((r) => r.w));
  const perRow = shown.map((r, i) => textLayers(font, r, layers).map((g) => addShineUv(g, m[i], capH).translate(-m[i].cx + (align * (widest - m[i].w)) / 2, base[i] - mid, 0)));
  return layers.map((_, li) => {
    const g = mergeGeometries(perRow.map((row) => row[li]), false);
    perRow.forEach((row) => row[li].dispose());
    // z is zero at the face and negative behind it.
    if (skew || dropX) g.applyMatrix4(new THREE.Matrix4().set(1, skew, -dropX, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
    return g;
  });
}
