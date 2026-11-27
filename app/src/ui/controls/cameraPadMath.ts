import { clampCamera, type CameraAngle } from '../../lyrics/camera';

const SWEEP = 60; // degrees for a drag across the whole pad

/** Drag down to see more of the underside (lower x), left to see more of the left side (lower y). Whole degrees. */
export function dragCamera(start: CameraAngle, dx: number, dy: number, padWidth: number): CameraAngle {
  if (!(padWidth > 0)) return start;
  const k = SWEEP / padWidth;
  return clampCamera({ x: Math.round(start.x - dy * k), y: Math.round(start.y + dx * k) });
}

const KEYS: Record<string, [number, number]> = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
export function keyCamera(c: CameraAngle, key: string): CameraAngle | null {
  const d = KEYS[key];
  return d ? clampCamera({ x: c.x + d[0], y: c.y + d[1] }) : null;
}

/** Null for an empty or unfinished field, so it never snaps the angle to 0. */
export function typedAngle(text: string): number | null {
  const v = text.trim() === '' ? NaN : Number(text);
  return Number.isFinite(v) ? v : null;
}

export const cubeTransform = (c: CameraAngle): string => `rotateX(${-c.x}deg) rotateY(${-c.y}deg)`;
