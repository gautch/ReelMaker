import { describe, it, expect } from 'vitest';
import { drawTextLayer } from '../src/lyrics/composite';

// A 2D context that keeps a save stack for globalAlpha and records the alpha and size of each drawImage.
function fakeCtx(startAlpha = 1) {
  const stack: number[] = [];
  const draws: { alpha: number; args: number[] }[] = [];
  const ctx = {
    globalAlpha: startAlpha, globalCompositeOperation: 'source-over',
    save() { stack.push(this.globalAlpha); },
    restore() { this.globalAlpha = stack.pop() ?? this.globalAlpha; },
    drawImage(_c: unknown, ...args: number[]) { draws.push({ alpha: this.globalAlpha, args }); },
  };
  return { ctx, draws };
}
const canvas = {} as OffscreenCanvas;

describe('drawTextLayer opacity', () => {
  it('draws at the given opacity and leaves the alpha as it found it', () => {
    const { ctx, draws } = fakeCtx(1);
    drawTextLayer(ctx as never, canvas, 100, 50, 0.5);
    expect(draws[0].alpha).toBeCloseTo(0.5);
    expect(draws[0].args).toEqual([0, 0, 100, 50]);
    expect(ctx.globalAlpha).toBe(1);
  });
  it('multiplies the caller alpha (a Blank-marker fade) with the opacity', () => {
    const { ctx, draws } = fakeCtx(0.4);
    drawTextLayer(ctx as never, canvas, 100, 50, 0.5);
    expect(draws[0].alpha).toBeCloseTo(0.2);
    expect(ctx.globalAlpha).toBeCloseTo(0.4);
  });
  it('clamps the opacity to 0..1 and treats a bad one as full', () => {
    const { ctx, draws } = fakeCtx(1);
    drawTextLayer(ctx as never, canvas, 10, 10, 5);
    drawTextLayer(ctx as never, canvas, 10, 10, -3);
    drawTextLayer(ctx as never, canvas, 10, 10, NaN);
    expect(draws.map((d) => d.alpha)).toEqual([1, 0, 1]);
  });
  it('is unchanged without an opacity and without a size', () => {
    const { ctx, draws } = fakeCtx(0.7);
    drawTextLayer(ctx as never, canvas);
    expect(draws[0].alpha).toBeCloseTo(0.7);
    expect(draws[0].args).toEqual([0, 0]);
  });
});

describe('drawTextLayer glow', () => {
  it('lays a halo of the colour twice and the picture itself once, without moving it', () => {
    const { ctx, draws } = fakeCtx(1);
    const c = ctx as unknown as { shadowColor?: string; shadowBlur?: number; shadowOffsetX?: number };
    const seen: [string | undefined, number | undefined][] = [];
    const draw = ctx.drawImage;
    ctx.drawImage = function (canvasArg: unknown, ...args: number[]) { seen.push([c.shadowColor, c.shadowOffsetX]); draw.call(this, canvasArg, ...args); };
    drawTextLayer(ctx as never, canvas, 100, 50, 1, { color: '#ff0000', blur: 8 });
    expect(draws.map((d) => d.args)).toEqual([[-100, 0, 100, 50], [-100, 0, 100, 50], [0, 0, 100, 50]]);
    expect(seen.slice(0, 2)).toEqual([['#ff0000', 100], ['#ff0000', 100]]);
  });
  it('is not drawn with no blur', () => {
    const { ctx, draws } = fakeCtx(1);
    drawTextLayer(ctx as never, canvas, 100, 50, 1, { color: '#ff0000', blur: 0 });
    expect(draws).toHaveLength(1);
  });
});
