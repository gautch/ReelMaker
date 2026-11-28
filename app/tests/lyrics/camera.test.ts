import { describe, expect, it } from 'vitest';
import { DEFAULT_CAMERA, clampCamera, leanFor, withCamera } from '../../src/lyrics/camera';
import { REST } from '../../src/lyrics/motion';

describe('clampCamera', () => {
  it('clamps to 30 degrees and turns anything not finite into 0', () => {
    expect(clampCamera({ x: 500, y: NaN })).toEqual({ x: 30, y: 0 });
    expect(clampCamera({ x: -500, y: -12 })).toEqual({ x: -30, y: -12 });
  });
});

describe('withCamera', () => {
  it('leaves the transform alone without a camera', () => {
    expect(withCamera(REST)).toBe(REST);
  });
  it('turns the text so that negative x shows the underside and negative y the left side', () => {
    const t = withCamera(REST, { x: -30, y: -30 });
    expect(t.rotX).toBeCloseTo(-Math.PI / 6);
    expect(t.rotY).toBeCloseTo(Math.PI / 6);
    expect(t.cam).toEqual({ x: t.rotX, y: t.rotY }); // the part of the turn that stays for the whole line, for the frame check
    expect({ ...t, rotX: 0, rotY: 0, cam: undefined }).toEqual({ ...REST, cam: undefined });
  });
});

describe('leanFor', () => {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  it('is the full lean at -30, none straight on and the mirror at +30', () => {
    expect(leanFor(0.5, rad(-30))).toBeCloseTo(0.5);
    expect(leanFor(0.5, 0)).toBeCloseTo(0);
    expect(leanFor(0.5, rad(30))).toBeCloseTo(-0.5);
  });
  it('gives a look without its own lean a gentle one', () => {
    expect(leanFor(undefined, rad(-15))).toBeCloseTo(0.175);
  });
  it('starts a project a little from below', () => {
    expect(DEFAULT_CAMERA).toEqual({ x: -15, y: 0 });
  });
});
