import { describe, it, expect } from 'vitest';
import { canvasSize } from '../src/model/ratio';
import { clipDuration, availableLengths, snapClipStart } from '../src/model/clip';
import { formatTime, buildFileName } from '../src/model/format';
import { resolveDials } from '../src/model/resolve';
import { defaultProject } from '../src/model/types';

describe('canvasSize', () => {
  it('returns export sizes', () => {
    expect(canvasSize('9:16')).toEqual({ width: 1080, height: 1920 });
    expect(canvasSize('16:9')).toEqual({ width: 1920, height: 1080 });
  });
});

describe('clip helpers', () => {
  it('clipDuration caps at track length and handles full', () => {
    expect(clipDuration(30, 200)).toBe(30);
    expect(clipDuration(60, 45)).toBe(45);
    expect(clipDuration('full', 222.5)).toBe(222.5);
  });
  it('availableLengths only offers lengths that fit, plus full', () => {
    expect(availableLengths(200)).toEqual([15, 30, 60, 'full']);
    expect(availableLengths(20)).toEqual([15, 'full']);
    expect(availableLengths(10)).toEqual(['full']);
  });
  it('snapClipStart rounds to whole seconds and clamps', () => {
    expect(snapClipStart(12.4, 30, 200)).toBe(12);
    expect(snapClipStart(12.6, 30, 200)).toBe(13);
    expect(snapClipStart(-5, 30, 200)).toBe(0);
    expect(snapClipStart(190, 30, 200)).toBe(170);
    expect(snapClipStart(5, 200, 200)).toBe(0);
  });
});

describe('format', () => {
  it('formatTime gives mm:ss', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(4.9)).toBe('00:04');
    expect(formatTime(75)).toBe('01:15');
  });
  it('buildFileName slugs the title', () => {
    expect(buildFileName('Track Name', '9:16', 30)).toBe('track-name_9x16_30s.mp4');
    expect(buildFileName('  Ünïcode!! Mix ', '16:9', 'full')).toBe('n-code-mix_16x9_full.mp4');
    expect(buildFileName('', '16:9', 15)).toBe('untitled_16x9_15s.mp4');
  });
});

describe('resolveDials', () => {
  it('uses base values when there is no override', () => {
    const d = resolveDials(defaultProject, '9:16');
    expect(d.darken).toBe(defaultProject.dials.darken);
    expect(d.focus).toEqual({ x: 0.5, y: 0.5 });
  });
  it('applies per-ratio overrides only to that ratio', () => {
    const p = { ...defaultProject, overrides: { '16:9': { textScale: 1.5, focus: { x: 0.2, y: 0.8 } } } };
    expect(resolveDials(p, '16:9').textScale).toBe(1.5);
    expect(resolveDials(p, '16:9').focus).toEqual({ x: 0.2, y: 0.8 });
    expect(resolveDials(p, '9:16').textScale).toBe(defaultProject.dials.textScale);
  });
});
