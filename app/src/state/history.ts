import type { Project } from '../model/types';

export interface Step { project: Project; label?: string }
export interface History { past: Step[]; future: Step[]; lastKey: string | null; lastAt: number }
export const HISTORY_LIMIT = 100;
export const MERGE_MS = 500;
export const GESTURE_PREFIX = 'gesture:';
export const EMPTY_HISTORY: History = Object.freeze({ past: [], future: [], lastKey: null, lastAt: -Infinity }) as History;
export interface RecordOpts { label?: string; key?: string }
export const DANGLING_NOTICE = 'Undo restored settings that used removed media; those references were cleared.';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The changed paths between two projects, one level deep, sorted and comma-joined (for example "dials.darken,text.title"). */
export function changeKey(a: Project, b: Project): string {
  const ra = a as unknown as Rec, rb = b as unknown as Rec;
  const out: string[] = [];
  for (const k of new Set([...Object.keys(ra), ...Object.keys(rb)])) {
    const av = ra[k], bv = rb[k];
    if (av === bv) continue;
    if (isRec(av) && isRec(bv)) {
      const before = out.length;
      for (const s of new Set([...Object.keys(av), ...Object.keys(bv)])) if (av[s] !== bv[s]) out.push(`${k}.${s}`);
      if (out.length === before) out.push(k);
    } else out.push(k);
  }
  return out.sort().join(',');
}

const FIELD_LABELS: Record<string, string> = {
  'text.title': 'Edited title', 'text.artist': 'Edited artist', 'text.smallCaps': 'Edited small caps', 'text.key': 'Edited key',
  'text.tempo': 'Edited tempo text', 'text.showTempo': 'Toggled tempo text',
  'dials.darken': 'Changed Darken', 'dials.textScale': 'Changed text scale', 'dials.position': 'Changed position',
  'clip.start': 'Moved clip', 'clip.length': 'Changed clip length',
  'background.mediaId': 'Changed background', 'background.focus': 'Moved focus',
};
const TOP_LABELS: Record<string, string> = {
  text: 'Edited text', dials: 'Changed dials', layoutId: 'Changed layout', typefaceId: 'Changed typeface', waveformStyle: 'Changed waveform',
  waveformSource: 'Changed waveform source', accent: 'Changed accent', overrides: 'Changed ratio settings', clip: 'Changed clip',
  background: 'Changed background', tempo: 'Changed tempo', reaction: 'Changed reactions', textAlternates: 'Edited alternate lines',
  waveRange: 'Changed waveform range', cuts: 'Changed cuts', direction: 'Changed direction', markers: 'Edited markers',
};
const own = (o: Record<string, string>, k: string) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

export function defaultLabel(key: string): string | undefined {
  const exact = own(FIELD_LABELS, key);
  if (exact) return exact;
  const tops = new Set(key.split(',').map((p) => p.split('.')[0]));
  return tops.size === 1 ? own(TOP_LABELS, [...tops][0]) : undefined;
}

export function record(h: History, prev: Project, next: Project, now: number, opts: RecordOpts = {}): History {
  if (prev === next) return h;
  const key = opts.key ?? changeKey(prev, next);
  if (h.past.length > 0 && h.lastKey === key && (key.startsWith(GESTURE_PREFIX) || now - h.lastAt <= MERGE_MS)) {
    return { past: h.past, future: [], lastKey: key, lastAt: now };
  }
  const label = opts.label ?? defaultLabel(key);
  const past = [...h.past, label === undefined ? { project: prev } : { project: prev, label }];
  if (past.length > HISTORY_LIMIT) past.splice(0, past.length - HISTORY_LIMIT);
  return { past, future: [], lastKey: key, lastAt: now };
}

const moved = (project: Project, label: string | undefined): Step => (label === undefined ? { project } : { project, label });

export function undo(h: History, current: Project): { history: History; project: Project } | null {
  const step = h.past[h.past.length - 1];
  if (!step) return null;
  return { project: step.project, history: { past: h.past.slice(0, -1), future: [...h.future, moved(current, step.label)], lastKey: null, lastAt: -Infinity } };
}

export function redo(h: History, current: Project): { history: History; project: Project } | null {
  const step = h.future[h.future.length - 1];
  if (!step) return null;
  return { project: step.project, history: { past: [...h.past, moved(current, step.label)], future: h.future.slice(0, -1), lastKey: null, lastAt: -Infinity } };
}

/** Applies a change that is not an undo step (the analysis tempo) to every stored snapshot, so undo never reverts it. */
export function rebase(h: History, fn: (p: Project) => Project): History {
  if (h.past.length === 0 && h.future.length === 0) return h;
  const map = (s: Step): Step => ({ ...s, project: fn(s.project) });
  return { ...h, past: h.past.map(map), future: h.future.map(map) };
}

export function sanitizeMediaRefs(p: Project, mediaIds: ReadonlySet<string>): { project: Project; dropped: boolean } {
  const bgGone = p.background.mediaId !== null && !mediaIds.has(p.background.mediaId);
  const pool = p.cuts.pool.filter((id) => mediaIds.has(id));
  const poolGone = pool.length !== p.cuts.pool.length;
  if (!bgGone && !poolGone) return { project: p, dropped: false };
  return {
    project: { ...p, background: bgGone ? { ...p.background, mediaId: null } : p.background, cuts: poolGone ? { ...p.cuts, pool } : p.cuts },
    dropped: true,
  };
}

const enders = new Set<() => void>();
export function onGestureInterrupt(fn: () => void): () => void {
  enders.add(fn);
  return () => { enders.delete(fn); };
}
export function interruptGestures(): void { for (const fn of [...enders]) fn(); }
let gestureSeq = 0;
export const newGestureKey = () => `${GESTURE_PREFIX}${++gestureSeq}`;
