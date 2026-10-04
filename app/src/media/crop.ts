import type { Focus } from '../model/types';

export function coverRect(srcW: number, srcH: number, dstW: number, dstH: number, focus: Focus) {
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const sw = dstW / scale;
  const sh = dstH / scale;
  const sx = Math.min(srcW - sw, Math.max(0, focus.x * srcW - sw / 2));
  const sy = Math.min(srcH - sh, Math.max(0, focus.y * srcH - sh / 2));
  return { sx, sy, sw, sh };
}

export function cropTightness(srcW: number, srcH: number, dstW: number, dstH: number): number {
  const { sw, sh } = coverRect(srcW, srcH, dstW, dstH, { x: 0.5, y: 0.5 });
  return (sw * sh) / (srcW * srcH);
}

export function panFocus(focus: Focus, dxFrac: number, dyFrac: number, srcW: number, srcH: number, dstW: number, dstH: number): Focus {
  const { sw, sh } = coverRect(srcW, srcH, dstW, dstH, { x: 0.5, y: 0.5 });
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return { x: clamp(focus.x - dxFrac * (sw / srcW)), y: clamp(focus.y - dyFrac * (sh / srcH)) };
}
