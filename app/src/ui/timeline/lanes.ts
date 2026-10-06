import type { Hit, SectionGuess, SectionLabel } from '../../analysis/types';
import { barLength, barTimes, beatLength, beatTimes, nearestBar } from '../../analysis/tempoMath';
import type { Peaks } from '../../audio/peaks';
import { STEM_IDS, STEM_LABELS, type StemId } from '../../model/stems';
import type { Tempo } from '../../model/types';
import type { GridMode } from '../../state/store';
import { timeToX, type Viewport } from './viewport';

export interface GridLine { x: number; bar: boolean }

export function gridLines(tempo: Tempo, vp: Viewport, width: number, mode: GridMode): GridLine[] {
  if (mode === 'none') return [];
  const pxPerBar = (barLength(tempo.bpm) / vp.span) * width;
  const pxPerBeat = pxPerBar / 4;
  const to = vp.start + vp.span;
  const out: GridLine[] = [];
  if (mode === 'beats' && pxPerBeat >= 6) {
    const bl = beatLength(tempo.bpm);
    for (const t of beatTimes(tempo, vp.start, to)) {
      const k = Math.round((t - tempo.offset) / bl);
      out.push({ x: timeToX(t, vp, width), bar: ((k % 4) + 4) % 4 === 0 });
    }
    return out;
  }
  if (pxPerBar >= 6) for (const t of barTimes(tempo, vp.start, to)) out.push({ x: timeToX(t, vp, width), bar: true });
  return out;
}

export function visibleTicks(hits: Hit[], vp: Viewport, width: number): { x: number; strength: number }[] {
  const to = vp.start + vp.span;
  const out: { x: number; strength: number }[] = [];
  for (const h of hits) {
    if (h.t < vp.start) continue;
    if (h.t > to) break;
    out.push({ x: timeToX(h.t, vp, width), strength: h.strength });
  }
  return out;
}

export function visibleCutTicks(times: number[], vp: Viewport, width: number): number[] {
  const to = vp.start + vp.span;
  return times.filter((t) => t >= vp.start && t <= to).map((t) => timeToX(t, vp, width));
}

export function visibleSpans(spans: [number, number][], vp: Viewport, width: number): { x: number; w: number }[] {
  const to = vp.start + vp.span;
  const out: { x: number; w: number }[] = [];
  for (const [a, b] of spans) {
    if (b <= vp.start || a >= to) continue;
    const x0 = timeToX(Math.max(a, vp.start), vp, width), x1 = timeToX(Math.min(b, to), vp, width);
    out.push({ x: x0, w: x1 - x0 });
  }
  return out;
}

export interface SectionRect { x: number; w: number; label: SectionLabel; start: number; end: number }

export function sectionRects(sections: SectionGuess[], tempo: Tempo | null, duration: number, vp: Viewport, width: number): SectionRect[] {
  const starts = sections.map((s, i) => (i === 0 ? 0 : tempo ? Math.max(0, nearestBar(tempo, s.start)) : s.start));
  const to = vp.start + vp.span;
  const out: SectionRect[] = [];
  sections.forEach((s, i) => {
    const a = starts[i];
    const b = i + 1 < sections.length ? starts[i + 1] : duration;
    if (b <= vp.start || a >= to || b <= a) return;
    const x0 = Math.max(0, timeToX(Math.max(a, vp.start), vp, width));
    const x1 = Math.min(width, timeToX(Math.min(b, to), vp, width));
    out.push({ x: x0, w: x1 - x0, label: s.label, start: a, end: b });
  });
  return out;
}

const COLORS: Record<SectionLabel, string> = {
  intro: '--viz-section-intro', verse: '--viz-section-intro', outro: '--viz-section-intro',
  build: '--viz-section-build', break: '--viz-section-build',
  drop: '--viz-section-drop', chorus: '--viz-section-drop',
};
export const sectionColorVar = (label: SectionLabel) => COLORS[label];

export interface StemLane { id: StemId; label: string; peaks: Peaks }

/** One read-only lane per loaded stem, in stem order. */
export function stemLanes(stems: Partial<Record<StemId, { peaks: Peaks }>>): StemLane[] {
  const out: StemLane[] = [];
  for (const id of STEM_IDS) {
    const s = stems[id];
    if (s) out.push({ id, label: STEM_LABELS[id].toUpperCase(), peaks: s.peaks });
  }
  return out;
}
