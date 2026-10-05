import { barLength, barsForLength } from '../analysis/tempoMath';
import type { ClipLength, Project, Tempo } from './types';

export function clipDuration(length: ClipLength, trackDuration: number): number {
  return length === 'full' ? trackDuration : Math.min(length, trackDuration);
}

export function availableLengths(trackDuration: number): ClipLength[] {
  const fixed = ([15, 30, 60] as const).filter((l) => l <= trackDuration);
  return [...fixed, 'full'];
}

export function snapClipStart(start: number, duration: number, trackDuration: number): number {
  const max = Math.max(0, trackDuration - duration);
  return Math.min(max, Math.max(0, Math.round(start)));
}

export function snapStartToBars(start: number, tempo: Tempo, duration: number, trackDuration: number): number {
  const bl = barLength(tempo.bpm);
  const maxStart = Math.max(0, trackDuration - duration);
  let s = tempo.offset + Math.round((start - tempo.offset) / bl) * bl;
  if (s < 0) s += bl * Math.ceil(-s / bl);
  const kMax = Math.floor((maxStart - tempo.offset) / bl + 1e-9);
  const sMax = tempo.offset + kMax * bl;
  if (sMax < 0) return maxStart;
  return Math.min(s, sMax);
}

export function clipWindow(project: { clip: Project['clip']; tempo: Tempo | null }, trackDuration: number): { start: number; duration: number } {
  const { clip, tempo } = project;
  if (clip.length === 'full') return { start: 0, duration: trackDuration };
  if (!tempo) {
    const duration = Math.min(clip.length, trackDuration);
    return { start: Math.min(clip.start, Math.max(0, trackDuration - duration)), duration };
  }
  const bl = barLength(tempo.bpm);
  let duration = barsForLength(clip.length, tempo.bpm) * bl;
  if (duration > trackDuration) duration = Math.max(1, Math.floor(trackDuration / bl)) * bl;
  if (duration > trackDuration) duration = trackDuration;
  const onBar = (s: number) => { const k = (s - tempo.offset) / bl; return Math.abs(k - Math.round(k)) < 1e-6; };
  const original = duration;
  let start = snapStartToBars(clip.start, tempo, duration, trackDuration);
  // Track barely longer than the clip: no bar line fits, so drop whole bars until the start sits on one.
  while (!onBar(start) && duration > bl + 1e-9) {
    duration -= bl;
    start = snapStartToBars(clip.start, tempo, duration, trackDuration);
  }
  if (!onBar(start)) {
    duration = original;
    start = snapStartToBars(clip.start, tempo, duration, trackDuration);
  }
  return { start, duration };
}
