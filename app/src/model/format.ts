import type { ClipLength, Ratio } from './types';

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function buildFileName(title: string, ratio: Ratio, length: ClipLength): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'untitled';
  const r = ratio === '9:16' ? '9x16' : '16x9';
  const len = length === 'full' ? 'full' : `${length}s`;
  return `${slug}_${r}_${len}.mp4`;
}
