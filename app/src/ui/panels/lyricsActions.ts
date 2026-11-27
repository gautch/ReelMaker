import { addLine, mergeLine, removeLine, setLineText, splitLine, type LyricLine, type TitlePlacement } from '../../model/lyrics';
import { defaultLayoutFor, type Project, type ProjectKind } from '../../model/types';
import { newGestureKey } from '../../state/history';
import { useStore } from '../../state/store';

const withLines = (p: Project, lines: LyricLine[]): Project => (lines === p.lyrics.lines ? p : { ...p, lyrics: { ...p.lyrics, lines } });

/** Switching kind resets the layout to that kind's default; the lyrics are kept. */
export function setKind(p: Project, kind: ProjectKind): Project {
  return p.kind === kind ? p : { ...p, kind, layoutId: defaultLayoutFor(kind) };
}
export const importLines = (p: Project, lines: LyricLine[]): Project => ({ ...p, lyrics: { ...p.lyrics, lines } });
export const setPlacement = (p: Project, v: TitlePlacement): Project => (p.lyrics.titlePlacement === v ? p : { ...p, lyrics: { ...p.lyrics, titlePlacement: v } });
export const editLyricText = (p: Project, id: string, text: string): Project => withLines(p, setLineText(p.lyrics.lines, id, text));
export const splitLyricLine = (p: Project, id: string, at: number): Project => withLines(p, splitLine(p.lyrics.lines, id, at));
export const mergeLyricLine = (p: Project, id: string): Project => withLines(p, mergeLine(p.lyrics.lines, id));
export const deleteLyricLine = (p: Project, id: string): Project => withLines(p, removeLine(p.lyrics.lines, id));
export function toggleGlint(p: Project, id: string): Project {
  if (!p.lyrics.lines.some((l) => l.id === id)) return p;
  return withLines(p, p.lyrics.lines.map((l) => {
    if (l.id !== id) return l;
    const { glint, ...rest } = l;
    return glint ? rest : { ...rest, glint: true };
  }));
}
export const addLyricLine = (p: Project, t: number): Project => withLines(p, addLine(p.lyrics.lines, t).lines);

export function formatClock(t: number): string {
  const cs = Math.max(0, Math.round(t * 100));
  const m = Math.floor(cs / 6000), s = Math.floor((cs % 6000) / 100), c = cs % 100;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

/** "mm:ss.xx", "m:ss" or plain seconds; null when it is not a time. */
export function parseClock(text: string): number | null {
  const m = /^\s*(?:(\d+):)?(\d+(?:\.\d+)?)\s*$/.exec(text);
  if (!m) return null;
  const t = (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2]);
  return Number.isFinite(t) ? t : null;
}

/** The new start for a start-time field, or null when the text is unchanged, unparsable or the same time (so focus and blur alone record nothing). */
export function startTimeCommit(draft: string, start: number): number | null {
  if (draft === formatClock(start)) return null;
  const t = parseClock(draft);
  return t === null || t === start ? null : t;
}

/** One labelled undo step per call (a fresh gesture key stops quick edits from merging into one step). */
export function runLyricsEdit(fn: (p: Project) => Project, label: string): void {
  useStore.getState().updateProject(fn, { label, key: newGestureKey() });
}

let dragKey = '';
let dragAt = 0;
const DRAG_PAUSE_MS = 500;

/** For sliders and colour pickers, which fire on every tick: ticks less than half a second apart share one undo step. */
export function runLyricsDrag(fn: (p: Project) => Project, label: string): void {
  const now = Date.now();
  if (!dragKey || now - dragAt > DRAG_PAUSE_MS) dragKey = newGestureKey();
  dragAt = now;
  useStore.getState().updateProject(fn, { label, key: dragKey });
}

/** A gesture with a clear start (a pointer drag): all its changes are one undo step, however long the pointer rests. */
export function startLyricsGesture(label: string): (fn: (p: Project) => Project) => void {
  const key = newGestureKey();
  return (fn) => useStore.getState().updateProject(fn, { label, key });
}

/**
 * Where Split cuts a line: at the cursor when it sits inside the text, otherwise at the word break nearest the middle (so the button
 * still works when the field was never clicked). Null when the text has nothing to split at.
 */
export function splitIndexFor(text: string, cursor: number | null): number | null {
  const cuts = (i: number) => text.slice(0, i).trim() !== '' && text.slice(i).trim() !== '';
  if (cursor !== null && cursor > 0 && cursor < text.length && cuts(cursor)) return cursor;
  let best: number | null = null;
  for (let i = 1; i < text.length; i++) {
    if (/\s/.test(text[i]) && cuts(i) && (best === null || Math.abs(i - text.length / 2) < Math.abs(best - text.length / 2))) best = i;
  }
  return best;
}
