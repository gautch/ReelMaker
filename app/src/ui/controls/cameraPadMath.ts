import { clampCamera, type CameraAngle } from '../../lyrics/camera';

const SWEEP = 60; // degrees for a drag across the whole pad

/** The cube follows the pointer, as if grabbed: down shows more of the top (higher x), left more of the right side (higher y). Whole degrees. */
export function dragCamera(start: CameraAngle, dx: number, dy: number, padWidth: number): CameraAngle {
  if (!(padWidth > 0)) return start;
  const k = SWEEP / padWidth;
  return clampCamera({ x: Math.round(start.x + dy * k), y: Math.round(start.y - dx * k) });
}

const KEYS: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, 1], ArrowRight: [0, -1] };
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
