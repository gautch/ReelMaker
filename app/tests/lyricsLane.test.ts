import { describe, it, expect } from 'vitest';
import type { LyricLine } from '../src/model/lyrics';
import { EDGE_PX, dragPatch, hitBlock, laneBlocks } from '../src/ui/timeline/lyricsLane';

const L = (id: string, start: number, end: number): LyricLine => ({ id, start, end, text: id });
const vp = { start: 10, span: 20 }; // 10..30 s over 400 px: 20 px per second

describe('laneBlocks', () => {
  it('maps times to x and keeps only lines overlapping the viewport', () => {
    const b = laneBlocks([L('before', 0, 5), L('a', 8, 12), L('b', 14, 16), L('after', 40, 45)], vp, 400);
    expect(b.map((x) => x.id)).toEqual(['a', 'b']);
    expect(b[0].x0).toBe(-40);
    expect(b[1]).toMatchObject({ x0: 80, x1: 120, text: 'b' });
  });
  it('marks a line that has a glint with a star', () => {
    const [a, b] = laneBlocks([{ ...L('Hi', 12, 14), glint: true }, L('Yo', 14, 16)], vp, 400);
    expect([a.text, b.text]).toEqual(['\u2726 Hi', 'Yo']);
  });
  it('gives a very short line at least 2 px', () => {
    const [b] = laneBlocks([L('a', 12, 12.01)], vp, 400);
    expect(b.x1 - b.x0).toBeGreaterThanOrEqual(2);
  });
});

describe('hitBlock', () => {
  const blocks = [{ id: 'a', x0: 100, x1: 200, text: 'a' }, { id: 'tiny', x0: 300, x1: 308, text: 't' }];
  it('finds the edges and the body', () => {
    expect(hitBlock(blocks, 100 + EDGE_PX - 1)).toEqual({ id: 'a', part: 'left' });
    expect(hitBlock(blocks, 200 - EDGE_PX + 1)).toEqual({ id: 'a', part: 'right' });
    expect(hitBlock(blocks, 150)).toEqual({ id: 'a', part: 'body' });
  });
  it('is null in a gap', () => expect(hitBlock(blocks, 250)).toBeNull());
  it('lets the body win in the middle of a narrow block', () => {
    expect(hitBlock(blocks, 304)).toEqual({ id: 'tiny', part: 'body' });
  });
});

describe('dragPatch', () => {
  const line = L('a', 12, 16);
  it('an edge drag follows the pointer time', () => {
    expect(dragPatch('left', 12, 13, line)).toEqual({ mode: 'edge', patch: { start: 13 } });
    expect(dragPatch('right', 16, 18, line)).toEqual({ mode: 'edge', patch: { end: 18 } });
  });
  it('a body drag moves by the pointer travel', () => {
    expect(dragPatch('body', 14, 15.5, line)).toEqual({ mode: 'move', patch: { start: 13.5 } });
  });
});

describe('laneBlocks intensity', () => {
  const lines = [L('a', 12, 14), L('b', 16, 18)];
  const data = { fromDrops: false, ranges: [{ id: 'i1', start: 15, end: 20, level: 0.7, fadeIn: 0, fadeOut: 0, curve: 'hard' as const }] };
  it('gives each block the intensity of its line: the range raises only the lines it covers', () => {
    const b = laneBlocks(lines, vp, 400, { base: 0.2, data, markers: [] });
    expect(b[0].intensity).toBeCloseTo(0.2);
    expect(b[1].intensity).toBeCloseTo(0.7);
  });
  it('is 0 without the extra argument and the blocks are otherwise unchanged', () => {
    const b = laneBlocks(lines, vp, 400);
    expect(b.map((x) => x.intensity)).toEqual([0, 0]);
    expect(b[0]).toMatchObject({ id: 'a', text: 'a' });
  });
});
