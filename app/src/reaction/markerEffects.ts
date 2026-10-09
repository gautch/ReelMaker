import { markersAt, quarterBeat, type Marker, type PointAction, type PointMarker, type RangeMarker, type RangeState } from '../model/markers';
import type { Tempo } from '../model/types';
import { DIAL_LIMIT, NO_MARKER_SIGNALS, type MarkerSignals } from './evaluate';

/** black lerps the final darken to 1; white is the white overlay amount (0..1, drawn where Flash is, under the text and waveform). */
export interface RangeLook { darkenAdd: number; zoomAdd: number; waveMul: number; textMul: number; black: number; white: number; freeze: number }
export const NEUTRAL_LOOK: RangeLook = Object.freeze({ darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 0, white: 0, freeze: 0 });
/**
 * A recipe; with fade it applies by progress across the whole range ('in': 0 -> 1, 'out': 1 -> 0) or at full strength
 * ('hold') instead of the edge-ramp weight, and it only moves its own black or white field.
 */
export type RangeRecipe = RangeLook & { fade?: 'in' | 'out' | 'hold' };

// ---- Recipe numbers (spec 3c-1, first guesses to tune after user testing). Keep every marker number in this block. ----
/** Point markers: envelope peak and span (seconds). flash adds to Flash (linear), punch to Zoom (ease-out), blank fades the layout. */
export const POINT_RECIPES: Record<PointAction, { peak: number; span: number }> = {
  flash: { peak: 0.6, span: 0.25 },
  punch: { peak: DIAL_LIMIT.zoom, span: 0.3 },
  blank: { peak: 1, span: 0.3 },
  'next-line': { peak: 0, span: 0 },
  cut: { peak: 0, span: 0 },
};
/**
 * Range states at full weight: added to darken and zoom, multiplying waveform gain and text size; black lerps darken to 1;
 * white sets the white overlay; freeze mutes mappings and envelopes. The four fades and the two holds (added after user
 * testing) have no edge ramp: fades run across the whole range by progress, holds are at full strength inside it.
 */
export const RANGE_RECIPES: Record<RangeState, RangeRecipe> = {
  breakdown: { darkenAdd: 0.25, zoomAdd: 0, waveMul: 0.5, textMul: 0.9, black: 0, white: 0, freeze: 0 },
  drop: { darkenAdd: -0.15, zoomAdd: 0.04, waveMul: 1, textMul: 1.1, black: 0, white: 0, freeze: 0 },
  blackout: { darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 1, white: 0, freeze: 0 },
  freeze: { darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 0, white: 0, freeze: 1 },
  spotlight: { darkenAdd: 0.2, zoomAdd: 0, waveMul: 1.3, textMul: 1.2, black: 0, white: 0, freeze: 0 },
  'fade-to-black': { darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 1, white: 0, freeze: 0, fade: 'in' },
  'fade-from-black': { darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 1, white: 0, freeze: 0, fade: 'out' },
  'fade-to-white': { darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 0, white: 1, freeze: 0, fade: 'in' },
  'fade-from-white': { darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 0, white: 1, freeze: 0, fade: 'out' },
  'hold-black': { darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 1, white: 0, freeze: 0, fade: 'hold' },
  'hold-white': { darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 0, white: 1, freeze: 0, fade: 'hold' },
};
// ---- end of recipe numbers ----

export interface PointEnvelopes { flash: number; zoom: number; blank: number }
export interface MarkerEffects { look: RangeLook; env: PointEnvelopes; signals: MarkerSignals }
const NO_ENV: PointEnvelopes = Object.freeze({ flash: 0, zoom: 0, blank: 0 });
export const NO_EFFECTS: MarkerEffects = Object.freeze({ look: NEUTRAL_LOOK, env: NO_ENV, signals: NO_MARKER_SIGNALS });

export const envelopeSpan = (a: PointAction): number => POINT_RECIPES[a].span;

/** 0 to 1 over a quarter beat after the start and 1 to 0 before the end (at most half the range each), 0 outside. */
export function rangeWeight(r: RangeMarker, t: number, tempo: Tempo | null): number {
  if (!(t >= r.t && t < r.end)) return 0;
  const ramp = Math.min(quarterBeat(tempo), (r.end - r.t) / 2);
  if (!(ramp > 0)) return 1;
  return Math.max(0, Math.min(1, (t - r.t) / ramp, (r.end - t) / ramp));
}

/** Progress across the range, clamped to 0..1 (1 at the end). */
export function fadeProgress(r: RangeMarker, t: number): number {
  const len = r.end - r.t;
  if (!(len > 0)) return 1;
  return Math.max(0, Math.min(1, (t - r.t) / len));
}

/** The weight a range applies its recipe with at t: the edge-ramp weight, or the fade progress for a fade state (0 outside). */
function recipeWeight(r: RangeMarker, g: RangeRecipe, t: number, tempo: Tempo | null): number {
  if (!g.fade) return rangeWeight(r, t, tempo);
  if (!(t >= r.t && t < r.end)) return 0;
  if (g.fade === 'hold') return 1;
  const p = fadeProgress(r, t);
  return g.fade === 'in' ? p : 1 - p;
}

const lerp = (a: number, b: number, w: number) => a + (b - a) * w;

/** Active ranges in start order, each lerping the look toward its recipe by its weight: the later start wins, blending in. */
export function rangeLook(ranges: readonly RangeMarker[], t: number, tempo: Tempo | null): RangeLook {
  let look = NEUTRAL_LOOK;
  for (const r of ranges) {
    const g = RANGE_RECIPES[r.state];
    const w = recipeWeight(r, g, t, tempo);
    if (w <= 0) continue;
    // a fade only moves its own field (black or white), so it never fades away the look of a range it sits inside
    if (g.fade) { look = g.white > 0 ? { ...look, white: lerp(look.white, g.white, w) } : { ...look, black: lerp(look.black, g.black, w) }; continue; }
    look = {
      darkenAdd: lerp(look.darkenAdd, g.darkenAdd, w), zoomAdd: lerp(look.zoomAdd, g.zoomAdd, w), waveMul: lerp(look.waveMul, g.waveMul, w),
      textMul: lerp(look.textMul, g.textMul, w), black: lerp(look.black, g.black, w), white: lerp(look.white, g.white, w),
      freeze: lerp(look.freeze, g.freeze, w),
    };
  }
  return look;
}

export function pointEnvelopes(points: readonly { marker: PointMarker; u: number }[]): PointEnvelopes {
  let flash = 0, zoom = 0, blank = 0;
  for (const { marker, u } of points) {
    const rec = POINT_RECIPES[marker.action];
    if (!(rec.span > 0)) continue;
    const k = Math.max(0, 1 - u / rec.span);
    if (marker.action === 'flash') flash += rec.peak * k;
    else if (marker.action === 'punch') zoom += rec.peak * k * k;
    else if (marker.action === 'blank') blank += rec.peak * k;
  }
  return points.length ? { flash, zoom, blank } : NO_ENV;
}

/** next-line markers at or after the clip start (inside the clip) and at or before t. */
export function nextLineCount(ms: readonly Marker[], t: number, from: number, to: number): number {
  let n = 0;
  for (const m of ms) if (m.kind === 'point' && m.action === 'next-line' && m.t >= from - 1e-9 && m.t < to && m.t <= t + 1e-9) n++;
  return n;
}

export function pulseTimes(ms: readonly Marker[], from: number, to: number): number[] {
  const out: number[] = [];
  for (const m of ms) if (m.kind === 'point' && m.t >= from && m.t < to) out.push(m.t);
  return out;
}

export function markerSignals(ms: readonly Marker[], t: number, from: number, to: number): MarkerSignals {
  if (ms.length === 0) return NO_MARKER_SIGNALS;
  return { pulses: pulseTimes(ms, from, to), nextLines: nextLineCount(ms, t, from, to) };
}

export function markerEffects(ms: readonly Marker[], t: number, tempo: Tempo | null, from: number, to: number): MarkerEffects {
  if (ms.length === 0) return NO_EFFECTS;
  const a = markersAt(ms, t, envelopeSpan, from, to);
  return { look: rangeLook(a.ranges, t, tempo), env: pointEnvelopes(a.points), signals: markerSignals(ms, t, from, to) };
}
