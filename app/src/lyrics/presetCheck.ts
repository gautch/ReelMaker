import type { Fx, Layer, Preset, PresetParams, Shine } from './blend';
import { FONT_IDS } from './fontIds';

// A preset read from a project file: anything off-shape gives null, numbers are clamped to ranges the geometry handles.
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
const get = (o: unknown, k: string): unknown => (isObj(o) && !FORBIDDEN.has(k) && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
const HEX = /^#[0-9a-fA-F]{6}$/;
const POINTS = ['twinkle', 'float', 'rise', 'streak'] as const;

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
const hex = (v: unknown): string | null => (typeof v === 'string' && HEX.test(v) ? v : null);

function fx(v: unknown): Fx | null {
  const bloom = num(get(v, 'bloom'), 0, 1), env = num(get(v, 'env'), 0, 3), key = num(get(v, 'key'), 0, 4);
  const streak = num(get(v, 'streak'), 0, 2), points = num(get(v, 'points'), 0, 2);
  if (bloom === null || env === null || key === null || streak === null || points === null) return null;
  const out: Fx = { bloom, env, streak, points, key };
  if (get(v, 'fire') !== undefined) {
    const f = num(get(v, 'fire'), 0, 2);
    if (f === null) return null;
    out.fire = f;
  }
  return out;
}

function layer(v: unknown): Layer | null {
  const mat = get(v, 'mat');
  const off = num(get(v, 'off'), 0, 0.3), zf = num(get(v, 'zf'), -1, 0), d = num(get(v, 'd'), 0.01, 1);
  const bevT = num(get(v, 'bevT'), 0.001, 0.15), bevS = num(get(v, 'bevS'), 0.001, 0.15);
  const color = hex(get(mat, 'color')), colorB = hex(get(mat, 'colorB'));
  const metal = num(get(mat, 'metal'), 0, 1), rough = num(get(mat, 'rough'), 0, 1), clear = num(get(mat, 'clear'), 0, 1);
  if (off === null || zf === null || d === null || bevT === null || bevS === null || metal === null || rough === null || clear === null || !color || !colorB) return null;
  const midRaw = get(mat, 'mid');
  const mid = midRaw === undefined ? undefined : hex(midRaw);
  if (mid === null) return null;
  return { off, zf, d, bevT, bevS, mat: { color, colorB, ...(mid ? { mid } : {}), metal, rough, clear } };
}

function params(v: unknown): PresetParams | null {
  const f = fx(get(v, 'fx'));
  const raw = get(v, 'layers');
  if (!f || !Array.isArray(raw) || raw.length !== 4) return null;
  const layers = raw.map(layer);
  return layers.every((l): l is Layer => l !== null) ? { fx: f, layers } : null;
}

function shine(v: unknown): Shine | null {
  const height = num(get(v, 'height'), 0, 1), slant = num(get(v, 'slant'), -1, 1), width = num(get(v, 'width'), 0, 1);
  const softness = num(get(v, 'softness'), 0, 0.5), strength = num(get(v, 'strength'), 0, 1), color = hex(get(v, 'color'));
  if (height === null || slant === null || width === null || softness === null || strength === null || !color) return null;
  return { height, slant, width, softness, color, strength };
}

function drop(v: unknown): Preset['drop'] | null {
  const x = num(get(v, 'x'), -1, 1), y = num(get(v, 'y'), -1, 1);
  return x === null || y === null ? null : { x, y };
}

export function validatePreset(v: unknown, defaults?: { streakColor?: string }): Preset | null {
  if (!isObj(v)) return null;
  const font = get(v, 'font'), label = get(v, 'label'), text = get(v, 'text');
  const skew = num(get(v, 'skew'), -0.5, 0.5);
  const points = get(v, 'points'), pointColor = hex(get(v, 'pointColor'));
  const streakRaw = get(v, 'streakColor');
  const streakColor = streakRaw === undefined ? (defaults?.streakColor ?? '#9ec1ff') : hex(streakRaw); // old saved copies have none
  const bg = get(v, 'bg');
  const inner = hex(get(bg, 'inner')), outer = hex(get(bg, 'outer')), speckle = get(bg, 'speckle');
  const simple = params(get(v, 'simple')), extreme = params(get(v, 'extreme'));
  if (!FONT_IDS.includes(font as never) || typeof label !== 'string' || typeof text !== 'string' || skew === null || !POINTS.includes(points as never)) return null;
  if (!pointColor || !streakColor || !inner || !outer || typeof speckle !== 'boolean' || !simple || !extreme) return null;
  const shineRaw = get(v, 'shine');
  const line = shineRaw === undefined ? undefined : shine(shineRaw);
  if (line === null) return null;
  const dropRaw = get(v, 'drop');
  const step = dropRaw === undefined ? undefined : drop(dropRaw);
  if (step === null) return null;
  return {
    label: label.slice(0, 40), font: font as Preset['font'], skew, text: text.slice(0, 60), points: points as Preset['points'], pointColor, streakColor,
    bg: { inner, outer, speckle }, simple, extreme, ...(line ? { shine: line } : {}), ...(step ? { drop: step } : {}),
  };
}
