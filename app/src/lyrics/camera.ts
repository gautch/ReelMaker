import type { LineTransform } from './motion';

/** The angle the lyrics are seen from, in degrees: x up and down, y left and right. */
export interface CameraAngle { x: number; y: number }
export const CAMERA_MAX = 30;
/** The angle of a project that has not set one; it is not stored. */
export const DEFAULT_CAMERA: CameraAngle = { x: -15, y: 0 };
const LEAN = 0.35; // for a look that has no lean of its own

const angle = (v: number) => (Number.isFinite(v) ? Math.min(CAMERA_MAX, Math.max(-CAMERA_MAX, v)) : 0);
export const clampCamera = (c: CameraAngle): CameraAngle => ({ x: angle(c.x), y: angle(c.y) });

const RAD = Math.PI / 180;
/** A line's transform with the camera's share of rotX and rotY noted, for the frame check. */
export type TurnedTransform = LineTransform & { cam?: { x: number; y: number } };

/** The text is turned rather than the camera moved, so the sparkles, streak and framing stay put. Negative x shows the underside, negative y the left side. */
export function withCamera(t: LineTransform, c?: CameraAngle): TurnedTransform {
  if (!c) return t;
  const cam = { x: c.x * RAD, y: -c.y * RAD };
  return { ...t, rotX: t.rotX + cam.x, rotY: t.rotY + cam.y, cam };
}

/** How far deeper parts step down per unit of depth, following the camera's up and down turn `xRad`: the look's full lean at -30 degrees, none at 0, mirrored above. */
export const leanFor = (dropY: number | undefined, xRad: number): number => (dropY ?? LEAN) * (-xRad / (CAMERA_MAX * RAD));
