import type { Ratio } from '../model/types';

/** How many characters a row may hold before a line wraps: 9:16 is narrow, 16:9 wide. */
export const ROW_CHARS: Record<Ratio, number> = { '9:16': 16, '16:9': 28 };

const size = (s: string) => [...s].length; // code points, so an emoji counts once

/**
 * Splits a lyric line into at most `maxRows` rows at word breaks, as even in length as possible. A line that fits stays one row, a word
 * longer than `maxChars` stays whole, and more rows than allowed are folded (the rows then run past `maxChars`).
 */
export function wrapRows(text: string, maxChars: number, maxRows = 3): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const whole = words.join(' ');
  const total = size(whole);
  if (total <= maxChars || maxRows <= 1) return [whole];
  const rows = Math.min(maxRows, words.length, Math.ceil(total / maxChars));
  const target = total / rows;
  const lens = words.map(size);
  const rowLen = (a: number, b: number) => lens.slice(a, b).reduce((x, y) => x + y, 0) + (b - a - 1);
  // best[r][i]: least total squared distance from the target length when the first i words fill r rows
  const best: number[][] = Array.from({ length: rows + 1 }, () => Array<number>(words.length + 1).fill(Infinity));
  const cut: number[][] = Array.from({ length: rows + 1 }, () => Array<number>(words.length + 1).fill(0));
  best[0][0] = 0;
  for (let r = 1; r <= rows; r++) {
    for (let i = r; i <= words.length; i++) {
      for (let j = r - 1; j < i; j++) {
        const cost = best[r - 1][j] + (rowLen(j, i) - target) ** 2;
        if (cost < best[r][i]) { best[r][i] = cost; cut[r][i] = j; }
      }
    }
  }
  const out: string[] = [];
  for (let r = rows, i = words.length; r > 0; r--) {
    const j = cut[r][i];
    out.unshift(words.slice(j, i).join(' '));
    i = j;
  }
  return out;
}
