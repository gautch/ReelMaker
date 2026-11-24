// Sparkle points as pure maths, ported from Docs/lyrics-prototype/main.js (`animatePoints`). Seeded, so the same time gives the same
// picture in the preview, in an export and after a seek; the prototype used Math.random.

export type PointKind = 'twinkle' | 'float' | 'rise' | 'streak';

export const POINT_COUNT = 180;
export const POINT_SEED = 20261124;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Per point, in the prototype's draw order: x, y, z, speed, phase.
export const POINT_SEEDS = (() => {
  const rand = mulberry32(POINT_SEED);
  const seeds = { x: new Float32Array(POINT_COUNT), y: new Float32Array(POINT_COUNT), z: new Float32Array(POINT_COUNT), s: new Float32Array(POINT_COUNT), p: new Float32Array(POINT_COUNT) };
  for (let i = 0; i < POINT_COUNT; i++) {
    seeds.x[i] = rand();
    seeds.y[i] = rand();
    seeds.z[i] = rand();
    seeds.s[i] = 0.4 + rand();
    seeds.p[i] = rand() * 6.28;
  }
  return seeds;
})();

/** How many of the points show for an `fx.points` amount. */
export function pointCount(fxPoints: number): number {
  return Number.isFinite(fxPoints) ? Math.min(POINT_COUNT, Math.max(0, Math.round(POINT_COUNT * fxPoints))) : 0;
}

export function pointOpacity(fxPoints: number): number {
  return Number.isFinite(fxPoints) ? Math.min(1, Math.max(0, fxPoints) * 2) * 0.95 : 0;
}

/** Sprite size: the prototype's base size per kind times `k` (the frame scale), twinkle pulsing in time. */
export function pointSize(kind: PointKind, t: number, k: number): number {
  const base = kind === 'twinkle' ? 0.2 : kind === 'rise' ? 0.1 : kind === 'streak' ? 0.1 : 0.2;
  return base * k * (kind === 'twinkle' ? 0.8 + 0.4 * Math.sin(t * 3) : 1);
}

/**
 * Sizes of the effects for a camera that sees `view.w` by `view.h` at the text plane. They follow the frame, not the current line, so the
 * sparkles stay put when a line changes. `k` maps the prototype's world units (a frame about 2.3 high for one row) to this view.
 */
export function extrasLayout(view: { w: number; h: number }): { box: { w: number; h: number }; k: number; streak: { w: number; h: number; z: number } } {
  // Depth scales with the view too: the camera distance changes with every line, and a fixed depth would shift the extras on screen.
  return { box: { w: view.w * 0.9, h: view.h * 0.55 }, k: view.h / 2.3, streak: { w: view.w * 2, h: view.h * 0.24, z: -0.35 * (view.h / 2.3) } };
}

const wrap = (v: number) => ((v % 1) + 1) % 1;

/**
 * Writes `count` point positions (x, y, z per point) for time `t` into `out` and returns it; nothing is allocated. `box` is the area the
 * points live in, centred on the origin. Any `t` works, negative and huge included.
 */
export function pointPositions(t: number, kind: PointKind, count: number, box: { w: number; h: number }, out: Float32Array): Float32Array {
  const kp = box.h / 1.7; // drift scales with the frame; 1.7 is the prototype's box height for one row
  const n = Math.min(POINT_COUNT, Math.max(0, count));
  for (let i = 0; i < n; i++) {
    const sx = POINT_SEEDS.x[i], sy = POINT_SEEDS.y[i], s = POINT_SEEDS.s[i], p = POINT_SEEDS.p[i];
    let x = (sx - 0.5) * box.w, y = (sy - 0.5) * box.h;
    const z = (0.1 + POINT_SEEDS.z[i] * 0.9) * kp;
    if (kind === 'rise') {
      y = wrap(sy + t * 0.08 * s) * box.h - box.h / 2 - box.h * 0.15;
      x += Math.sin(t * 0.9 + p) * 0.15 * kp;
    } else if (kind === 'float') {
      y += Math.sin(t * 0.6 * s + p) * 0.2 * kp;
      x += Math.cos(t * 0.5 * s + p) * 0.15 * kp;
    } else if (kind === 'streak') {
      x = wrap(sx + t * 0.35 * s) * box.w - box.w / 2;
    }
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
  return out;
}
