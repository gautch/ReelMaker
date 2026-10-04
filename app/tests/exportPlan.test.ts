import { describe, it, expect } from 'vitest';
import { sanitizeFileNames, defaultFileNames, overallFraction, estimateRemainingSec } from '../src/export/plan';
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

describe('sanitizeFileNames', () => {
  const defaults = { '9:16': 'song_9x16.mp4', '16:9': 'song_16x9.mp4' } as const;
  it('uses the default for empty names', () => {
    expect(sanitizeFileNames({ '9:16': '   ' }, ['9:16'], defaults)).toEqual({ '9:16': 'song_9x16.mp4' });
  });
  it('removes illegal characters', () => {
    expect(sanitizeFileNames({ '9:16': 'a/b:c*d?"e<f>g|h\\i' }, ['9:16'], defaults)['9:16']).toBe('abcdefghi.mp4');
  });
  it('keeps .MP4 and adds a missing extension', () => {
    const out = sanitizeFileNames({ '9:16': 'Clip.MP4', '16:9': 'wide' }, ['9:16', '16:9'], defaults);
    expect(out).toEqual({ '9:16': 'Clip.MP4', '16:9': 'wide.mp4' });
  });
  it('makes duplicate names unique', () => {
    const out = sanitizeFileNames({ '9:16': 'same', '16:9': 'same.mp4' }, ['9:16', '16:9'], defaults);
    expect(out).toEqual({ '9:16': 'same.mp4', '16:9': 'same_16x9.mp4' });
  });
  it('only returns requested ratios', () => {
    const out = sanitizeFileNames({}, ['16:9'], defaults);
    expect(Object.keys(out)).toEqual(['16:9']);
  });
});
