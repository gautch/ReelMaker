import { describe, it, expect } from 'vitest';
import { defaultFileNames, overallFraction, estimateRemainingSec } from '../src/export/plan';
import { defaultProject } from '../src/model/types';

describe('defaultFileNames', () => {
  it('names each ratio from title, ratio and length', () => {
    const p = { ...defaultProject, text: { ...defaultProject.text, title: 'Night Drive' }, clip: { start: 0, length: 30 as const } };
    expect(defaultFileNames(p, ['9:16', '16:9'])).toEqual({ '9:16': 'night-drive_9x16_30s.mp4', '16:9': 'night-drive_16x9_30s.mp4' });
  });
});

describe('progress helpers', () => {
  it('combines ratio index and per-ratio fraction', () => {
    expect(overallFraction(0, 2, 0.5)).toBe(0.25);
    expect(overallFraction(1, 2, 0.5)).toBe(0.75);
    expect(overallFraction(0, 1, 1)).toBe(1);
  });
  it('estimates remaining time once enough progress exists', () => {
    expect(estimateRemainingSec(10_000, 0.5)).toBeCloseTo(10, 5);
    expect(estimateRemainingSec(10_000, 0.01)).toBeNull();
  });
});
