import { clipWindow } from '../model/clip';
import { resolveDials } from '../model/resolve';
import type { Focus, Position, Project, Ratio } from '../model/types';

export interface FrameState {
  t: number; clipStart: number; clipDur: number; clipT: number; progress: number;
  darken: number; textScale: number; position: Position; focus: Focus;
}

export function frameState(t: number, project: Project, ratio: Ratio, trackDuration: number): FrameState {
  const w = clipWindow(project, trackDuration);
  const clipDur = w.duration;
  const clipStart = w.start;
  const clipT = Math.min(clipDur, Math.max(0, t - clipStart));
  const d = resolveDials(project, ratio);
  return { t, clipStart, clipDur, clipT, progress: clipDur > 0 ? clipT / clipDur : 0, darken: d.darken, textScale: d.textScale, position: d.position, focus: d.focus };
}
