import { describe, it, expect } from 'vitest';
import { ROW_CHARS, wrapRows } from '../src/lyrics/wrap';

const len = (s: string) => [...s].length;

describe('wrapRows', () => {
  it('gives no rows for empty or blank text', () => {
    expect(wrapRows('', 16)).toEqual([]);
    expect(wrapRows('   \n\t ', 16)).toEqual([]);
  });
  it('keeps a line that fits on one row and collapses whitespace', () => {
    expect(wrapRows('Hello world', 16)).toEqual(['Hello world']);
    expect(wrapRows('  a   b ', 16)).toEqual(['a b']);
  });
  it('splits a long line into balanced rows at word breaks without losing a word', () => {
    const text = 'I just wanna dance all night with you';
    const rows = wrapRows(text, 16);
    expect(rows).toHaveLength(3);
    expect(rows.join(' ')).toBe(text);
    for (const r of rows) expect(len(r)).toBeLessThanOrEqual(16);
    expect(Math.max(...rows.map(len)) - Math.min(...rows.map(len))).toBeLessThanOrEqual(8);
  });
  it('uses two rows when two are enough', () => {
    expect(wrapRows('the quick brown fox jumps', 16)).toHaveLength(2);
  });
  it('never gives more than the maximum number of rows and loses no word', () => {
    const text = Array.from({ length: 40 }, (_, i) => `w${i}`).join(' ');
    const rows = wrapRows(text, 16);
    expect(rows.length).toBeLessThanOrEqual(3);
    expect(rows.join(' ')).toBe(text);
    expect(wrapRows(text, 16, 2).length).toBeLessThanOrEqual(2);
  });
  it('keeps a word longer than the row whole', () => {
    const word = 'a'.repeat(60);
    expect(wrapRows(word, 16)).toEqual([word]);
    expect(wrapRows(`hi ${word} yo`, 16).some((r) => r.includes(word))).toBe(true);
  });
  it('never splits inside an emoji or other multi-code-unit character', () => {
    const text = 'love 😀😀😀 forever baby you are mine';
    const rows = wrapRows(text, 16);
    expect(rows.join(' ')).toBe(text);
    for (const r of rows) expect(/[\ud800-\udbff]$/.test(r) || /^[\udc00-\udfff]/.test(r)).toBe(false);
  });
  it('passes non-Latin text through unchanged', () => {
    const text = 'Привет мир 你好世界 こんにちは';
    expect(wrapRows(text, 16).join(' ')).toBe(text);
  });
  it('has a narrower limit for 9:16 than for 16:9', () => {
    expect(ROW_CHARS['9:16']).toBe(16);
    expect(ROW_CHARS['16:9']).toBe(28);
    const text = 'I just wanna dance all night with you';
    expect(wrapRows(text, ROW_CHARS['16:9']).length).toBeLessThan(wrapRows(text, ROW_CHARS['9:16']).length);
  });
});
