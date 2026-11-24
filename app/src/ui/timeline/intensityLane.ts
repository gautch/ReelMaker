import { rangeValue } from '../../lyrics/intensity';
import type { IntensityRange } from '../../model/lyrics';
import { snapToLines } from '../../model/intensity';
import { timeToX, type Viewport } from './viewport';

export const INTENSITY_LANE_H = 44;
export const EDGE_PX = 5;
export const DRAW_MIN_PX = 4; // a drag shorter than this only deselects
export const SNAP_PX = 8;

const PAD = 2;
const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const valueY = (value: number, laneH: number) => laneH - PAD - clamp01(value) * (laneH - 2 * PAD);

export interface RangeShape { id: string; x0: number; x1: number; /** The filled outline of the range's value curve as x, y pairs, closed along the bottom of the lane. */ path: number[] }

/** The ranges in the viewport as drawable shapes: a block whose top follows the value curve (fades slanted, a hard curve a straight step). */
export function rangeShapes(ranges: readonly IntensityRange[], vp: Viewport, width: number, laneH: number): RangeShape[] {
  const out: RangeShape[] = [];
  const to = vp.start + vp.span;
  for (const r of ranges) {
    if (![r.start, r.end, r.level, r.fadeIn, r.fadeOut].every(Number.isFinite) || r.end <= r.start) continue;
    if (r.end <= vp.start || r.start >= to) continue;
    const x0 = timeToX(r.start, vp, width), x1 = timeToX(r.end, vp, width);
    const n = Math.min(240, Math.max(8, Math.ceil((x1 - x0) / 3)));
    const path = [x0, laneH];
    for (let k = 0; k <= n; k++) {
      const t = r.start + ((r.end - r.start) * k) / n;
      path.push(x0 + ((x1 - x0) * k) / n, valueY(rangeValue(r, Math.min(t, r.end - 1e-9)), laneH));
    }
    path.push(x1, laneH);
    out.push({ id: r.id, x0, x1, path });
  }
  return out;
}

export type RangePart = 'start' | 'end' | 'body';

/** What is under x: an edge (within EDGE_PX, the nearer one on a narrow range) or the body; the latest range is on top. */
export function rangeHit(shapes: readonly RangeShape[], x: number): { id: string; part: RangePart } | null {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i];
    if (x < s.x0 - EDGE_PX || x > s.x1 + EDGE_PX) continue;
    const dStart = Math.abs(x - s.x0), dEnd = Math.abs(x - s.x1);
    if (dStart <= EDGE_PX && dEnd <= EDGE_PX) return { id: s.id, part: dStart < dEnd ? 'start' : 'end' };
    if (dStart <= EDGE_PX) return { id: s.id, part: 'start' };
    if (dEnd <= EDGE_PX) return { id: s.id, part: 'end' };
    return { id: s.id, part: 'body' };
  }
  return null;
}

/** A time snapped to a lyric line start or end within SNAP_PX of it, unless Alt is held. */
export function snapTime(t: number, lines: readonly { start: number; end: number }[], vp: Viewport, width: number, alt: boolean): number {
  if (alt || width <= 0) return t;
  return snapToLines(t, lines, (SNAP_PX / width) * vp.span);
}

/** The y of the base level line across the lane. */
export const baseY = (base: number, laneH: number): number => valueY(base, laneH);

/**
 * Where a moved range starts: the start or the end snaps to a lyric line boundary, whichever is nearer one (the length is kept).
 * The earlier version compared the start's distance with an end that was not near anything (distance 0) and so never snapped the start.
 */
export function moveSnap(start: number, length: number, lines: readonly { start: number; end: number }[], vp: Viewport, width: number, alt: boolean): number {
  const end = start + length;
  const s1 = snapTime(start, lines, vp, width, alt), e1 = snapTime(end, lines, vp, width, alt);
  const dS = Math.abs(s1 - start), dE = Math.abs(e1 - end);
  if (dS > 0 && (dE === 0 || dS <= dE)) return s1;
  if (dE > 0) return e1 - length;
  return start;
}
