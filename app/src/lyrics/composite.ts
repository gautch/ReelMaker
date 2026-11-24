import type { Ctx2D } from '../renderer/commands';

// Draws the 3D text canvas (transparent, premultiplied alpha) over the frame with ordinary source-over, at the opacity the caller set.
export function drawTextLayer(ctx: Ctx2D, canvas: OffscreenCanvas, width?: number, height?: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  if (width !== undefined && height !== undefined) ctx.drawImage(canvas, 0, 0, width, height);
  else ctx.drawImage(canvas, 0, 0);
  ctx.restore();
}
