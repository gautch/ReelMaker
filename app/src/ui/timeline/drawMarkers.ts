import type { AnalysisResult } from '../../analysis/types';
import type { Marker } from '../../model/markers';
import type { Tempo } from '../../model/types';
import { sectionRects } from './lanes';
import { fitLabel, laneShapes, ROW } from './markerLane';
import type { Viewport } from './viewport';

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export interface MarkerLaneArgs { markers: readonly Marker[]; vp: Viewport; duration: number; clipStart: number; clipEnd: number; selected: string | null; analysis: AnalysisResult | null; tempo: Tempo | null }

export function drawMarkerLane(c: CanvasRenderingContext2D, w: number, h: number, a: MarkerLaneArgs): void {
  const outline = (x: number, y: number, bw: number, bh: number, color = '--color-black') => {
    c.save(); c.globalAlpha = 1; c.strokeStyle = cssVar(color); c.lineWidth = 2;
    c.strokeRect(x + 1, y + 1, Math.max(2, bw - 2), bh - 2); c.restore();
  };
  const band = (x0: number, x1: number, y: number, bh: number, fill: string, ink: string, label: string) => {
    const a0 = Math.max(0, x0), a1 = Math.min(w, x1);
    c.fillStyle = cssVar(fill); c.fillRect(a0, y, Math.max(1, a1 - a0), bh);
    const text = a1 - a0 > 16 ? fitLabel(label, a1 - a0 - 8, (s) => c.measureText(s).width) : '';
    if (text) { c.fillStyle = cssVar(ink); c.fillText(text, a0 + 5, y + bh / 2); }
    return [a0, a1] as const;
  };
  // suggestion layer: detected section starts, faint, behind the editable section markers
  if (a.analysis) {
    c.globalAlpha = 0.25;
    c.fillStyle = cssVar('--viz-marker-section');
    for (const r of sectionRects(a.analysis.sections, a.tempo, a.duration, a.vp, w)) c.fillRect(Math.round(r.x), ROW.section.y, 1, ROW.section.h);
  }
  c.font = `12px ${cssVar('--font-mono')}`;
  c.textBaseline = 'middle';
  for (const s of laneShapes(a.markers, a.vp, w, a.duration, a.clipStart, a.clipEnd)) {
    c.globalAlpha = s.inClip ? 1 : 0.3;
    const sel = s.id === a.selected;
    if (s.kind === 'section') {
      const [a0, a1] = band(s.x0, s.x1, ROW.section.y, ROW.section.h, s.color, s.ink, s.label);
      c.fillStyle = cssVar(s.ink); c.fillRect(Math.round(s.x0), ROW.section.y, 2, ROW.section.h);
      if (sel) outline(a0, ROW.section.y, a1 - a0, ROW.section.h);
    } else if (s.kind === 'range') {
      const [a0, a1] = band(s.x0, s.x1, ROW.range.y, ROW.range.h, s.color, s.ink, s.label);
      if (sel) outline(a0, ROW.range.y, a1 - a0, ROW.range.h);
    } else {
      const x = Math.round(s.x0);
      c.fillStyle = cssVar(s.color);
      c.fillRect(x - 1, ROW.range.y, 2, h - ROW.range.y);
      c.fillRect(x + 1, ROW.point.y + 2, 9, 8);
      // a black flag (Punch) gets a red outline, so the selection never reads as black on black
      if (sel) outline(x - 5, ROW.point.y - 1, 18, ROW.point.h + 1, s.color === '--color-black' ? '--viz-marker-point' : '--color-black');
    }
  }
  c.globalAlpha = 1;
}
