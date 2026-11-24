import { DEFAULT_FADE, MAX_RANGES, newRangeId, type IntensityCurve, type IntensityRange } from './lyrics';
import { quarterBeat } from './markers';
import type { Tempo } from './types';

// Pure edits of the intensity ranges. Each returns the same array when nothing changes and a new array sorted by start otherwise.

export interface RangeCtx { tempo: Tempo | null; duration: number }

const CURVES: readonly IntensityCurve[] = ['linear', 'ease-in', 'ease-out', 's-curve', 'hard'];
const sorted = (ranges: IntensityRange[]) => [...ranges].sort((a, b) => a.start - b.start);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The shortest a range can be: a quarter beat, as the marker lane does (0.15 s without a tempo). */
export const minRangeLength = (ctx: RangeCtx): number => quarterBeat(ctx.tempo);

/** A new range between two times, in either order. `id` is null (and the list unchanged) at the cap or when the song is too short. */
export function addRange(ranges: IntensityRange[], start: number, end: number, ctx: RangeCtx): { ranges: IntensityRange[]; id: string | null } {
  const none = { ranges, id: null };
  if (ranges.length >= MAX_RANGES || !Number.isFinite(start) || !Number.isFinite(end)) return none;
  const min = minRangeLength(ctx);
  let a = clamp(Math.min(start, end), 0, ctx.duration);
  let b = clamp(Math.max(start, end), 0, ctx.duration);
  if (b - a < min) {
    b = a + min;
    if (b > ctx.duration) { b = ctx.duration; a = b - min; }
  }
  if (a < 0 || b - a < min - 1e-9) return none;
  const range: IntensityRange = { id: newRangeId(), start: a, end: b, level: 1, fadeIn: DEFAULT_FADE, fadeOut: DEFAULT_FADE, curve: 's-curve' };
  return { ranges: sorted([...ranges, range]), id: range.id };
}

/** Moves a range to a new start, keeping its length, inside the song. */
export function moveRange(ranges: IntensityRange[], id: string, start: number, ctx: RangeCtx): IntensityRange[] {
  const r = ranges.find((x) => x.id === id);
  if (!r || !Number.isFinite(start)) return ranges;
  const len = r.end - r.start;
  const s = clamp(start, 0, Math.max(0, ctx.duration - len));
  if (s === r.start) return ranges;
  return sorted(ranges.map((x) => (x === r ? { ...x, start: s, end: s + len } : x)));
}

/** Moves one edge of a range; the edge stops a minimum length short of the other one and inside the song. */
export function resizeRange(ranges: IntensityRange[], id: string, edge: 'start' | 'end', t: number, ctx: RangeCtx): IntensityRange[] {
  const r = ranges.find((x) => x.id === id);
  if (!r || !Number.isFinite(t)) return ranges;
  const min = minRangeLength(ctx);
  const next = edge === 'start' ? { ...r, start: clamp(t, 0, r.end - min) } : { ...r, end: clamp(t, r.start + min, ctx.duration) };
  if (next.start === r.start && next.end === r.end) return ranges;
  return sorted(ranges.map((x) => (x === r ? next : x)));
}

/** Changes a range's level, fades or curve; numbers that are not finite and curves that do not exist are ignored. */
export function updateRange(ranges: IntensityRange[], id: string, patch: Partial<Pick<IntensityRange, 'level' | 'fadeIn' | 'fadeOut' | 'curve'>>): IntensityRange[] {
  const r = ranges.find((x) => x.id === id);
  if (!r) return ranges;
  const next = { ...r };
  if (patch.level !== undefined && Number.isFinite(patch.level)) next.level = clamp(patch.level, 0, 1);
  if (patch.fadeIn !== undefined && Number.isFinite(patch.fadeIn)) next.fadeIn = Math.max(0, patch.fadeIn);
  if (patch.fadeOut !== undefined && Number.isFinite(patch.fadeOut)) next.fadeOut = Math.max(0, patch.fadeOut);
  if (patch.curve !== undefined && CURVES.includes(patch.curve)) next.curve = patch.curve;
  if (next.level === r.level && next.fadeIn === r.fadeIn && next.fadeOut === r.fadeOut && next.curve === r.curve) return ranges;
  return ranges.map((x) => (x === r ? next : x));
}

export function removeRange(ranges: IntensityRange[], id: string): IntensityRange[] {
  return ranges.some((x) => x.id === id) ? ranges.filter((x) => x.id !== id) : ranges;
}

/** The lyric line start or end nearest to t when it is within `distance` seconds, else t. */
export function snapToLines(t: number, lines: readonly { start: number; end: number }[], distance: number): number {
  let best = t, bestD = Infinity;
  for (const l of lines) {
    for (const p of [l.start, l.end]) {
      const d = Math.abs(p - t);
      if (d <= distance && d < bestD) { best = p; bestD = d; }
    }
  }
  return best;
}

/** Sets both ends of a range at once, in either order (drawing a range by dragging), inside the song and at least the minimum length. */
export function setRangeSpan(ranges: IntensityRange[], id: string, a: number, b: number, ctx: RangeCtx): IntensityRange[] {
  const r = ranges.find((x) => x.id === id);
  if (!r || !Number.isFinite(a) || !Number.isFinite(b)) return ranges;
  const min = minRangeLength(ctx);
  let start = clamp(Math.min(a, b), 0, ctx.duration);
  let end = clamp(Math.max(a, b), 0, ctx.duration);
  if (end - start < min) {
    end = start + min;
    if (end > ctx.duration) { end = ctx.duration; start = end - min; }
  }
  if (start < 0 || (start === r.start && end === r.end)) return ranges;
  return sorted(ranges.map((x) => (x === r ? { ...x, start, end } : x)));
}
