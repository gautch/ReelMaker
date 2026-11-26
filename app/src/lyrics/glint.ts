// The glint: one band of light across a flagged line, as pure maths of time. The material in text3d paints it.

import type { LyricLine } from '../model/lyrics';
import { enterDuration, type MotionSettings } from './motion';

export const GLINT_SEC = 0.9;
/** Half the band width, in the block's own units (1 em of text). */
export const GLINT_HALF = 0.45;
/** How far the band leans: it covers x - y * GLINT_SLANT. */
export const GLINT_SLANT = 0.35;
const PAD = 0.3; // the outline layers reach past the face the block is measured on

export interface Glint { /** 0 to 1 across the line */ pos: number; strength: number }

/** The glint of a line at time t, or null. It starts when the line has arrived and ends by the line end. */
export function glintAt(line: LyricLine, t: number, m: MotionSettings, intensity: number): Glint | null {
  if (!line.glint) return null;
  const start = line.start - Math.max(0, m.leadIn) + enterDuration(m);
  const length = Math.min(GLINT_SEC, line.end - start);
  const pos = (t - start) / length;
  if (!(length > 0 && pos >= 0 && pos < 1)) return null;
  return { pos, strength: 0.5 + 0.5 * (Number.isFinite(intensity) ? Math.min(1, Math.max(0, intensity)) : 0) };
}

/** Where the middle of the band is for a block w by h centred on the origin: wholly left of it at 0, wholly right at 1. */
export function glintCentre(pos: number, w: number, h: number): number {
  const reach = w / 2 + (GLINT_SLANT * h) / 2 + GLINT_HALF + PAD;
  return (2 * pos - 1) * reach;
}
