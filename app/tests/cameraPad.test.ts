import { describe, expect, it } from 'vitest';
import { cubeTransform, dragCamera, keyCamera, typedAngle } from '../src/ui/controls/cameraPadMath';

describe('dragCamera', () => {
  it('turns 60 degrees per pad width; pulls the cube with the pointer: down raises x and left raises y', () => {
    expect(dragCamera({ x: 0, y: 0 }, -60, 60, 240)).toEqual({ x: 15, y: 15 });
    expect(dragCamera({ x: 5, y: 5 }, -9999, 9999, 240)).toEqual({ x: 30, y: 30 });
    expect(dragCamera({ x: 3, y: -2 }, 10, 10, 0)).toEqual({ x: 3, y: -2 });
  });
});

describe('keyCamera', () => {
  it('moves one degree per arrow and ignores other keys', () => {
    const c = { x: 0, y: 0 };
    expect(keyCamera(c, 'ArrowUp')).toEqual({ x: -1, y: 0 });
    expect(keyCamera(c, 'ArrowDown')).toEqual({ x: 1, y: 0 });
    expect(keyCamera(c, 'ArrowLeft')).toEqual({ x: 0, y: 1 });
    expect(keyCamera(c, 'ArrowRight')).toEqual({ x: 0, y: -1 });
    expect(keyCamera(c, 'a')).toBeNull();
  });
});

describe('typedAngle', () => {
  it('does not read an empty or half-typed field as 0', () => {
    for (const text of ['', '  ', '-', 'abc']) expect(typedAngle(text)).toBeNull();
    expect(typedAngle('-12')).toBe(-12);
    expect(typedAngle('0')).toBe(0);
  });
});

describe('cubeTransform', () => {
  it('tilts the cube the way the text turns', () => {
    expect(cubeTransform({ x: -10, y: 5 })).toBe('rotateX(10deg) rotateY(-5deg)');
  });
});
