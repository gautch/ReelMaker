import type { FontId, Preset } from '../lyrics/blend';
import type { PresetId } from '../lyrics/presets';
import { defaultMotion, type MotionSettings } from '../lyrics/motion';
import type { CameraAngle } from '../lyrics/camera';
import type { Placement } from '../lyrics/place';
import type { FlatStyle } from '../lyrics/flat';

export type WordSource = 'lrc' | 'enhanced' | 'estimated';
export interface LyricWord { start: number; end: number; text: string; source: WordSource }
/** `glint`: one band of light crosses the line once (absent means off). */
export interface LyricLine { id: string; start: number; end: number; text: string; words?: LyricWord[]; glint?: true }
export type TitlePlacement = 'bottom-left' | 'bottom-centre' | 'top' | 'none';
export type TweakId = 'depth' | 'bevel' | 'glow' | 'light' | 'gloss';
/** The look of the 3D text. `preset` is the edited copy of the shipped look (null until a colour is edited); `tweaks` are multipliers over it. */
export interface LyricsStyle { presetId: PresetId; intensity: number; preset: Preset | null; tweaks: Partial<Record<TweakId, number>>; font: FontId | null; camera?: CameraAngle /* absent means DEFAULT_CAMERA */; place?: Placement /* absent means middle centre at full size */; flat?: FlatStyle /* present means the 2D look is chosen */ }
export type IntensityCurve = 'linear' | 'ease-in' | 'ease-out' | 's-curve' | 'hard';
/** A stretch of the song that raises the intensity of the lyric lines in it: `level` 0 to 1, fades in seconds inside the range. */
export interface IntensityRange { id: string; start: number; end: number; level: number; fadeIn: number; fadeOut: number; curve: IntensityCurve }
export interface IntensityData { ranges: IntensityRange[]; fromDrops: boolean }
export interface LyricsData { lines: LyricLine[]; titlePlacement: TitlePlacement; style: LyricsStyle; intensity: IntensityData; motion: MotionSettings }

export const defaultStyle: LyricsStyle = { presetId: 'gold', intensity: 0, preset: null, tweaks: {}, font: null };
export const defaultIntensity: IntensityData = { ranges: [], fromDrops: false };
export const defaultLyrics: LyricsData = { lines: [], titlePlacement: 'bottom-left', style: defaultStyle, intensity: defaultIntensity, motion: defaultMotion };

export const MAX_RANGES = 500;
export const DEFAULT_FADE = 0.5; // seconds

export const MAX_HOLD = 6; // longest a line stays up when the LRC gives no end
export const MIN_GAP = 0.05; // room left before the next line by addLine
export const MIN_LINE = 0.1; // shortest a line can be dragged to
export const ROUND_TRIP_EPS = 0.01;
const NEW_LINE_LEN = 3;

let counter = 0;
export const newLineId = () => `l${++counter}`;

/** After loading, make newLineId() exceed every loaded `l<N>` id (never lowers the counter). */
let rangeCounter = 0;
export const newRangeId = () => `i${++rangeCounter}`;

/** After loading, make newRangeId() exceed every loaded `i<N>` id (never lowers the counter). */
export function reseedRangeIds(ranges: readonly { id: string }[]): void {
  for (const r of ranges) {
    const hit = /^i(\d+)$/.exec(r.id);
    if (hit && Number(hit[1]) <= 1e9) rangeCounter = Math.max(rangeCounter, Number(hit[1]));
  }
}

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

const TOUCH = 0.005; // lines closer than this share a boundary

/** The line moved to [start, end], its word times scaled with it. */
function rescale(l: LyricLine, start: number, end: number): LyricLine {
  if (start === l.start && end === l.end) return l;
  const k = l.end > l.start ? (end - start) / (l.end - l.start) : 1;
  const moved: LyricLine = { ...l, start, end };
  if (l.words) moved.words = l.words.map((w) => ({ ...w, start: start + (w.start - l.start) * k, end: start + (w.end - l.start) * k }));
  return moved;
}

/**
 * Drags a line's edge(s) ('edge') or the whole line ('move'). A neighbour that touches the line shares the boundary and follows it
 * (and keeps MIN_LINE); a neighbour with a gap stops the drag at its edge. Never reorders. Word times move with their line.
 * `apart` leaves a touching neighbour where it is, which is how a gap is opened.
 */
export function retimeLine(lines: LyricLine[], id: string, patch: { start?: number; end?: number }, mode: 'edge' | 'move', apart = false): LyricLine[] {
  const i = lines.findIndex((l) => l.id === id);
  if (i < 0) return lines;
  const l = lines[i], prev = lines[i - 1], next = lines[i + 1];
  const pTouch = !apart && !!prev && l.start - prev.end <= TOUCH, nTouch = !apart && !!next && next.start - l.end <= TOUCH;
  const lo = prev ? (pTouch ? prev.start + MIN_LINE : prev.end) : 0;
  const hi = next ? (nTouch ? next.end - MIN_LINE : next.start) : Infinity;
  let start = l.start, end = l.end;
  if (mode === 'move') {
    const len = l.end - l.start;
    if (patch.start !== undefined && hi - lo >= len) { start = Math.min(Math.max(patch.start, lo), hi - len); end = start + len; }
  } else {
    if (patch.start !== undefined) start = Math.min(Math.max(patch.start, lo), l.end - MIN_LINE);
    if (patch.end !== undefined) end = Math.max(Math.min(patch.end, hi), start + MIN_LINE);
  }
  if (start === l.start && end === l.end) return lines;
  return lines.map((x, k) => {
    if (k === i) return rescale(x, start, end);
    if (k === i - 1 && pTouch) return rescale(x, x.start, start);
    if (k === i + 1 && nTouch) return rescale(x, end, x.end);
    return x;
  });
}

const flags = (l: LyricLine): { glint?: true } => (l.glint ? { glint: true } : {});

export function setLineText(lines: LyricLine[], id: string, text: string): LyricLine[] {
  const i = lines.findIndex((l) => l.id === id);
  if (i < 0 || lines[i].text === text) return lines;
  return lines.map((l, k) => (k === i ? { id: l.id, start: l.start, end: l.end, text, ...flags(l) } : l)); // words no longer match the text
}

export function splitLine(lines: LyricLine[], id: string, charIndex: number): LyricLine[] {
  const i = lines.findIndex((l) => l.id === id);
  if (i < 0) return lines;
  const l = lines[i];
  const a = l.text.slice(0, charIndex).trim(), b = l.text.slice(charIndex).trim();
  if (!a || !b) return lines;
  const mid = l.start + (charIndex / l.text.length) * (l.end - l.start);
  const out = [...lines];
  out.splice(i, 1, { id: l.id, start: l.start, end: mid, text: a, ...flags(l) }, { id: newLineId(), start: mid, end: l.end, text: b });
  return out;
}

export function mergeLine(lines: LyricLine[], id: string): LyricLine[] {
  const i = lines.findIndex((l) => l.id === id);
  if (i < 0 || i === lines.length - 1) return lines;
  const a = lines[i], b = lines[i + 1];
  const out = [...lines];
  out.splice(i, 2, { id: a.id, start: a.start, end: b.end, text: `${a.text} ${b.text}`.trim(), ...flags(a.glint ? a : b) });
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
