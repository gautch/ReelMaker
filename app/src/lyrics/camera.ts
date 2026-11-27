import type { LineTransform } from './motion';

/** The angle the lyrics are seen from, in degrees: x up and down, y left and right. */
export interface CameraAngle { x: number; y: number }
export const CAMERA_MAX = 30;

const angle = (v: number) => (Number.isFinite(v) ? Math.min(CAMERA_MAX, Math.max(-CAMERA_MAX, v)) : 0);
export const clampCamera = (c: CameraAngle): CameraAngle => ({ x: angle(c.x), y: angle(c.y) });

const RAD = Math.PI / 180;
/** The text is turned rather than the camera moved, so the sparkles, streak and framing stay put. Negative x shows the underside, negative y the left side. */
/** A line's transform with the camera's share of rotX and rotY noted, for the frame check. */
export type TurnedTransform = LineTransform & { cam?: { x: number; y: number } };

export function withCamera(t: LineTransform, c?: CameraAngle): TurnedTransform {
  if (!c) return t;
  const cam = { x: c.x * RAD, y: -c.y * RAD };
  return { ...t, rotX: t.rotX + cam.x, rotY: t.rotY + cam.y, cam };
}
