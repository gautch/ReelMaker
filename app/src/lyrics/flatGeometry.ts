// Flat lyric geometry for the 2D look: filled letters, a rounded outline and a box per row. Pure three.js geometry, no WebGL.
import * as THREE from 'three';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { FlatStyle } from './flat';
import { measureRow } from './geometry';

const OUTLINE_MAX = 0.12; // at 100%
const GROW = 0.03; // how much thicker the letters are at Extreme; more closes up the small letters
const GROW_HEAVY = 0.01; // the already heavy faces close up sooner
const SKEW = 0.2;
const CURVE = 6;
const ARC = Math.PI / 6; // the largest step round a joint
const MIN_STEP = 0.01; // contour points closer than this cannot be seen; the rough faces have tens of thousands of them
const PAD_X = 0.3, PAD_Y = 0.16, RADIUS = 0.16, ROW_GAP = 0.08;

export function flatShape(s: FlatStyle, intensity: number): { grow: number; outline: number; skew: number } {
  const q = Number.isFinite(intensity) ? Math.min(1, Math.max(0, intensity)) : 0;
  // Stencils count as heavy: growing them would close the breaks.
  const heavy = ['montserrat', 'anton', 'lobster', 'stardos', 'saira-stencil'].includes(s.font);
  return { grow: q * (heavy ? GROW_HEAVY : GROW), outline: Number(((s.outlineWidth / 100) * OUTLINE_MAX).toFixed(4)), skew: q * SKEW };
}

/** The contour without points closer than MIN_STEP, repeats included (they have no direction). */
function thinned(points: THREE.Vector2[]): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  for (const v of points) if (!out.length || v.distanceTo(out[out.length - 1]) >= MIN_STEP) out.push(v);
  if (out.length > 2 && out[0].distanceTo(out[out.length - 1]) < MIN_STEP) out.pop();
  return out;
}

/** The letters of a row as simplified shapes, and the box round them (from the points: triangulating just to measure is slow). */
function letters(font: Font, text: string): { shapes: THREE.Shape[]; cx: number; w: number } {
  const box = new THREE.Box2();
  const shapes = font.generateShapes(text, 1).map((s) => {
    const e = s.extractPoints(CURVE);
    const shape = new THREE.Shape(thinned(e.shape));
    shape.holes = e.holes.map((h) => new THREE.Path(thinned(h)));
    e.shape.forEach((v) => box.expandByPoint(v));
    return shape;
  }).filter((shape) => shape.curves.length > 1);
  const w = box.isEmpty() ? 0 : box.max.x - box.min.x;
  return { shapes, cx: w ? (box.min.x + box.max.x) / 2 : 0, w };
}

/**
 * The shapes filled, plus a round stroke of radius `r` along every contour. The pieces overlap, which does not show in one flat colour,
 * and unlike an offset outline a stroke cannot fold into wedges at a sharp notch.
 */
function grown(shapes: THREE.Shape[], r: number): THREE.BufferGeometry {
  const out: number[] = [];
  const tri = (a: number, b: number, c: number, d: number, e: number, f: number) => out.push(a, b, 0, c, d, 0, e, f, 0);
  const filled = new THREE.ShapeGeometry(shapes, CURVE);
  const fill = filled.toNonIndexed();
  const f = fill.attributes.position;
  for (let i = 0; i < f.count; i++) out.push(f.getX(i), f.getY(i), 0);
  filled.dispose();
  fill.dispose();
  if (r > 0) for (const s of shapes) for (const path of [s, ...s.holes]) {
    const p = thinned(path.getPoints(CURVE));
    for (let i = 0; i < p.length; i++) {
      const before = p[(i + p.length - 1) % p.length], a = p[i], b = p[(i + 1) % p.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const nx = (-(b.y - a.y) / len) * r, ny = ((b.x - a.x) / len) * r;
      tri(a.x - nx, a.y - ny, b.x - nx, b.y - ny, b.x + nx, b.y + ny);
      tri(a.x - nx, a.y - ny, b.x + nx, b.y + ny, a.x + nx, a.y + ny);
      // A round joint only where the two strips leave a gap: a fan across the turn, on its outer side.
      const ix = a.x - before.x, iy = a.y - before.y;
      const turn = Math.atan2(ix * (b.y - a.y) - iy * (b.x - a.x), ix * (b.x - a.x) + iy * (b.y - a.y));
      const side = turn > 0 ? -r : r;
      const from = Math.atan2((ix / Math.hypot(ix, iy)) * side, (-iy / Math.hypot(ix, iy)) * side);
      const steps = Math.ceil(Math.abs(turn) / ARC);
      for (let k = 0; k < steps; k++) {
        const u = from + (turn * k) / steps, v = from + (turn * (k + 1)) / steps;
        tri(a.x, a.y, a.x + Math.cos(u) * r, a.y + Math.sin(u) * r, a.x + Math.cos(v) * r, a.y + Math.sin(v) * r);
      }
    }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
}

function roundedBox(w: number, h: number, x: number, y: number): THREE.BufferGeometry {
  const r = Math.min(RADIUS, w / 2, h / 2), l = x - w / 2, b = y - h / 2, s = new THREE.Shape();
  s.moveTo(l + r, b);
  s.lineTo(l + w - r, b); s.quadraticCurveTo(l + w, b, l + w, b + r);
  s.lineTo(l + w, b + h - r); s.quadraticCurveTo(l + w, b + h, l + w - r, b + h);
  s.lineTo(l + r, b + h); s.quadraticCurveTo(l, b + h, l, b + h - r);
  s.lineTo(l, b + r); s.quadraticCurveTo(l, b, l + r, b);
  const g = new THREE.ShapeGeometry(s, 6);
  const flat = g.toNonIndexed();
  g.dispose();
  return flat;
}

export interface FlatLayers {
  face: THREE.BufferGeometry;
  outline: THREE.BufferGeometry | null;
  box: THREE.BufferGeometry | null;
  /** The whole drawn block, centred on the origin: what the text is fitted and placed by. */
  size: { w: number; h: number };
}

const empty = () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3));

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return g;
}

export function flatLayers(font: Font, rows: string[], o: { grow: number; outline: number; skew: number; box: boolean; align: -1 | 0 | 1 }): FlatLayers {
  const shown = rows.filter((r) => r.trim() !== '').map((r) => letters(font, r)).filter((r) => r.w > 0);
  if (!shown.length) return { face: empty(), outline: null, box: null, size: { w: 0, h: 0 } };
  // Rows are spaced by the font's own tall and low letters, not by each row's ink, so a line's baselines never jump about.
  const tall = measureRow(font, 'l'), low = measureRow(font, 'p');
  const asc = tall.cy + tall.h / 2, desc = Math.max(0, low.h / 2 - low.cy);
  const capH = measureRow(font, 'H').h || 1;
  const edge = o.grow + o.outline;
  const padX = o.box ? PAD_X + edge : edge, padY = o.box ? PAD_Y + edge : edge;
  const gap = asc + desc + 2 * (PAD_Y + edge) + ROW_GAP;
  const widest = Math.max(...shown.map((r) => r.w));
  const lean = (o.skew * (asc + desc)) / 2; // half of what the slant adds to a row's width
  const faces: THREE.BufferGeometry[] = [], outlines: THREE.BufferGeometry[] = [], boxes: THREE.BufferGeometry[] = [];
  shown.forEach(({ shapes, cx, w }, i) => {
    const baseline = ((shown.length - 1) / 2 - i) * gap - (asc - desc) / 2;
    const x = (o.align * (widest - w)) / 2;
    // Slant about the middle of the row, then move it into place.
    const place = (g: THREE.BufferGeometry) => g.applyMatrix4(new THREE.Matrix4().set(1, o.skew, 0, x - cx - (o.skew * (asc - desc)) / 2, 0, 1, 0, baseline, 0, 0, 1, 0, 0, 0, 0, 1));
    const face = grown(shapes, o.grow);
    // Where each vertex sits for the light and the reflection line: x across the row, y in cap heights above the baseline.
    const p = face.attributes.position;
    const uv = new Float32Array(p.count * 2);
    for (let k = 0; k < p.count; k++) { uv[k * 2] = (p.getX(k) - cx) / w; uv[k * 2 + 1] = p.getY(k) / capH; }
    faces.push(place(face.setAttribute('shineUv', new THREE.BufferAttribute(uv, 2))));
    if (o.outline > 0) outlines.push(place(grown(shapes, edge)));
    if (o.box) boxes.push(roundedBox(w + 2 * (padX + lean), asc + desc + 2 * padY, x, baseline + (asc - desc) / 2));
  });
  return {
    face: merge(faces),
    outline: outlines.length ? merge(outlines) : null,
    box: boxes.length ? merge(boxes) : null,
    size: { w: widest + 2 * (padX + lean), h: (shown.length - 1) * gap + asc + desc + 2 * padY },
  };
}
