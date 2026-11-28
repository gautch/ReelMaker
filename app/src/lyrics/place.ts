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

/** Where the face reaches on screen when it sits in the middle, as fractions of the frame from its centre. */
export interface Extent { left: number; right: number; bottom: number; top: number }

/** `block` is the face in world units before `scale`; `rot` is the camera turn in radians, seen from `dist` away. */
export function faceExtent(block: { w: number; h: number }, scale: number, view: { w: number; h: number }, rot = { x: 0, y: 0 }, dist = 1): Extent {
  const cx = Math.cos(rot.x), sx = Math.sin(rot.x), cy = Math.cos(rot.y), sy = Math.sin(rot.y);
  const out = { left: 0, right: 0, bottom: 0, top: 0 };
  for (const i of [-0.5, 0.5]) for (const j of [-0.5, 0.5]) {
    // three's XYZ order: y turns the point first, then x
    const px = i * block.w * scale, py = j * block.h * scale, z1 = -px * sy;
    const k = dist / (dist - (py * sx + z1 * cx));
    const x = (px * cy * k) / view.w, y = ((py * cx - z1 * sx) * k) / view.h;
    out.left = Math.min(out.left, x); out.right = Math.max(out.right, x);
    out.bottom = Math.min(out.bottom, y); out.top = Math.max(out.top, y);
  }
  return out;
}

/** How far the line's centre moves, as fractions of the frame (right and up). A line too big for the margins stays where it is. */
export function placeShift(p: Placement, e: Extent): { x: number; y: number } {
  const axis = (to: number, reach: number, nudge: number) => {
    const room = 0.5 - MARGIN - Math.abs(reach);
    return to * (Number.isFinite(room) ? Math.max(0, room) : 0) + nudge / 100;
  };
  return { x: axis(p.col, p.col < 0 ? e.left : e.right, p.x), y: axis(p.row, p.row < 0 ? e.bottom : e.top, p.y) };
}
