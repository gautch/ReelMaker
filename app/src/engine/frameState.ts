import { clipWindow } from '../model/clip';
import { resolveDials } from '../model/resolve';
import type { AnalysisResult } from '../analysis/types';
import { DIAL_LIMIT, reactionAt } from '../reaction/evaluate';
import { usableAlternates } from '../reaction/edit';
import { markerEffects } from '../reaction/markerEffects';
import type { Focus, Position, Project, Ratio } from '../model/types';

export interface FrameState {
  t: number; clipStart: number; clipDur: number; clipT: number; progress: number;
  darken: number; textScale: number; position: Position; focus: Focus;
  flash: number; zoom: number; waveGain: number; textSwapIndex: number;
  textNudge: number; // fraction of the frame height the text block lifts, 0..DIAL_LIMIT.textNudge
  blank: number; // 0..1, fades the layout overlay (blank point markers)
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function frameState(t: number, project: Project, ratio: Ratio, trackDuration: number, analysis: AnalysisResult | null = null): FrameState {
  const w = clipWindow(project, trackDuration);
  const clipDur = w.duration;
  const clipStart = w.start;
  const clipT = Math.min(clipDur, Math.max(0, t - clipStart));
  const d = resolveDials(project, ratio);
  // Priority: base dials -> range state -> reaction mappings -> point envelopes (freeze mutes the last two).
  const fx = markerEffects(project.markers, t, project.tempo, w.start, w.start + clipDur);
  const mod = reactionAt(project.reaction, analysis, project.tempo, usableAlternates(project).length, t, w.start, fx.signals);
  const L = fx.look, e = fx.env, live = 1 - L.freeze;
  const darken0 = clamp(d.darken + L.darkenAdd + live * mod.deltas.darken, 0, 1);
  return {
    t, clipStart, clipDur, clipT, progress: clipDur > 0 ? clipT / clipDur : 0,
    darken: darken0 + (1 - darken0) * L.black, textScale: clamp(d.textScale * L.textMul + live * mod.deltas.textScale, 0.5, 2),
    position: d.position, focus: d.focus,
    // a white fade range may reach pure white (past the Flash limit) and combines with the flash by max
    flash: Math.max(clamp(live * (mod.deltas.flash + e.flash), 0, DIAL_LIMIT.flash), clamp(L.white, 0, 1)), zoom: clamp(L.zoomAdd + live * (mod.deltas.zoom + e.zoom), 0, DIAL_LIMIT.zoom),
    waveGain: clamp(L.waveMul + live * mod.deltas.waveGain, 0.5, 2), textSwapIndex: mod.textSwapIndex,
    textNudge: clamp(live * mod.deltas.textNudge, 0, DIAL_LIMIT.textNudge),
    blank: clamp(live * e.blank, 0, 1),
  };
}
