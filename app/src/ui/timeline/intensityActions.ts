import { addRange, moveRange, removeRange, resizeRange, setRangeSpan, updateRange } from '../../model/intensity';
import type { IntensityRange } from '../../model/lyrics';
import type { Project } from '../../model/types';

// The intensity lane's edits as Project to Project functions (for updateProject). Each returns the same project when nothing changes.
// `duration` is the song length: the project does not hold it.

const ctxOf = (p: Project, duration: number) => ({ tempo: p.tempo, duration });
const withRanges = (p: Project, ranges: IntensityRange[]): Project =>
  ranges === p.lyrics.intensity.ranges ? p : { ...p, lyrics: { ...p.lyrics, intensity: { ...p.lyrics.intensity, ranges } } };

export function addIntensityRange(p: Project, start: number, end: number, duration: number): { project: Project; id: string | null } {
  const res = addRange(p.lyrics.intensity.ranges, start, end, ctxOf(p, duration));
  return { project: withRanges(p, res.ranges), id: res.id };
}
export const moveIntensityRange = (p: Project, id: string, start: number, duration: number): Project =>
  withRanges(p, moveRange(p.lyrics.intensity.ranges, id, start, ctxOf(p, duration)));
export const resizeIntensityRange = (p: Project, id: string, edge: 'start' | 'end', t: number, duration: number): Project =>
  withRanges(p, resizeRange(p.lyrics.intensity.ranges, id, edge, t, ctxOf(p, duration)));
export const updateIntensityRange = (p: Project, id: string, patch: Partial<Pick<IntensityRange, 'level' | 'fadeIn' | 'fadeOut' | 'curve'>>): Project =>
  withRanges(p, updateRange(p.lyrics.intensity.ranges, id, patch));
export const removeIntensityRange = (p: Project, id: string): Project => withRanges(p, removeRange(p.lyrics.intensity.ranges, id));
export const setFromDrops = (p: Project, on: boolean): Project =>
  p.lyrics.intensity.fromDrops === on ? p : { ...p, lyrics: { ...p.lyrics, intensity: { ...p.lyrics.intensity, fromDrops: on } } };
export const setIntensityRangeSpan = (p: Project, id: string, a: number, b: number, duration: number): Project =>
  withRanges(p, setRangeSpan(p.lyrics.intensity.ranges, id, a, b, ctxOf(p, duration)));
