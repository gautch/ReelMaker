import { describe, it, expect } from 'vitest';
import { GLINT_HALF, GLINT_SLANT, glintAt, glintCentre } from '../src/lyrics/glint';
import { defaultMotion, type MotionSettings } from '../src/lyrics/motion';
import type { LyricLine } from '../src/model/lyrics';

const line = (end = 14, glint = true): LyricLine => ({ id: 'a', start: 10, end, text: 'Hi', ...(glint ? { glint: true as const } : {}) });
const instant: MotionSettings = { ...defaultMotion, enter: 'instant', exit: 'instant' };

describe('glintAt: when', () => {
  it('is null without the flag, before the line has arrived and after 0.9 s', () => {
    expect(glintAt(line(14, false), 11, defaultMotion, 1)).toBeNull();
    expect(glintAt(line(), 10.49, defaultMotion, 1)).toBeNull();
    expect(glintAt(line(), 11.41, defaultMotion, 1)).toBeNull();
    expect(glintAt(line(), NaN, defaultMotion, 1)).toBeNull();
  });
  it('starts when the enter motion ends and runs for 0.9 s', () => {
    expect(glintAt(line(), 10.5, defaultMotion, 1)!.pos).toBeCloseTo(0);
    expect(glintAt(line(), 10.95, defaultMotion, 1)!.pos).toBeCloseTo(0.5);
    expect(glintAt(line(), 10, instant, 1)!.pos).toBeCloseTo(0);
    expect(glintAt(line(), 10, { ...defaultMotion, leadIn: 0.5 }, 1)!.pos).toBeCloseTo(0);
  });
  it('runs faster on a short line so it ends by the line end, and not at all with no time left', () => {
    expect(glintAt(line(10.9), 10.7, defaultMotion, 1)!.pos).toBeCloseTo(0.5);
    expect(glintAt(line(10.9), 10.9, defaultMotion, 1)).toBeNull();
    for (const t of [10, 10.2, 10.3, 10.5, 10.6]) expect(glintAt(line(10.3), t, defaultMotion, 1)).toBeNull();
  });
  it('is half strength at zero intensity, full at full, and stays in that range', () => {
    const s = (i: number) => glintAt(line(), 10.6, defaultMotion, i)!.strength;
    expect(s(0)).toBe(0.5);
    expect(s(1)).toBe(1);
    expect(s(-1)).toBe(0.5);
    expect(s(2)).toBe(1);
    expect(s(NaN)).toBe(0.5);
  });
});

describe('glintCentre: where', () => {
  // A point of the block is lit when |x - y * GLINT_SLANT - centre| < GLINT_HALF.
  it('starts wholly left of the letters and ends wholly right, for a wide row and a tall block', () => {
    for (const [w, h] of [[20, 1], [4, 5]]) {
      for (const x of [-w / 2, w / 2]) for (const y of [-h / 2, h / 2]) {
        const across = x - y * GLINT_SLANT;
        expect(across - glintCentre(0, w, h)).toBeGreaterThanOrEqual(GLINT_HALF);
        expect(glintCentre(1, w, h) - across).toBeGreaterThanOrEqual(GLINT_HALF);
      }
      expect(glintCentre(0.5, w, h)).toBeCloseTo(0);
    }
  });
});
