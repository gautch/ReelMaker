import { defaultRangeLength, MAX_MARKERS, MERGE_EPS, type Marker, type MarkerDraft, type MarkerKind, type RangeState } from '../../model/markers';
import type { Tempo } from '../../model/types';
import { newGestureKey } from '../../state/history';
import { POINT_COLOR, POINT_LABEL, RANGE_LANE_LABEL, rangeLaneColor, type MarkerTypeId } from './markerLabels';
import { timeToX, type Viewport } from './viewport';

export const MARKER_LANE_H = 56;
export const ROW = { section: { y: 0, h: 16 }, range: { y: 18, h: 18 }, point: { y: 38, h: 18 } } as const;
export const EDGE_PX = 5;
export const POINT_PX = 6;

export interface LaneShape { id: string; kind: MarkerKind; x0: number; x1: number; label: string; color: string; ink: string; inClip: boolean }

export function laneShapes(ms: readonly Marker[], vp: Viewport, width: number, duration: number, clipStart: number, clipEnd: number): LaneShape[] {
  const out: LaneShape[] = [];
  const starts = ms.filter((m) => m.kind === 'section').map((m) => m.t);
  for (const m of ms) {
    let end = m.t, label: string, color: string, ink: string;
    if (m.kind === 'section') {
      const next = starts.find((s) => s > m.t + MERGE_EPS);
      end = next ?? Math.max(m.t, duration);
      label = m.label || 'Section'; color = '--viz-section-intro'; ink = '--viz-marker-section';
    } else if (m.kind === 'range') {
      end = m.end; label = RANGE_LANE_LABEL[m.state]; color = rangeLaneColor(m.state); ink = '--color-white';
    } else {
      label = POINT_LABEL[m.action]; color = POINT_COLOR[m.action]; ink = color;
    }
    const x0 = timeToX(m.t, vp, width), x1 = timeToX(end, vp, width);
    if (x1 < -8 || x0 > width + 8) continue;
    const inClip = m.kind === 'point' ? m.t >= clipStart && m.t < clipEnd : end > clipStart && m.t < clipEnd;
    out.push({ id: m.id, kind: m.kind, x0, x1, label, color, ink, inClip });
  }
  return out;
}

export type HitPart = 'body' | 'start' | 'end';

export function markerHit(ms: readonly Marker[], vp: Viewport, width: number, duration: number, x: number, y: number): { id: string; part: HitPart } | null {
  const shapes = laneShapes(ms, vp, width, duration, -Infinity, Infinity);
  if (y >= ROW.point.y) {
    let best: LaneShape | null = null;
    for (const s of shapes) {
      if (s.kind !== 'point' || Math.abs(s.x0 - x) > POINT_PX) continue;
      if (!best || Math.abs(s.x0 - x) < Math.abs(best.x0 - x)) best = s;
    }
    return best ? { id: best.id, part: 'body' } : null;
  }
  const kind: MarkerKind = y >= ROW.range.y ? 'range' : 'section';
  for (let i = shapes.length - 1; i >= 0; i--) { // the latest start is drawn on top
    const s = shapes[i];
    if (s.kind !== kind) continue;
    if (kind === 'section') { if (x >= s.x0 - EDGE_PX && x < s.x1) return { id: s.id, part: 'body' }; continue; }
    if (x < s.x0 - EDGE_PX || x > s.x1 + EDGE_PX) continue;
    const dEnd = Math.abs(x - s.x1), dStart = Math.abs(x - s.x0);
    // a narrow range has both edge zones under the pointer: take the nearer edge so its start stays grabbable
    if (dEnd <= EDGE_PX && dStart <= EDGE_PX) return { id: s.id, part: dStart < dEnd ? 'start' : 'end' };
    if (dEnd <= EDGE_PX) return { id: s.id, part: 'end' };
    if (dStart <= EDGE_PX) return { id: s.id, part: 'start' };
    return { id: s.id, part: 'body' };
  }
  return null;
}

export function draftFor(type: MarkerTypeId, t: number, state: RangeState, tempo: Tempo | null): MarkerDraft {
  if (type === 'section') return { kind: 'section', t, label: 'Section' };
  if (type === 'range') return { kind: 'range', t, end: t + defaultRangeLength(tempo), state };
  return { kind: 'point', t, action: type };
}

/** Seconds typed in the inspector ("12.5" or "12.5 s"); null when not a finite, non-negative number. */
export function parseTimeText(text: string): number | null {
  const m = /^\s*(\d+(?:\.\d*)?|\.\d+)\s*s?\s*$/.exec(text);
  if (!m) return null;
  const t = Number(m[1]);
  return Number.isFinite(t) ? t : null;
}

/** The time to move to from the inspector text, or null when it does not parse or is within 0.5 ms of the current time (no-op). */
export function timeCommit(text: string, current: number): number | null {
  const t = parseTimeText(text);
  return t === null || Math.abs(t - current) <= 0.0005 ? null : t;
}

/** Whether a placement fits under MAX_MARKERS (a draft that merges into a same-kind twin never adds one). */
export function canAddMarker(ms: readonly Marker[], draft: MarkerDraft): boolean {
  return ms.length < MAX_MARKERS || ms.some((m) => m.kind === draft.kind && Math.abs(m.t - draft.t) < MERGE_EPS);
}

/** The range starting within 1 ms of t (drawing a range there would merge into it). */
export function rangeStartingAt(ms: readonly Marker[], t: number): Marker | null {
  return ms.find((m) => m.kind === 'range' && Math.abs(m.t - t) < MERGE_EPS) ?? null;
}

const ELLIPSIS = String.fromCharCode(0x2026);

/** The label truncated with an ellipsis to fit maxW (measured by measure); empty when not even the ellipsis fits. */
export function fitLabel(label: string, maxW: number, measure: (s: string) => number): string {
  if (measure(label) <= maxW) return label;
  for (let n = label.length - 1; n > 0; n--) {
    const s = label.slice(0, n).trimEnd() + ELLIPSIS;
    if (measure(s) <= maxW) return s;
  }
  return '';
}

/**
 * Undo options for a one-off marker edit: its own gesture key, so two quick edits are two steps
 * (edits with the same key merge within 500 ms). A drag shares one key across its moves instead.
 */
export const editOpts = (label: string): { label: string; key: string } => ({ label, key: newGestureKey() });
