import { describe, it, expect } from 'vitest';
import { panFocus } from '../src/media/crop';
import { previewSize } from '../src/model/ratio';

describe('panFocus', () => {
  it('drags the image with the pointer (focus moves opposite)', () => {
    const f = panFocus({ x: 0.5, y: 0.5 }, 0.5, 0, 1920, 1080, 1080, 1920);
    expect(f.x).toBeCloseTo(0.5 - 0.5 * 0.316, 2);
    expect(f.y).toBe(0.5);
  });
  it('clamps to 0..1', () => {
    expect(panFocus({ x: 0.1, y: 0.5 }, 5, 0, 1920, 1080, 1080, 1920).x).toBe(0);
    expect(panFocus({ x: 0.9, y: 0.5 }, -5, 0, 1920, 1080, 1080, 1920).x).toBe(1);
  });
});

describe('previewSize', () => {
  it('matches the ratio at a lower resolution', () => {
    expect(previewSize('9:16')).toEqual({ width: 720, height: 1280 });
    expect(previewSize('16:9')).toEqual({ width: 1280, height: 720 });
  });
});
