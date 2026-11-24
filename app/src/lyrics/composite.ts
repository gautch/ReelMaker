import type { Ctx2D } from '../renderer/commands';

// Draws the 3D text canvas (transparent, premultiplied alpha) over the frame with ordinary source-over.
export function drawTextLayer(ctx: Ctx2D, canvas: OffscreenCanvas): void {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(canvas, 0, 0);
  ctx.restore();
}
