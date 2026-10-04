import { describe, it, expect } from 'vitest';
import { fitViewport, timeToX, xToTime, zoomViewport, panViewport, centerOn, niceStep } from '../src/ui/timeline/viewport';

describe('viewport', () => {
  const vp = { start: 10, span: 20 };
  it('maps between time and pixels both ways', () => {
    expect(timeToX(20, vp, 400)).toBe(200);
    expect(xToTime(200, vp, 400)).toBe(20);
  });
  it('fitViewport covers the whole track', () => {
    expect(fitViewport(180)).toEqual({ start: 0, span: 180 });
  });
  it('zoom keeps the anchor under the pointer', () => {
    const z = zoomViewport(vp, 0.5, 20, 200);
    expect(z.span).toBe(10);
    expect(timeToX(20, z, 400)).toBeCloseTo(timeToX(20, vp, 400), 5);
  });
  it('zoom clamps span to [min, total] and start into range', () => {
    expect(zoomViewport(vp, 100, 20, 60)).toEqual({ start: 0, span: 60 });
    expect(zoomViewport(vp, 0.0001, 20, 60).span).toBe(2);
  });
  it('pan clamps at both ends', () => {
    expect(panViewport(vp, -50, 100).start).toBe(0);
    expect(panViewport(vp, 500, 100).start).toBe(80);
  });
  it('centerOn centres and clamps', () => {
    expect(centerOn(vp, 50, 100).start).toBe(40);
    expect(centerOn(vp, 2, 100).start).toBe(0);
  });
  it('niceStep picks a readable tick spacing', () => {
    expect(niceStep(60, 1200)).toBe(5);   // 20 px/s -> 5 s = 100 px
    expect(niceStep(240, 1200)).toBe(30); // 5 px/s -> 30 s = 150 px (15 s = 75 px is too tight)
    expect(niceStep(10, 1000)).toBe(1);
  });
});
