import type { Ctx2D } from '../renderer/commands';

// Draws the 3D text canvas (transparent, premultiplied alpha) over the frame with ordinary source-over. `opacity` multiplies the alpha the
// caller already set (a Blank marker fades the whole layout), so a fading line and a Blank fade combine.
export function drawTextLayer(ctx: Ctx2D, canvas: OffscreenCanvas, width?: number, height?: number, opacity = 1, glow?: { color: string; blur: number }): void {
  ctx.save();
  ctx.globalAlpha *= Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1;
  ctx.globalCompositeOperation = 'source-over';
  const draw = (x: number) => {
    if (width !== undefined && height !== undefined) ctx.drawImage(canvas, x, 0, width, height);
    else ctx.drawImage(canvas, x, 0);
  };
  if (glow && glow.blur > 0 && width !== undefined) {
    // Only the shadow is wanted: the picture is drawn a frame's width off to the side and its shadow thrown back. Twice, so the halo reads.
    ctx.save();
    ctx.shadowColor = glow.color;
    ctx.shadowBlur = glow.blur;
    ctx.shadowOffsetX = width;
    draw(-width);
    draw(-width);
    ctx.restore();
  }
  draw(0);
  ctx.restore();
}
