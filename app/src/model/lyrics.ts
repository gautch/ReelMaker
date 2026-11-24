export type WordSource = 'lrc' | 'enhanced' | 'estimated';
export interface LyricWord { start: number; end: number; text: string; source: WordSource }
export interface LyricLine { id: string; start: number; end: number; text: string; words?: LyricWord[] }
export type TitlePlacement = 'bottom-left' | 'bottom-centre' | 'top' | 'none';
export interface LyricsData { lines: LyricLine[]; titlePlacement: TitlePlacement }

export const defaultLyrics: LyricsData = { lines: [], titlePlacement: 'bottom-left' };

export const MAX_HOLD = 6; // longest a line stays up when the LRC gives no end
export const MIN_GAP = 0.05; // room left before the next line by addLine
export const MIN_LINE = 0.1; // shortest a line can be dragged to
export const ROUND_TRIP_EPS = 0.01;
const NEW_LINE_LEN = 3;

let counter = 0;
export const newLineId = () => `l${++counter}`;

/** After loading, make newLineId() exceed every loaded `l<N>` id (never lowers the counter). */
export function reseedLineIds(lines: readonly { id: string }[]): void {
  for (const l of lines) {
    const hit = /^l(\d+)$/.exec(l.id);
    if (hit && Number(hit[1]) <= 1e9) counter = Math.max(counter, Number(hit[1]));
  }
}

const byStart = (a: LyricLine, b: LyricLine) => a.start - b.start;

export function estimateWords(text: string, start: number, end: number): LyricWord[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const weights = words.map((w) => Math.max(1, (w.match(/[aeiouy]+/gi) ?? []).length));
  const total = weights.reduce((a, b) => a + b, 0);
  let t = start;
  return words.map((w, i) => {
    const s = t;
    t = i === words.length - 1 ? end : t + ((end - start) * weights[i]) / total;
    return { start: s, end: t, text: w, source: 'estimated' };
  });
}

export function activeLine(lines: readonly LyricLine[], t: number): LyricLine | null {
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].start <= t) return t < lines[i].end ? lines[i] : null;
  return null;
}

/** Drags a line's edge(s) ('edge') or the whole line ('move'), kept between its neighbours and at least MIN_LINE long. Never reorders. */
export function retimeLine(lines: LyricLine[], id: string, patch: { start?: number; end?: number }, mode: 'edge' | 'move'): LyricLine[] {
  const i = lines.findIndex((l) => l.id === id);
  if (i < 0) return lines;
  const l = lines[i];
  const lo = i > 0 ? lines[i - 1].end : 0;
  const hi = i < lines.length - 1 ? lines[i + 1].start : Infinity;
  let start = l.start, end = l.end;
  if (mode === 'move') {
    const len = l.end - l.start;
    if (patch.start !== undefined && hi - lo >= len) { start = Math.min(Math.max(patch.start, lo), hi - len); end = start + len; }
  } else {
    if (patch.start !== undefined) start = Math.min(Math.max(patch.start, lo), l.end - MIN_LINE);
    if (patch.end !== undefined) end = Math.max(Math.min(patch.end, hi), start + MIN_LINE);
  }
  if (start === l.start && end === l.end) return lines;
  return lines.map((x, k) => (k === i ? { ...x, start, end } : x));
}

export function setLineText(lines: LyricLine[], id: string, text: string): LyricLine[] {
  const i = lines.findIndex((l) => l.id === id);
  if (i < 0 || lines[i].text === text) return lines;
  return lines.map((l, k) => (k === i ? { id: l.id, start: l.start, end: l.end, text } : l)); // words no longer match the text
}

export function splitLine(lines: LyricLine[], id: string, charIndex: number): LyricLine[] {
  const i = lines.findIndex((l) => l.id === id);
  if (i < 0) return lines;
  const l = lines[i];
  const a = l.text.slice(0, charIndex).trim(), b = l.text.slice(charIndex).trim();
  if (!a || !b) return lines;
  const mid = l.start + (charIndex / l.text.length) * (l.end - l.start);
  const out = [...lines];
  out.splice(i, 1, { id: l.id, start: l.start, end: mid, text: a }, { id: newLineId(), start: mid, end: l.end, text: b });
  return out;
}

export function mergeLine(lines: LyricLine[], id: string): LyricLine[] {
  const i = lines.findIndex((l) => l.id === id);
  if (i < 0 || i === lines.length - 1) return lines;
  const a = lines[i], b = lines[i + 1];
  const out = [...lines];
  out.splice(i, 2, { id: a.id, start: a.start, end: b.end, text: `${a.text} ${b.text}`.trim() });
  return out;
}

/** A new empty line at t, NEW_LINE_LEN long and ending before the next line; id is null when there is no room. */
export function addLine(lines: LyricLine[], t: number): { lines: LyricLine[]; id: string | null } {
  const prev = [...lines].reverse().find((l) => l.start <= t);
  const next = lines.find((l) => l.start > t);
  const start = Math.max(t, prev ? prev.end : 0);
  const end = Math.min(start + NEW_LINE_LEN, next ? next.start - MIN_GAP : Infinity);
  if (end - start < MIN_LINE) return { lines, id: null };
  const line: LyricLine = { id: newLineId(), start, end, text: '' };
  return { lines: [...lines, line].sort(byStart), id: line.id };
}

export function removeLine(lines: LyricLine[], id: string): LyricLine[] {
  return lines.some((l) => l.id === id) ? lines.filter((l) => l.id !== id) : lines;
}
