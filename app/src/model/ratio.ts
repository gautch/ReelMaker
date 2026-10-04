import type { Ratio } from './types';

export function canvasSize(ratio: Ratio): { width: number; height: number } {
  return ratio === '9:16' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
}

export function previewSize(ratio: Ratio): { width: number; height: number } {
  return ratio === '9:16' ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
}
