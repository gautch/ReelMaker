import { describe, it, expect } from 'vitest';
import { fraction, valueFromPointer, dialAngle, valueFromDrag } from '../src/ui/controls/sliderMath';

describe('sliderMath', () => {
  it('fraction clamps to 0..1', () => {
    expect(fraction(5, 0, 10)).toBe(0.5);
    expect(fraction(-1, 0, 10)).toBe(0);
    expect(fraction(20, 0, 10)).toBe(1);
  });
  it('valueFromPointer maps x to a stepped value', () => {
    expect(valueFromPointer(150, 100, 200, 0, 100, 5)).toBe(25);
    expect(valueFromPointer(50, 100, 200, 0, 100, 5)).toBe(0);
    expect(valueFromPointer(999, 100, 200, 0, 100, 5)).toBe(100);
  });
  it('dialAngle spans -135..135', () => {
    expect(dialAngle(0)).toBe(-135);
    expect(dialAngle(0.5)).toBe(0);
    expect(dialAngle(1)).toBe(135);
  });
  it('valueFromDrag moves up to increase, clamped and stepped', () => {
    expect(valueFromDrag(50, -50, 0, 100, 1, 200)).toBe(75);
    expect(valueFromDrag(50, 500, 0, 100, 1, 200)).toBe(0);
    expect(valueFromDrag(0.5, -20, 0, 1, 0.01, 200)).toBeCloseTo(0.6, 5);
  });
});
