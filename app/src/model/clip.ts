import type { ClipLength } from './types';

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
