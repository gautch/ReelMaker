import { DIRECTIONS, EASINGS, MOTION_IDS, TRANSITIONS, defaultMotion, type Direction, type Easing, type MotionId, type MotionSettings } from '../../lyrics/motion';
import type { Project } from '../../model/types';

// The Motion tab's edits as Project to Project functions. Each returns the same project when nothing changes.

const LIMIT = { duration: [0, 3], overlap: [0, 3], leadIn: [0, 3], sway: [0, 1] } as const;
const withMotion = (p: Project, patch: Partial<MotionSettings>): Project => {
  const m = p.lyrics.motion;
  const next = { ...m, ...patch };
  return (Object.keys(next) as (keyof MotionSettings)[]).every((k) => next[k] === m[k]) ? p : { ...p, lyrics: { ...p.lyrics, motion: next } };
};
const clamped = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));

/** One dropdown choice sets a matching enter and exit; 'custom' and unknown ids do nothing. */
export function setTransition(p: Project, id: string): Project {
  const t = TRANSITIONS.find((x) => x.id === id);
  return t ? withMotion(p, { enter: t.enter, exit: t.exit }) : p;
}
export const setEnter = (p: Project, id: MotionId): Project => (MOTION_IDS.includes(id) ? withMotion(p, { enter: id }) : p);
export const setExit = (p: Project, id: MotionId): Project => (MOTION_IDS.includes(id) ? withMotion(p, { exit: id }) : p);
export const setEasing = (p: Project, e: Easing): Project => (EASINGS.includes(e) ? withMotion(p, { easing: e }) : p);
export const setDirection = (p: Project, d: Direction): Project => (DIRECTIONS.includes(d) ? withMotion(p, { direction: d }) : p);
export const setDuration = (p: Project, v: number): Project => (Number.isFinite(v) ? withMotion(p, { duration: clamped(v, LIMIT.duration) }) : p);
export const setOverlap = (p: Project, v: number): Project => (Number.isFinite(v) ? withMotion(p, { overlap: clamped(v, LIMIT.overlap) }) : p);
export const setLeadIn = (p: Project, v: number): Project => (Number.isFinite(v) ? withMotion(p, { leadIn: clamped(v, LIMIT.leadIn) }) : p);
export const setSway = (p: Project, v: number): Project => (Number.isFinite(v) ? withMotion(p, { sway: clamped(v, LIMIT.sway) }) : p);

/** The whole motion block back to its defaults. */
export const resetMotion = (p: Project): Project => withMotion(p, { ...defaultMotion });
