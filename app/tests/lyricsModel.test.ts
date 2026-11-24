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
    expect(r.find((l) => l.id === 'a')!.end).toBeCloseTo(4); // lines may touch their neighbour
    const s = retimeLine([A, B, C], 'b', { start: 7.99 }, 'edge');
    expect(s.find((l) => l.id === 'b')!.start).toBeCloseTo(8 - MIN_LINE);
    const p = retimeLine([A, B, C], 'b', { start: -5 }, 'edge');
    expect(p.find((l) => l.id === 'b')!.start).toBeGreaterThanOrEqual(A.end);
  });
  it('moves a line keeping its length and stops at neighbours', () => {
    const r = retimeLine([A, B, C], 'b', { start: 5 }, 'move');
    const b = r.find((l) => l.id === 'b')!;
    expect(b.end - b.start).toBeCloseTo(4);
    expect(b.end).toBeLessThanOrEqual(C.start);
  });
  it('never reorders lines', () => {
    const r = retimeLine([A, B, C], 'a', { start: 50 }, 'move');
    expect(r.map((l) => l.id)).toEqual(['a', 'b', 'c']);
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
