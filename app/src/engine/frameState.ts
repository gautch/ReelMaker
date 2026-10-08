import { clipWindow } from '../model/clip';
import { resolveDials } from '../model/resolve';
import type { AnalysisResult } from '../analysis/types';
import { DIAL_LIMIT, reactionAt } from '../reaction/evaluate';
import { usableAlternates } from '../reaction/edit';
import type { Focus, Position, Project, Ratio } from '../model/types';

export interface FrameState {
  t: number; clipStart: number; clipDur: number; clipT: number; progress: number;
  darken: number; textScale: number; position: Position; focus: Focus;
  flash: number; zoom: number; waveGain: number; textSwapIndex: number;
  textNudge: number; // fraction of the frame height the text block lifts, 0..DIAL_LIMIT.textNudge
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function frameState(t: number, project: Project, ratio: Ratio, trackDuration: number, analysis: AnalysisResult | null = null): FrameState {
  const w = clipWindow(project, trackDuration);
  const clipDur = w.duration;
  const clipStart = w.start;
  const clipT = Math.min(clipDur, Math.max(0, t - clipStart));
  const d = resolveDials(project, ratio);
  const mod = reactionAt(project.reaction, analysis, project.tempo, usableAlternates(project).length, t, w.start);
  return {
    t, clipStart, clipDur, clipT, progress: clipDur > 0 ? clipT / clipDur : 0,
    darken: clamp(d.darken + mod.deltas.darken, 0, 1), textScale: clamp(d.textScale + mod.deltas.textScale, 0.5, 2),
    position: d.position, focus: d.focus,
    flash: clamp(mod.deltas.flash, 0, DIAL_LIMIT.flash), zoom: clamp(mod.deltas.zoom, 0, DIAL_LIMIT.zoom), waveGain: clamp(1 + mod.deltas.waveGain, 0.5, 2), textSwapIndex: mod.textSwapIndex,
    textNudge: clamp(mod.deltas.textNudge, 0, DIAL_LIMIT.textNudge),
  };
}
