import type { IntensityCurve, IntensityData, IntensityRange, LyricLine } from '../model/lyrics';
import { quantizeIntensity } from './blend';
import type { Marker } from '../model/markers';

// Intensity of the lyrics over time, as pure maths. A range is a plateau of `level` with a fade at each end, inside [start, end).
// Everything here returns finite numbers in 0..1 whatever it is given.

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

function shape(curve: IntensityCurve, x: number): number {
  switch (curve) {
    case 'ease-in': return x * x;
    case 'ease-out': return 1 - (1 - x) * (1 - x);
    case 's-curve': return x * x * (3 - 2 * x);
    case 'hard': return 1;
    default: return x;
  }
}

interface Fades { fadeIn: number; fadeOut: number }

/** The range's fades, never negative and scaled down together so they fit inside it; null when the range is not usable. */
function usable(r: IntensityRange): Fades | null {
  if (![r.start, r.end, r.level, r.fadeIn, r.fadeOut].every(Number.isFinite) || r.end <= r.start) return null;
  let fadeIn = Math.max(0, r.fadeIn), fadeOut = Math.max(0, r.fadeOut);
  const room = r.end - r.start;
  if (fadeIn + fadeOut > room) { const k = room / (fadeIn + fadeOut); fadeIn *= k; fadeOut *= k; }
  return { fadeIn, fadeOut };
}

/** The value at p inside the closed range [start, end] (at the end it is the limit from inside, which is what a line ending there sees). */
function inside(r: IntensityRange, f: Fades, p: number): number {
  if (r.curve === 'hard') return clamp01(r.level);
  let ramp = 1;
  if (f.fadeIn > 0 && p - r.start < f.fadeIn) ramp = shape(r.curve, Math.max(0, (p - r.start) / f.fadeIn));
  else if (f.fadeOut > 0 && r.end - p < f.fadeOut) ramp = shape(r.curve, Math.max(0, (r.end - p) / f.fadeOut));
  return clamp01(r.level) * ramp;
}

/** One range at time t: 0 outside [start, end), the level times the fade shape inside. */
export function rangeValue(r: IntensityRange, t: number): number {
  const f = usable(r);
  if (!f || !Number.isFinite(t) || t < r.start || t >= r.end) return 0;
  return inside(r, f, t);
}

const isDrop = (m: Marker): m is Extract<Marker, { kind: 'range' }> => m.kind === 'range' && m.state === 'drop' && Number.isFinite(m.t) && Number.isFinite(m.end);

/** Intensity at time t: the base level, raised by any range there and, when switched on, by a drop marker range. */
export function intensityAt(t: number, base: number, data: IntensityData, markers: readonly Marker[]): number {
  let v = clamp01(base);
  for (const r of data.ranges) v = Math.max(v, rangeValue(r, t));
  if (data.fromDrops && markers.some((m) => isDrop(m) && t >= m.t && t < m.end)) v = 1;
  return clamp01(v);
}

/**
 * The highest intensity reached while a line shows, [line.start, line.end). Found exactly: a range only rises, stays, then falls, so its
 * highest point inside the line is at one of the line's ends or where its plateau begins or ends. A line with no length is read at its start.
 */
export function lineIntensity(line: { start: number; end: number }, base: number, data: IntensityData, markers: readonly Marker[]): number {
  const a = line.start, b = line.end;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return clamp01(base);
  if (b <= a) return intensityAt(a, base, data, markers);
  let v = clamp01(base);
  for (const r of data.ranges) {
    const f = usable(r);
    if (!f || !(r.start < b && r.end > a)) continue;
    const lo = Math.max(a, r.start), hi = Math.min(b, r.end);
    for (const p of [lo, hi, r.start + f.fadeIn, r.end - f.fadeOut]) v = Math.max(v, inside(r, f, Math.min(hi, Math.max(lo, p))));
  }
  if (data.fromDrops && markers.some((m) => isDrop(m) && m.t < b && m.end > a)) v = 1;
  return clamp01(v);
}

const SAMPLE = 0.1; // seconds between the points where upcomingLevels looks at the intensity

/**
 * The shape levels the lyrics will pass through in the next `ahead` seconds, line by line in start order and, within a line, in the
 * order they are first needed, each (line, level) once. The renderer builds these ahead so that a level is ready when it is reached.
 */
export function upcomingLevels(
  lines: readonly LyricLine[], from: number, ahead: number, base: number, data: IntensityData, markers: readonly Marker[],
): { line: LyricLine; level: number }[] {
  if (!Number.isFinite(from) || !Number.isFinite(ahead) || ahead <= 0) return [];
  const to = from + ahead;
  const out: { line: LyricLine; level: number }[] = [];
  for (const line of lines) {
    if (!Number.isFinite(line.start) || !Number.isFinite(line.end) || line.end <= from || line.start >= to) continue;
    const lo = Math.max(line.start, from), hi = Math.min(line.end, to);
    const seen = new Set<number>();
    const times: number[] = [];
    for (let t = lo; t < hi; t += SAMPLE) times.push(t);
    times.push(hi - 1e-6); // the value just before the window or the line ends
    for (const t of times) {
      const level = quantizeIntensity(intensityAt(t, base, data, markers));
      if (!seen.has(level)) { seen.add(level); out.push({ line, level }); }
    }
  }
  return out;
}
