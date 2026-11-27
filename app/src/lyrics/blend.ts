// Pure preset maths: no WebGL, so it runs under vitest's node environment.

export type FontId = 'bowlby' | 'lilita' | 'anton' | 'bungee' | 'lobster' | 'montserrat' | 'montserrat-italic';

export interface LayerMat {
  color: string;
  colorB: string;
  mid?: string;
  metal: number;
  rough: number;
  clear: number;
}

// off = outline inflation, zf = z of the front cap, d = extrude depth, bevT/bevS = bevel thickness/size.
export interface Layer {
  off: number;
  zf: number;
  d: number;
  bevT: number;
  bevS: number;
  mat: LayerMat;
}

export interface Fx {
  bloom: number;
  env: number;
  streak: number;
  points: number;
  key: number;
  fire?: number;
}

// One full parameter set. Layers run front to back: face, rim1, rim2, body.
export interface PresetParams {
  fx: Fx;
  layers: Layer[];
}

/** A reflection line across the face, repeated on each row. Not blended with intensity. */
export interface Shine {
  height: number; // 0..1 of cap height above the baseline, at the row's middle
  slant: number; // -1..1, rise from the row's left end to its right end, in cap heights
  width: number; // 0..1 cap heights the bright band fades out over, above the line
  softness: number; // 0..0.5 cap heights of blur on the line's hard edge
  color: string; // band colour, #rrggbb
  strength: number; // 0..1
}

export interface Preset {
  label: string;
  font: FontId;
  skew: number;
  text: string;
  points: 'twinkle' | 'float' | 'rise' | 'streak';
  pointColor: string;
  streakColor: string;
  bg: { inner: string; outer: string; speckle: boolean };
  simple: PresetParams;
  extreme: PresetParams;
  shine?: Shine;
  /** Ems the extrusion steps right (x) and down (y) per em of depth, so the layers behind show from straight on. -1..1 each. */
  drop?: { x: number; y: number };
}

/** The 3D shape (depth, bevel) is built for the nearest of these levels; colour, glow and the extras use the exact value. */
export const SHAPE_STEPS = 10;

export function quantizeIntensity(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return Math.round(c * SHAPE_STEPS) / SHAPE_STEPS;
}

// shortcut: per-channel lerp in sRGB hex, not linear light; revisit if mid-blend colours look muddy.
function lerpHex(a: string, b: string, t: number): string {
  let out = '#';
  for (let i = 1; i < 7; i += 2) {
    const x = parseInt(a.slice(i, i + 2), 16);
    const y = parseInt(b.slice(i, i + 2), 16);
    out += Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  }
  return out;
}

function lerpAny(a: unknown, b: unknown, t: number): unknown {
  if (typeof a === 'number') return a * (1 - t) + (b as number) * t; // exact at both ends
  if (typeof a === 'string') return lerpHex(a, b as string, t);
  if (Array.isArray(a)) return a.map((v, i) => lerpAny(v, (b as unknown[])[i], t));
  const o: Record<string, unknown> = {};
  const bo = b as Record<string, unknown>;
  for (const k of Object.keys(a as object)) o[k] = lerpAny((a as Record<string, unknown>)[k], bo[k] ?? (a as Record<string, unknown>)[k], t);
  return o;
}

// t = 0 returns simple exactly, t = 1 returns extreme exactly.
export function blendPreset(p: Preset, t: number): PresetParams {
  return lerpAny(p.simple, p.extreme, Math.min(1, Math.max(0, t))) as PresetParams;
}
