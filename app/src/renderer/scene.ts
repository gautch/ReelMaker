import type { FrameState } from '../engine/frameState';
import { getLayout } from '../layouts/registry';
import { getTypeface } from '../layouts/typefaces';
import { activeLine } from '../model/lyrics';
import { formatTime } from '../model/format';
import type { Project, Ratio } from '../model/types';
import { usableAlternates } from '../reaction/edit';
import type { DrawCmd } from './commands';

export const WAVE_COLUMNS = 120;

export function buildLayoutCommands(project: Project, ratio: Ratio, width: number, height: number, fs: FrameState, columns: Float32Array): DrawCmd[] {
  const alts = usableAlternates(project);
  const text = fs.textSwapIndex > 0 && alts[fs.textSwapIndex - 1] ? { ...project.text, title: alts[fs.textSwapIndex - 1] } : project.text;
  const cols = fs.waveGain === 1 ? columns : columns.map((c) => Math.min(1, c * fs.waveGain));
  const cmds = getLayout(project.layoutId).render({
    width, height, ratio,
    text, typeface: getTypeface(project.typefaceId), accent: project.accent, textColor: project.textColor,
    textScale: fs.textScale, position: fs.position, nudge: fs.textNudge,
    waveform: { style: project.waveformStyle, columns: cols, progress: fs.progress, thickness: 1 + (fs.waveGain - 1) * 0.5 },
    timeCurrent: formatTime(fs.clipT), timeTotal: formatTime(fs.clipDur),
    lyrics: project.kind === 'lyrics' ? { line: activeLine(project.lyrics.lines, fs.t)?.text ?? null, placement: project.lyrics.titlePlacement } : undefined,
  });
  return fs.blank > 0 ? fadeCommands(cmds, 1 - fs.blank) : cmds;
}

/** Multiplies every command's alpha by k (blank point markers fade the whole layout). */
export function fadeCommands(cmds: DrawCmd[], k: number): DrawCmd[] {
  return cmds.map((c) => ({ ...c, alpha: (c.alpha ?? 1) * k }));
}
