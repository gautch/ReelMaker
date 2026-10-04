import { describe, it, expect } from 'vitest';
import { wrapLines, fitTitle, positionY, shiftCmds, unit } from '../src/layouts/helpers';

describe('wrapLines', () => {
  it('wraps greedily by estimated width', () => {
    expect(wrapLines('a bb ccc', 10, 50, 1)).toEqual(['a bb', 'ccc']);
  });
  it('keeps a single long word on its own line', () => {
    expect(wrapLines('supercalifragilistic', 10, 50, 1)).toEqual(['supercalifragilistic']);
  });
});

describe('fitTitle', () => {
  it('shrinks until the title fits the line budget', () => {
    const r = fitTitle('Hello world', 100, 400, 0.5, 1);
    expect(r.lines).toEqual(['Hello world']);
    expect(r.size).toBeLessThan(73);
    expect(r.size).toBeGreaterThan(65);
  });
  it('never exceeds maxLines', () => {
    expect(fitTitle('one two three four five six seven eight nine ten', 100, 300, 0.6, 2).lines.length).toBeLessThanOrEqual(2);
  });
});

describe('positionY', () => {
  const B = { x: 0, y: 100, w: 500, h: 1000 };
  it('places a block at top, center or bottom of the box', () => {
    expect(positionY('top', B, 200)).toBe(100);
    expect(positionY('center', B, 200)).toBe(500);
    expect(positionY('bottom', B, 200)).toBe(900);
  });
});

describe('shiftCmds', () => {
  it('moves every command vertically', () => {
    const out = shiftCmds([
      { op: 'rect', x: 0, y: 1, w: 2, h: 3, fill: '#fff' },
      { op: 'line', x1: 0, y1: 1, x2: 5, y2: 2, stroke: '#fff', lineWidth: 1 },
      { op: 'circle', cx: 0, cy: 4, r: 2, fill: '#fff' },
      { op: 'path', points: [0, 1, 2, 3], stroke: '#fff', lineWidth: 1 },
      { op: 'text', text: 'x', x: 0, y: 7, font: '10px a', fill: '#fff' },
    ], 10);
    expect(out[0]).toMatchObject({ y: 11 });
    expect(out[1]).toMatchObject({ y1: 11, y2: 12 });
    expect(out[2]).toMatchObject({ cy: 14 });
    expect(out[3]).toMatchObject({ points: [0, 11, 2, 13] });
    expect(out[4]).toMatchObject({ y: 17 });
  });
});

describe('unit', () => {
  it('scales on the shorter side so both ratios match', () => {
    expect(unit(1080, 1920)).toBe(1);
    expect(unit(1920, 1080)).toBe(1);
    expect(unit(540, 960)).toBe(0.5);
  });
});
