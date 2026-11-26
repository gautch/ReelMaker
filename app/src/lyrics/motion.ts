// Line motion as pure maths: which lyric lines are on screen at a time and where each one is. Nothing here reads a clock or a random
// number, so preview, export and a seek agree. Offsets are fractions of the visible frame at the text plane.

import { BOX } from './fit';

export type MotionId = 'instant' | 'dissolve' | 'move-in' | 'move-out' | 'slide-in' | 'slide-out' | 'push' | 'zoom-through' | 'rise' | 'pop' | 'flip';
export type Easing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';
export type Direction = 'left' | 'right' | 'up' | 'down';

export const MOTION_IDS = ['instant', 'dissolve', 'move-in', 'move-out', 'slide-in', 'slide-out', 'push', 'zoom-through', 'rise', 'pop', 'flip'] as const satisfies readonly MotionId[];
export const EASINGS = ['linear', 'ease-in', 'ease-out', 'ease-in-out'] as const satisfies readonly Easing[];
export const DIRECTIONS = ['left', 'right', 'up', 'down'] as const satisfies readonly Direction[];

export interface MotionSettings { enter: MotionId; exit: MotionId; duration: number; easing: Easing; direction: Direction; overlap: number; leadIn: number; sway: number }

export const defaultMotion: MotionSettings = { enter: 'dissolve', exit: 'dissolve', duration: 0.5, easing: 'ease-in-out', direction: 'left', overlap: 0, leadIn: 0, sway: 1 };

/** Where a line is: offsets as fractions of the visible width (x) and height (y, z), rotations in radians. */
export interface LineTransform { x: number; y: number; z: number; scale: number; rotX: number; rotY: number; opacity: number }
export const REST: LineTransform = { x: 0, y: 0, z: 0, scale: 1, rotX: 0, rotY: 0, opacity: 1 };

export const MOTION_LABELS: Record<MotionId, string> = {
  instant: 'Instant', dissolve: 'Dissolve', 'move-in': 'Move in', 'move-out': 'Move out', 'slide-in': 'Slide in', 'slide-out': 'Slide out',
  push: 'Push', 'zoom-through': 'Zoom through', rise: 'Rise', pop: 'Pop', flip: 'Flip',
};

/** The dropdown: one choice sets a matching enter and exit. */
export const TRANSITIONS: { id: string; label: string; enter: MotionId; exit: MotionId }[] = [
  { id: 'instant', label: 'Instant', enter: 'instant', exit: 'instant' },
  { id: 'dissolve', label: 'Dissolve', enter: 'dissolve', exit: 'dissolve' },
  { id: 'move', label: 'Move in', enter: 'move-in', exit: 'instant' },
  { id: 'slide', label: 'Slide in', enter: 'slide-in', exit: 'slide-out' },
  { id: 'push', label: 'Push', enter: 'push', exit: 'push' },
  { id: 'zoom-through', label: 'Zoom through', enter: 'zoom-through', exit: 'zoom-through' },
  { id: 'rise', label: 'Rise', enter: 'rise', exit: 'rise' },
  { id: 'pop', label: 'Pop', enter: 'pop', exit: 'pop' },
  { id: 'flip', label: 'Flip', enter: 'flip', exit: 'flip' },
];

/** The dropdown id of a matching pair, or 'custom'. */
export function transitionIdFor(enter: MotionId, exit: MotionId): string {
  return TRANSITIONS.find((t) => t.enter === enter && t.exit === exit)?.id ?? 'custom';
}

// Move in and Slide in only move on the way in, Move out and Slide out only on the way out; Instant never moves.
const HAS_ENTER = new Set<MotionId>(['dissolve', 'move-in', 'slide-in', 'push', 'zoom-through', 'rise', 'pop', 'flip']);
const HAS_EXIT = new Set<MotionId>(['dissolve', 'move-out', 'slide-out', 'push', 'zoom-through', 'rise', 'pop', 'flip']);

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

export function ease(easing: Easing, x: number): number {
  const v = clamp01(x);
  switch (easing) {
    case 'ease-in': return v * v;
    case 'ease-out': return 1 - (1 - v) * (1 - v);
    case 'ease-in-out': return v * v * (3 - 2 * v);
    default: return v;
  }
}

const SIDE: Record<Direction, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] };
// How far a Move or Push starts from (or ends at) the middle, per axis. A line fills the box (BOX.w by BOX.h of the frame), so to be
// fully out of the frame it must travel half the frame plus half its box; a margin covers the sway and the perspective.
const TRAVEL_X = 0.5 + BOX.w / 2 + 0.1;
const TRAVEL_Y = 0.5 + BOX.h / 2 + 0.1;
const DRIFT = 0.2; // Slide is a short drift with a fade, so it does not read as Move
const tf = (o: Partial<LineTransform>): LineTransform => ({ ...REST, ...o });

// easeOutBack: 0 at 0, a small overshoot above 1, exactly 1 at 1.
const back = (p: number) => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2;

/** The transform while a line comes in; `p` is the eased progress, 0 hidden or displaced to 1 at rest. */
export function enterTransform(id: MotionId, progress: number, direction: Direction): LineTransform {
  if (!HAS_ENTER.has(id)) return REST;
  const p = clamp01(progress), q = 1 - p, [sx, sy] = SIDE[direction];
  switch (id) {
    case 'dissolve': return tf({ opacity: p });
    case 'move-in': case 'push': return tf({ x: sx * TRAVEL_X * q, y: sy * TRAVEL_Y * q });
    case 'slide-in': return tf({ x: sx * DRIFT * q, y: sy * DRIFT * q, opacity: p });
    case 'zoom-through': return tf({ scale: 0.4 + 0.6 * p, z: -0.5 * q, opacity: p });
    case 'rise': return tf({ y: -0.25 * q, opacity: p });
    case 'pop': return tf({ scale: Math.max(0, back(p)), opacity: Math.min(1, p * 4) });
    case 'flip': return tf({ rotX: (Math.PI / 2) * q, opacity: p });
    default: return REST;
  }
}

/** The transform while a line goes out; `p` is the eased progress, 0 at rest to 1 hidden or displaced. */
export function exitTransform(id: MotionId, progress: number, direction: Direction): LineTransform {
  if (!HAS_EXIT.has(id)) return REST;
  const p = clamp01(progress), q = 1 - p, [sx, sy] = SIDE[direction];
  switch (id) {
    case 'dissolve': return tf({ opacity: q });
    case 'move-out': case 'push': return tf({ x: -sx * TRAVEL_X * p, y: -sy * TRAVEL_Y * p });
    case 'slide-out': return tf({ x: -sx * DRIFT * p, y: -sy * DRIFT * p, opacity: q });
    case 'zoom-through': return tf({ scale: 1 + 1.5 * p, z: 0.5 * p, opacity: q });
    case 'rise': return tf({ y: 0.25 * p, opacity: q });
    case 'pop': return tf({ scale: q, opacity: q });
    case 'flip': return tf({ rotX: -(Math.PI / 2) * p, opacity: q });
    default: return REST;
  }
}

/** An enter and an exit that overlap in time (a short line): opacity and scale multiply, offsets and rotations add, so nothing jumps. */
function combine(a: LineTransform, b: LineTransform): LineTransform {
  return {
    x: a.x + b.x, y: a.y + b.y, z: a.z + b.z, scale: a.scale * b.scale, rotX: a.rotX + b.rotX, rotY: a.rotY + b.rotY,
    opacity: Math.min(1, Math.max(0, a.opacity * b.opacity)),
  };
}

const usable = (m: MotionSettings) => [m.duration, m.overlap, m.leadIn, m.sway].every(Number.isFinite);
const durations = (m: MotionSettings) => {
  const d = Math.max(0, m.duration);
  return { enterDur: HAS_ENTER.has(m.enter) ? d : 0, exitDur: HAS_EXIT.has(m.exit) ? d : 0 };
};

/** How long a line takes to arrive (0 for a motion with no way in). */
export const enterDuration = (m: MotionSettings) => durations(m).enterDur;

/** The time span [from, to) a line is on screen: from its lead-in to the end of its exit. Empty when `to <= from`. */
export function showWindow(line: { start: number; end: number }, m: MotionSettings): { from: number; to: number } {
  const { exitDur } = durations(m);
  const exitStart = line.end - Math.max(0, m.overlap);
  return { from: line.start - Math.max(0, m.leadIn), to: exitStart + exitDur };
}

/** The lines on screen at time t with their transforms, oldest first, at most `limit` (the latest by start time). */
export function visibleLines<L extends { start: number; end: number }>(lines: readonly L[], t: number, m: MotionSettings, limit = 3): { line: L; transform: LineTransform }[] {
  if (!Number.isFinite(t) || !usable(m)) return [];
  const { enterDur, exitDur } = durations(m);
  const out: { line: L; transform: LineTransform }[] = [];
  for (const line of lines) {
    if (!Number.isFinite(line.start) || !Number.isFinite(line.end)) continue;
    const { from, to } = showWindow(line, m);
    if (!(t >= from && t < to)) continue;
    const enterP = enterDur > 0 ? clamp01((t - from) / enterDur) : 1;
    const exitP = exitDur > 0 ? clamp01((t - (line.end - Math.max(0, m.overlap))) / exitDur) : 0;
    out.push({
      line,
      transform: combine(enterTransform(m.enter, ease(m.easing, enterP), m.direction), exitTransform(m.exit, ease(m.easing, exitP), m.direction)),
    });
  }
  return out.length > limit ? out.slice(out.length - limit) : out;
}

/** The time a line reads the Intensity lane at: now, held inside the line's own span (a leaving line keeps its last moment, an entering one starts at its first). */
export function intensityTime(line: { start: number; end: number }, t: number): number {
  if (!(line.end > line.start)) return line.start;
  return Math.min(line.end - 1e-6, Math.max(line.start, t));
}
