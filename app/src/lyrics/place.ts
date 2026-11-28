// Where the lyric text sits: one of nine spots, nudged and sized. Pure maths; text3d applies it.

/** col -1 left, 0 centre, 1 right; row 1 top, 0 middle, -1 bottom; x and y nudges in percent of the frame (right and up); size in percent. */
export interface Placement { col: -1 | 0 | 1; row: -1 | 0 | 1; x: number; y: number; size: number }
export const DEFAULT_PLACE: Placement = { col: 0, row: 0, x: 0, y: 0, size: 100 };
export const NUDGE_MAX = 50;
export const SIZE_MIN = 25;
const MARGIN = 0.08; // the margin the title block uses

const side = (v: unknown): -1 | 0 | 1 => (v === -1 || v === 1 ? v : 0);
const within = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);

export function clampPlace(p: unknown): Placement {
  const o = (typeof p === 'object' && p ? p : {}) as Record<string, unknown>;
  return {
    col: side(o.col), row: side(o.row),
    x: within(o.x, -NUDGE_MAX, NUDGE_MAX, 0), y: within(o.y, -NUDGE_MAX, NUDGE_MAX, 0),
    size: within(o.size, SIZE_MIN, 100, 100),
  };
}

export const isDefaultPlace = (p: Placement): boolean => (Object.keys(DEFAULT_PLACE) as (keyof Placement)[]).every((k) => p[k] === DEFAULT_PLACE[k]);

/** How far the line's centre moves, as fractions of the frame (right and up). `block` is the face in world units before `scale`. */
export function placeShift(p: Placement, block: { w: number; h: number }, scale: number, view: { w: number; h: number }): { x: number; y: number } {
  const axis = (to: number, size: number, frame: number, nudge: number) => {
    const half = (size * scale) / (2 * frame);
    return to * (Number.isFinite(half) ? Math.max(0, 0.5 - MARGIN - half) : 0) + nudge / 100;
  };
  return { x: axis(p.col, block.w, view.w, p.x), y: axis(p.row, block.h, view.h, p.y) };
}
