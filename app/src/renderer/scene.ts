import type { FrameState } from '../engine/frameState';
import { getLayout } from '../layouts/registry';
import { getTypeface } from '../layouts/typefaces';
import { formatTime } from '../model/format';
import type { Project, Ratio } from '../model/types';
import { usableAlternates } from '../reaction/edit';
import type { DrawCmd } from './commands';

export const WAVE_COLUMNS = 120;
/** Resting waveform height as a fraction of the layout's waveform box; reactions (Waveform response) lift it up to the full box. */
export const WAVE_BASE = 0.6;

export function buildLayoutCommands(project: Project, ratio: Ratio, width: number, height: number, fs: FrameState, columns: Float32Array): DrawCmd[] {
  const alts = usableAlternates(project);
  const text = fs.textSwapIndex > 0 && alts[fs.textSwapIndex - 1] ? { ...project.text, title: alts[fs.textSwapIndex - 1] } : project.text;
  const cols = columns.map((c) => Math.min(1, c * WAVE_BASE * fs.waveGain));
  return getLayout(project.layoutId).render({
    width, height, ratio,
    text, typeface: getTypeface(project.typefaceId), accent: project.accent,
    textScale: fs.textScale, position: fs.position,
    waveform: { style: project.waveformStyle, columns: cols, progress: fs.progress },
    timeCurrent: formatTime(fs.clipT), timeTotal: formatTime(fs.clipDur),
  });
}
