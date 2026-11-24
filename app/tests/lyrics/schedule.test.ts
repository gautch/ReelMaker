import { describe, expect, it } from 'vitest';
import { intensityAt, lineAt, LINES } from '../../src/lyrics/spike/schedule';

describe('lineAt', () => {
  it('changes line on whole seconds, eight lines across the clip', () => {
    expect(lineAt(0, 60)).toBe(LINES[0]);
    expect(lineAt(7.99, 60)).toBe(LINES[0]);
    expect(lineAt(8, 60)).toBe(LINES[1]);
    expect(lineAt(56, 60)).toBe(LINES[7]);
  });

  it('never runs past the last line on a clip that is not a multiple of eight seconds', () => {
    expect(lineAt(59.99, 60)).toBe(LINES[7]);
    expect(lineAt(9.99, 10)).toBe(LINES[7]);
  });
});

describe('intensityAt', () => {
  it('ramps 0 to 1 and back every 10 s', () => {
    expect(intensityAt(0, 'ramp')).toBe(0);
    expect(intensityAt(5, 'ramp')).toBe(1);
    expect(intensityAt(10, 'ramp')).toBeCloseTo(0, 10);
    expect(intensityAt(2.5, 'ramp')).toBeCloseTo(0.5, 10);
    expect(intensityAt(12.5, 'ramp')).toBeCloseTo(0.5, 10);
  });

  it('can be pinned', () => {
    expect(intensityAt(3.3, 0)).toBe(0);
    expect(intensityAt(3.3, 1)).toBe(1);
  });
});
