import type { FrameState } from '../engine/frameState';
import { getLayout } from '../layouts/registry';
import { getTypeface } from '../layouts/typefaces';
import { formatTime } from '../model/format';
import type { Project, Ratio } from '../model/types';
import type { DrawCmd } from './commands';

export const WAVE_COLUMNS = 120;

export function buildLayoutCommands(project: Project, ratio: Ratio, width: number, height: number, fs: FrameState, columns: Float32Array): DrawCmd[] {
  return getLayout(project.layoutId).render({
    width, height, ratio,
    text: project.text, typeface: getTypeface(project.typefaceId), accent: project.accent,
    textScale: fs.textScale, position: fs.position,
    waveform: { style: project.waveformStyle, columns, progress: fs.progress },
    timeCurrent: formatTime(fs.clipT), timeTotal: formatTime(fs.clipDur),
  });
}
