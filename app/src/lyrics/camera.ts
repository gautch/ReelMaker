import type { LineTransform } from './motion';

/** The angle the lyrics are seen from, in degrees: x up and down, y left and right. */
export interface CameraAngle { x: number; y: number }
export const CAMERA_MAX = 30;

const angle = (v: number) => (Number.isFinite(v) ? Math.min(CAMERA_MAX, Math.max(-CAMERA_MAX, v)) : 0);
export const clampCamera = (c: CameraAngle): CameraAngle => ({ x: angle(c.x), y: angle(c.y) });

const RAD = Math.PI / 180;
/** The text is turned rather than the camera moved, so the sparkles, streak and framing stay put. Negative x shows the underside, negative y the left side. */
export const withCamera = (t: LineTransform, c?: CameraAngle): LineTransform => (c ? { ...t, rotX: t.rotX + c.x * RAD, rotY: t.rotY - c.y * RAD } : t);
