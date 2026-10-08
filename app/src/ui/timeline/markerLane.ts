import { defaultRangeLength, MERGE_EPS, type Marker, type MarkerDraft, type MarkerKind, type RangeState } from '../../model/markers';
import type { Tempo } from '../../model/types';
import { POINT_COLOR, POINT_LABEL, RANGE_LABEL, type MarkerTypeId } from './markerLabels';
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
      end = m.end; label = RANGE_LABEL[m.state]; color = '--viz-marker-range'; ink = '--color-white';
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
    if (Math.abs(x - s.x1) <= EDGE_PX) return { id: s.id, part: 'end' };
    if (Math.abs(x - s.x0) <= EDGE_PX) return { id: s.id, part: 'start' };
    return { id: s.id, part: 'body' };
  }
  return null;
}

export function draftFor(type: MarkerTypeId, t: number, state: RangeState, tempo: Tempo | null): MarkerDraft {
  if (type === 'section') return { kind: 'section', t, label: 'Section' };
  if (type === 'range') return { kind: 'range', t, end: t + defaultRangeLength(tempo), state };
  return { kind: 'point', t, action: type };
}

const secs = (t: number) => `${t.toFixed(3)} s`;
export const markerTimeText = (m: Marker): string => (m.kind === 'range' ? `${secs(m.t)} - ${secs(m.end)}` : secs(m.t));
