import { describe, it, expect } from 'vitest';
import {
  MIN_LINE, MAX_HOLD, activeLine, addLine, estimateWords, mergeLine, removeLine, retimeLine, setLineText, splitLine, type LyricLine,
} from '../src/model/lyrics';

const L = (id: string, start: number, end: number, text = id): LyricLine => ({ id, start, end, text });
const A = L('a', 0, 4), B = L('b', 4, 8), C = L('c', 10, 12);

describe('activeLine', () => {
  const lines = [L('a', 2, 4), L('b', 4, 6)];
  it('is null before the first line, in a gap and after the last', () => {
    expect(activeLine(lines, 1)).toBeNull();
    expect(activeLine([L('a', 2, 4), L('b', 5, 6)], 4.5)).toBeNull();
    expect(activeLine(lines, 6)).toBeNull();
  });
  it('gives the later line at a shared boundary', () => {
    expect(activeLine(lines, 4)?.id).toBe('b');
    expect(activeLine(lines, 2)?.id).toBe('a');
  });
});

describe('retimeLine', () => {
  it('stops an edge drag at the neighbour and at MIN_LINE', () => {
    const r = retimeLine([A, B, C], 'a', { end: 99 }, 'edge');
    expect(r.find((l) => l.id === 'a')!.end).toBeCloseTo(8 - MIN_LINE); // B is touching and keeps MIN_LINE
    const s = retimeLine([A, B, C], 'b', { start: 7.99 }, 'edge');
    expect(s.find((l) => l.id === 'b')!.start).toBeCloseTo(8 - MIN_LINE);
    const p = retimeLine([A, B, C], 'b', { start: -5 }, 'edge');
    expect(p.find((l) => l.id === 'b')!.start).toBeCloseTo(A.start + MIN_LINE);
    const c = retimeLine([A, B, C], 'c', { start: 5 }, 'edge'); // C is not touching B: it stops at B's end
    expect(c.find((l) => l.id === 'c')!.start).toBeCloseTo(8);
  });
  it('moves a line keeping its length and stops at neighbours', () => {
    const r = retimeLine([A, B, C], 'b', { start: 5 }, 'move');
    const b = r.find((l) => l.id === 'b')!;
    expect(b.end - b.start).toBeCloseTo(4);
    expect(b.end).toBeLessThanOrEqual(C.start);
  });
  it('apart: a touching neighbour stays put, so a gap opens, and the line still stops at it', () => {
    const end = retimeLine([A, B, C], 'a', { end: 3 }, 'edge', true);
    expect(end.map((l) => [l.start, l.end])).toEqual([[0, 3], [4, 8], [10, 12]]);
    const start = retimeLine([A, B, C], 'b', { start: 5 }, 'edge', true);
    expect(start.map((l) => [l.start, l.end])).toEqual([[0, 4], [5, 8], [10, 12]]);
    const move = retimeLine([A, B, C], 'b', { start: 5 }, 'move', true);
    expect(move.map((l) => [l.start, l.end])).toEqual([[0, 4], [5, 9], [10, 12]]);
    expect(retimeLine([A, B, C], 'a', { end: 6 }, 'edge', true)[0].end).toBe(4);
  });
  it('never reorders or inverts lines', () => {
    for (const mode of ['move', 'edge'] as const) for (const v of [-50, 50]) for (const id of ['a', 'b', 'c']) {
      const r = retimeLine([A, B, C], id, { start: v, end: v + 2 }, mode);
      expect(r.map((l) => l.id)).toEqual(['a', 'b', 'c']);
      r.forEach((l, i) => { expect(l.end - l.start).toBeGreaterThanOrEqual(MIN_LINE - 1e-9); if (i) expect(l.start).toBeGreaterThanOrEqual(r[i - 1].start); });
    }
  });
  it('dragging the shared edge of touching lines moves the boundary for both', () => {
    const r = retimeLine([L('a', 1, 3), L('b', 3, 5)], 'b', { start: 2.5 }, 'edge');
    expect(r.map((l) => [l.start, l.end])).toEqual([[1, 2.5], [2.5, 5]]);
    const q = retimeLine([L('a', 1, 3), L('b', 3, 5)], 'a', { end: 3.5 }, 'edge');
    expect(q.map((l) => [l.start, l.end])).toEqual([[1, 3.5], [3.5, 5]]);
  });
  it('a body move of a line between touching neighbours pulls both boundaries along', () => {
    const r = retimeLine([L('a', 1, 3), L('b', 3, 5), L('c', 5, 11)], 'b', { start: 2.5 }, 'move');
    expect(r.map((l) => [l.start, l.end])).toEqual([[1, 2.5], [2.5, 4.5], [4.5, 11]]);
  });
  it('keeps word times inside the line after a retime', () => {
    const w = [{ start: 1, end: 1.5, text: 'Hi', source: 'enhanced' as const }, { start: 1.5, end: 3, text: 'there', source: 'enhanced' as const }];
    for (const [mode, patch] of [['move', { start: 4 }], ['edge', { end: 6 }], ['edge', { start: 2 }]] as const) {
      const r = retimeLine([{ ...L('a', 1, 3, 'Hi there'), words: w }], 'a', patch, mode)[0];
      for (const x of r.words!) { expect(x.start).toBeGreaterThanOrEqual(r.start - 1e-9); expect(x.end).toBeLessThanOrEqual(r.end + 1e-9); }
    }
    const moved = retimeLine([{ ...L('a', 1, 3, 'Hi there'), words: w }], 'a', { start: 4 }, 'move')[0];
    expect(moved.words![0].start).toBeCloseTo(4);
  });
  it('returns the same array when nothing changes', () => {
    const lines = [A, B, C];
    expect(retimeLine(lines, 'a', {}, 'edge')).toBe(lines);
    expect(retimeLine(lines, 'zzz', { start: 1 }, 'edge')).toBe(lines);
  });
});

describe('splitLine', () => {
  const hello = { ...L('x', 0, 10, 'hello world'), words: estimateWords('hello world', 0, 10) };
  it('splits text and time in proportion to characters, trims the second half, drops words', () => {
    const r = splitLine([hello], 'x', 5);
    expect(r.map((l) => l.text)).toEqual(['hello', 'world']);
    expect(r[0].end).toBeCloseTo((5 / 11) * 10);
    expect(r[1].start).toBeCloseTo((5 / 11) * 10);
    expect(r[1].end).toBe(10);
    expect(r[0].id).not.toBe(r[1].id);
    expect(r[0].words).toBeUndefined();
    expect(r[1].words).toBeUndefined();
  });
  it('is a no-op at the ends of the text', () => {
    const lines = [hello];
    expect(splitLine(lines, 'x', 0)).toBe(lines);
    expect(splitLine(lines, 'x', 11)).toBe(lines);
  });
});

describe('mergeLine', () => {
  it('joins with the next line', () => {
    const r = mergeLine([L('a', 0, 4, 'one'), L('b', 4, 8, 'two')], 'a');
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ start: 0, end: 8, text: 'one two' });
    expect(r[0].words).toBeUndefined();
  });
  it('is a no-op for the last line', () => {
    const lines = [A, B];
    expect(mergeLine(lines, 'b')).toBe(lines);
  });
});

describe('setLineText, addLine, removeLine', () => {
  it('setLineText drops words and keeps timing', () => {
    const r = setLineText([{ ...A, words: estimateWords('a', 0, 4) }], 'a', 'new');
    expect(r[0]).toMatchObject({ text: 'new', start: 0, end: 4 });
    expect(r[0].words).toBeUndefined();
  });
  it('addLine fits between neighbours', () => {
    const { lines, id } = addLine([A, C], 5);
    const n = lines.find((l) => l.id === id)!;
    expect(n.start).toBe(5);
    expect(n.end).toBeLessThanOrEqual(C.start);
    expect(n.end - n.start).toBeGreaterThanOrEqual(MIN_LINE);
    expect(n.end - n.start).toBeLessThanOrEqual(MAX_HOLD);
    expect(lines.map((l) => l.start)).toEqual([...lines.map((l) => l.start)].sort((x, y) => x - y));
  });
  it('removeLine removes by id', () => {
    expect(removeLine([A, B], 'a').map((l) => l.id)).toEqual(['b']);
  });
});

describe('estimateWords', () => {
  it('covers the span contiguously and marks words estimated', () => {
    const w = estimateWords('hello world', 0, 10);
    expect(w.map((x) => x.text)).toEqual(['hello', 'world']);
    expect(w[0].start).toBe(0);
    expect(w[0].end).toBeCloseTo(w[1].start);
    expect(w[1].end).toBeCloseTo(10);
    expect(w.every((x) => x.source === 'estimated')).toBe(true);
  });
  it('weights longer words more and handles empty text', () => {
    const w = estimateWords('a wonderful', 0, 10);
    expect(w[1].end - w[1].start).toBeGreaterThan(w[0].end - w[0].start);
    expect(estimateWords('', 0, 1)).toEqual([]);
  });
});

describe('the glint flag through line edits', () => {
  const on: LyricLine = { id: 'a', start: 0, end: 4, text: 'one two', glint: true };
  const off: LyricLine = { id: 'b', start: 4, end: 8, text: 'three' };
  it('survives a text edit and a retime', () => {
    expect(setLineText([on], 'a', 'new words')[0].glint).toBe(true);
    expect(retimeLine([on, off], 'a', { end: 3 }, 'edge')[0].glint).toBe(true);
    expect('glint' in setLineText([off], 'b', 'x')[0]).toBe(false);
  });
  it('stays on the first half of a split only', () => {
    const [a, b] = splitLine([on], 'a', 3);
    expect(a.glint).toBe(true);
    expect('glint' in b).toBe(false);
  });
  it('is on after a merge when either line had it, and absent when neither did', () => {
    expect(mergeLine([on, off], 'a')[0].glint).toBe(true);
    expect(mergeLine([{ ...off, id: 'a', start: 0, end: 4 }, { ...on, id: 'b', start: 4, end: 8 }], 'a')[0].glint).toBe(true);
    expect('glint' in mergeLine([{ ...off, id: 'a', start: 0, end: 4 }, off], 'a')[0]).toBe(false);
  });
});
