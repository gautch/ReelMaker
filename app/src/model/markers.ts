import { barLength, beatLength, nearestBar } from '../analysis/tempoMath';
import type { Tempo } from './types';

export type PointAction = 'flash' | 'cut' | 'punch' | 'next-line' | 'blank';
export type RangeState = 'breakdown' | 'drop' | 'blackout' | 'freeze' | 'spotlight' | 'fade-to-black' | 'fade-from-black' | 'fade-to-white' | 'fade-from-white' | 'hold-black' | 'hold-white';
export interface PointMarker { id: string; kind: 'point'; t: number; action: PointAction }
export interface RangeMarker { id: string; kind: 'range'; t: number; end: number; state: RangeState }
export interface SectionMarker { id: string; kind: 'section'; t: number; label: string }
export type Marker = PointMarker | RangeMarker | SectionMarker;
export type MarkerKind = Marker['kind'];
export type MarkerDraft = Omit<PointMarker, 'id'> | Omit<RangeMarker, 'id'> | Omit<SectionMarker, 'id'>;

export const POINT_ACTIONS = ['flash', 'cut', 'punch', 'next-line', 'blank'] as const satisfies readonly PointAction[];
export const RANGE_STATES = ['breakdown', 'drop', 'blackout', 'freeze', 'spotlight', 'fade-to-black', 'fade-from-black', 'fade-to-white', 'fade-from-white', 'hold-black', 'hold-white'] as const satisfies readonly RangeState[];
export const MARKER_KINDS = ['point', 'range', 'section'] as const satisfies readonly MarkerKind[];

/** Markers of the same kind closer than this (seconds) are merged on placement. */
export const MERGE_EPS = 0.001;
/** Range ramp and minimum length without a tempo (seconds). */
export const NO_TEMPO_QUARTER = 0.15;
export const SECTION_LABEL_MAX = 40;
export const MAX_MARKERS = 2000;

export interface MarkerCtx { tempo: Tempo | null; duration: number }

let counter = 0;
export const newMarkerId = () => `k${++counter}`;

/** After loading, make newMarkerId() exceed every loaded `k<N>` id (never lowers the counter; ignores suffixes above 1e9). */
export function reseedMarkerIds(ms: { id: string }[]): void {
  for (const m of ms) {
    const hit = /^k(\d+)$/.exec(m.id);
    if (hit && Number(hit[1]) <= 1e9) counter = Math.max(counter, Number(hit[1]));
  }
}

export const compareMarkers = (a: Marker, b: Marker): number => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export const sortMarkers = (ms: readonly Marker[]): Marker[] => [...ms].sort(compareMarkers);

const validTempo = (tempo: Tempo | null): tempo is Tempo => tempo !== null && Number.isFinite(tempo.bpm) && tempo.bpm > 0;
export const quarterBeat = (tempo: Tempo | null): number => (validTempo(tempo) ? beatLength(tempo.bpm) / 4 : NO_TEMPO_QUARTER);
export const defaultRangeLength = (tempo: Tempo | null): number => (validTempo(tempo) ? barLength(tempo.bpm) : 2);

export function snapToGrid(t: number, tempo: Tempo | null): number {
  if (!validTempo(tempo)) return t;
  const b = beatLength(tempo.bpm);
  return tempo.offset + Math.round((t - tempo.offset) / b) * b;
}

const clampT = (t: number, ctx: MarkerCtx) => Math.min(Math.max(0, ctx.duration), Math.max(0, t));

function span(start: number, end: number, ctx: MarkerCtx): { t: number; end: number } {
  const min = quarterBeat(ctx.tempo);
  let a = clampT(Math.min(start, end), ctx);
  const b = clampT(Math.max(start, end, a + min), ctx);
  if (b - a < min) a = Math.max(0, b - min);
  return { t: a, end: b };
}

function normalize(draft: MarkerDraft, ctx: MarkerCtx): MarkerDraft {
  if (draft.kind === 'range') return { ...draft, ...span(draft.t, draft.end, ctx) };
  if (draft.kind === 'section') return { ...draft, t: clampT(draft.t, ctx), label: draft.label.slice(0, SECTION_LABEL_MAX) };
  return { ...draft, t: clampT(draft.t, ctx) };
}

function sameMarker(a: Marker, b: Marker): boolean {
  const ra = a as unknown as Record<string, unknown>, rb = b as unknown as Record<string, unknown>;
  const ka = Object.keys(ra), kb = Object.keys(rb);
  return ka.length === kb.length && ka.every((k) => ra[k] === rb[k]);
}

export function addMarker(ms: readonly Marker[], draft: MarkerDraft, ctx: MarkerCtx): { markers: Marker[]; id: string } {
  const d = normalize(draft, ctx);
  const twin = ms.find((m) => m.kind === d.kind && Math.abs(m.t - d.t) < MERGE_EPS);
  const id = twin ? twin.id : newMarkerId();
  const m = { ...d, id } as Marker;
  // an identical twin: nothing changes, so no undo step and no dirty flag
  if (twin && sameMarker(twin, m)) return { markers: ms as Marker[], id };
  return { markers: sortMarkers(twin ? ms.map((x) => (x === twin ? m : x)) : [...ms, m]), id };
}

/** Applies fn to the marker with this id; returns the same array when fn returns the marker unchanged. */
function replace(ms: readonly Marker[], id: string, fn: (m: Marker) => Marker): Marker[] {
  let changed = false;
  const out = ms.map((m) => {
    if (m.id !== id) return m;
    const n = fn(m);
    if (n !== m) changed = true;
    return n;
  });
  return changed ? sortMarkers(out) : (ms as Marker[]);
}

export function moveMarker(ms: readonly Marker[], id: string, t: number, ctx: MarkerCtx): Marker[] {
  return replace(ms, id, (m) => {
    if (m.kind === 'range') {
      const len = m.end - m.t;
      const s = Math.min(Math.max(0, t), Math.max(0, ctx.duration - len));
      return s === m.t ? m : { ...m, t: s, end: s + len };
    }
    const c = clampT(t, ctx);
    return c === m.t ? m : { ...m, t: c };
  });
}

export function resizeRange(ms: readonly Marker[], id: string, edge: 'start' | 'end', t: number, ctx: MarkerCtx): Marker[] {
  const min = quarterBeat(ctx.tempo);
  return replace(ms, id, (m) => {
    if (m.kind !== 'range') return m;
    if (edge === 'start') {
      const s = Math.max(0, Math.min(clampT(t, ctx), m.end - min));
      return s === m.t ? m : { ...m, t: s };
    }
    const e = Math.min(Math.max(clampT(t, ctx), m.t + min), Math.max(0, ctx.duration));
    // near the track end the minimum length moves the start back instead of pushing the end past the track
    const s = Math.max(0, Math.min(m.t, e - min));
    return e === m.end && s === m.t ? m : { ...m, t: s, end: e };
  });
}

export function setRangeSpan(ms: readonly Marker[], id: string, start: number, end: number, ctx: MarkerCtx): Marker[] {
  return replace(ms, id, (m) => {
    if (m.kind !== 'range') return m;
    const s = span(start, end, ctx);
    return s.t === m.t && s.end === m.end ? m : { ...m, ...s };
  });
}

export function removeMarker(ms: readonly Marker[], id: string): Marker[] {
  return ms.some((m) => m.id === id) ? ms.filter((m) => m.id !== id) : (ms as Marker[]);
}

export function updateMarker(ms: readonly Marker[], id: string, patch: { action?: PointAction; state?: RangeState; label?: string }): Marker[] {
  return replace(ms, id, (m) => {
    if (m.kind === 'point' && patch.action !== undefined && patch.action !== m.action) return { ...m, action: patch.action };
    if (m.kind === 'range' && patch.state !== undefined && patch.state !== m.state) return { ...m, state: patch.state };
    if (m.kind === 'section' && patch.label !== undefined) {
      const label = patch.label.slice(0, SECTION_LABEL_MAX);
      return label === m.label ? m : { ...m, label };
    }
    return m;
  });
}

export interface ActiveMarkers { ranges: RangeMarker[]; points: { marker: PointMarker; u: number }[] }

/** Ranges active at t and point markers whose envelope (spanOf) is still running; only markers inside [from, to). */
export function markersAt(ms: readonly Marker[], t: number, spanOf: (a: PointAction) => number, from = -Infinity, to = Infinity): ActiveMarkers {
  const ranges: RangeMarker[] = [];
  const points: { marker: PointMarker; u: number }[] = [];
  for (const m of ms) {
    if (m.kind === 'range') {
      if (m.t <= t && t < m.end && m.end > from && m.t < to) ranges.push(m);
    } else if (m.kind === 'point') {
      const u = t - m.t;
      const s = spanOf(m.action);
      if (s > 0 && u >= 0 && u < s && m.t >= from && m.t < to) points.push({ marker: m, u });
    }
  }
  return { ranges, points };
}

export function neighbourMarker(ms: readonly Marker[], t: number, dir: -1 | 1): Marker | null {
  if (dir > 0) return ms.find((m) => m.t > t + MERGE_EPS) ?? null;
  for (let i = ms.length - 1; i >= 0; i--) if (ms[i].t < t - MERGE_EPS) return ms[i];
  return null;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Detected sections as section-marker drafts, with the same start rule the SECTIONS lane draws. */
export function sectionsFromDetected(sections: readonly { start: number; label: string }[], tempo: Tempo | null, duration: number): Omit<SectionMarker, 'id'>[] {
  const out: Omit<SectionMarker, 'id'>[] = [];
  let last = -Infinity;
  sections.forEach((s, i) => {
    const raw = i === 0 ? 0 : tempo ? nearestBar(tempo, s.start) : s.start;
    const t = Math.min(Math.max(0, raw), duration);
    if (t <= last + MERGE_EPS || t >= duration) return;
    last = t;
    out.push({ kind: 'section', t, label: capital(s.label).slice(0, SECTION_LABEL_MAX) });
  });
  return out;
}

export function replaceSections(ms: readonly Marker[], drafts: readonly Omit<SectionMarker, 'id'>[]): Marker[] {
  return sortMarkers([...ms.filter((m) => m.kind !== 'section'), ...drafts.map((d): Marker => ({ ...d, id: newMarkerId() }))]);
}
