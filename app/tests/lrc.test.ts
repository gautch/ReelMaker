import { describe, it, expect } from 'vitest';
import { parseLrc, writeLrc } from '../src/lyrics/lrc';
import { MAX_HOLD, ROUND_TRIP_EPS } from '../src/model/lyrics';

describe('parseLrc standard', () => {
  it('reads line stamps and ends each line at the next, capped at MAX_HOLD', () => {
    const { lines } = parseLrc('[00:12.50]Hello\n[00:15.00]World');
    expect(lines.map((l) => [l.start, l.end, l.text])).toEqual([[12.5, 15, 'Hello'], [15, 15 + MAX_HOLD, 'World']]);
    const far = parseLrc('[00:01.00]A\n[01:00.00]B').lines;
    expect(far[0].end).toBe(1 + MAX_HOLD);
  });
  it('reads [mm:ss], [mm:ss.xxx], [m:ss.x] and CRLF', () => {
    const { lines } = parseLrc('[1:02]a\r\n[01:03.250]b\r\n[01:04.5]c');
    expect(lines.map((l) => l.start)).toEqual([62, 63.25, 64.5]);
  });
  it('gives repeated text for several stamps on one line, sorted', () => {
    const { lines } = parseLrc('[00:10.00][00:30.00]Chorus\n[00:20.00]Verse');
    expect(lines.map((l) => [l.start, l.text])).toEqual([[10, 'Chorus'], [20, 'Verse'], [30, 'Chorus']]);
  });
  it('applies [offset:] in milliseconds (positive appears sooner) and ignores other tags silently', () => {
    const r = parseLrc('[ar:Someone]\n[ti:Song]\n[offset:500]\n[00:10.00]Hi');
    expect(r.lines[0].start).toBeCloseTo(9.5);
    expect(r.warnings).toEqual([]);
  });
  it('ends the previous line at a blank stamp and makes no line for it', () => {
    const { lines } = parseLrc('[00:10.00]A\n[00:12.00]\n[00:20.00]B');
    expect(lines.map((l) => [l.text, l.end])).toEqual([['A', 12], ['B', 20 + MAX_HOLD]]);
  });
  it('gives estimated words to plain lines', () => {
    const { lines } = parseLrc('[00:00.00]hello world');
    expect(lines[0].words?.map((w) => w.source)).toEqual(['estimated', 'estimated']);
  });
});

describe('parseLrc same stamp', () => {
  it('joins lines that share a timestamp (original and translation) so none overlap or hide', () => {
    const { lines } = parseLrc('[00:01.00]A\n[00:01.00]B\n[00:05.00]C');
    expect(lines.map((l) => [l.start, l.end, l.text])).toEqual([[1, 5, 'A / B'], [5, 11, 'C']]);
  });
});

describe('parseLrc enhanced', () => {
  it('reads word stamps as enhanced words ending at the next stamp or the line end', () => {
    const { lines } = parseLrc('[00:10.00]<00:10.00>Hello <00:11.00>world\n[00:13.00]x');
    expect(lines[0].text).toBe('Hello world');
    expect(lines[0].words).toEqual([
      { start: 10, end: 11, text: 'Hello', source: 'enhanced' },
      { start: 11, end: 13, text: 'world', source: 'enhanced' },
    ]);
  });
});

describe('parseLrc bad input', () => {
  it('warns and keeps going on garbage', () => {
    for (const bad of ['garbage', '[xx:yy]foo', '[00:99.00]nope']) {
      const r = parseLrc(bad);
      expect(r.lines).toEqual([]);
      expect(r.warnings.length).toBe(1);
    }
  });
  it('gives nothing for empty or metadata-only input', () => {
    expect(parseLrc('')).toEqual({ lines: [], warnings: [] });
    expect(parseLrc('[ar:A]\n\n[ti:B]\n')).toEqual({ lines: [], warnings: [] });
  });
  it('sorts unsorted input, joins ties in input order and gives unique ids', () => {
    const { lines } = parseLrc('[00:20.00]c\n[00:10.00]a\n[00:10.00]b\n[00:05.00]z');
    expect(lines.map((l) => l.text)).toEqual(['z', 'a / b', 'c']);
    expect(new Set(lines.map((l) => l.id)).size).toBe(3);
  });
});

describe('writeLrc', () => {
  const src = '[00:10.00]First\n[00:14.00]\n[00:20.00]Second line\n[00:25.00]<00:25.00>Third <00:26.50>one\n[00:30.00]Last';
  it('round trips starts, ends and text within ROUND_TRIP_EPS', () => {
    const a = parseLrc(src).lines;
    const b = parseLrc(writeLrc(a)).lines;
    expect(b).toHaveLength(a.length);
    a.forEach((l, i) => {
      expect(b[i].text).toBe(l.text);
      expect(Math.abs(b[i].start - l.start)).toBeLessThan(ROUND_TRIP_EPS);
      expect(Math.abs(b[i].end - l.end)).toBeLessThan(ROUND_TRIP_EPS);
    });
  });
  it('writes a blank stamp after a line that ends before the next, and after the last', () => {
    const out = writeLrc(parseLrc(src).lines).split('\n');
    expect(out).toContain('[00:14.00]');
    expect(out[out.length - 1].endsWith(']') || out[out.length - 1] === '').toBe(true);
    expect(out.join('\n')).toContain(`[00:${30 + MAX_HOLD}.00]`);
  });
  it('writes word stamps only for lines with non-estimated words', () => {
    const out = writeLrc(parseLrc(src).lines);
    expect(out).toContain('[00:25.00]<00:25.00>Third <00:26.50>one');
    expect(out).not.toContain('<00:20');
  });
});
