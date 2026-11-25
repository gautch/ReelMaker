import type { Ctx2D } from '../renderer/commands';

// Draws the 3D text canvas (transparent, premultiplied alpha) over the frame with ordinary source-over. `opacity` multiplies the alpha the
// caller already set (a Blank marker fades the whole layout), so a fading line and a Blank fade combine.
export function drawTextLayer(ctx: Ctx2D, canvas: OffscreenCanvas, width?: number, height?: number, opacity = 1): void {
  ctx.save();
  ctx.globalAlpha *= Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1;
  ctx.globalCompositeOperation = 'source-over';
  if (width !== undefined && height !== undefined) ctx.drawImage(canvas, 0, 0, width, height);
  else ctx.drawImage(canvas, 0, 0);
  ctx.restore();
}
