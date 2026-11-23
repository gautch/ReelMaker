import { renderFrame } from '../../renderer/renderFrame';
import type { FrameState } from '../../engine/frameState';
import { drawTextLayer } from '../composite';
import type { TextRenderer } from '../text3d';

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function pixels(c: OffscreenCanvas | CanvasImageSource, width: number, height: number): Uint8ClampedArray {
  const x = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  x.drawImage(c as CanvasImageSource, 0, 0);
  return x.getImageData(0, 0, width, height).data;
}

// Ground-truth halo test. 'ref' is the same frame rendered by Three.js directly onto an opaque flat background;
// 'clear' is that same background as the 2D page sees it. The transparent render is composited over it through
// renderFrame, and the colour of the pixels on the glyph edge is compared with the reference.
// Negative = darker than the reference (dark fringe), positive = brighter (bright fringe).
export function haloPercent(transparent: TextRenderer, ref: TextRenderer, width: number, height: number): number {
  const s = pixels(transparent.canvas, width, height);
  const reference = pixels(ref.canvas, width, height);
  // The reference background colour after Three.js has finished with it (tone mapping can shift it slightly).
  const bg = `rgb(${reference[0]},${reference[1]},${reference[2]})`;
  const flat = new OffscreenCanvas(width, height);
  const fc = flat.getContext('2d')!;
  fc.fillStyle = bg;
  fc.fillRect(0, 0, width, height);
  const comp = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  const fs = { focus: { x: 0.5, y: 0.5 }, zoom: 0, darken: 0, flash: 0 } as unknown as FrameState;
  renderFrame(comp, width, height, fs, [{ source: flat, width, height, alpha: 1 }], [], { draw: (c) => drawTextLayer(c, transparent.canvas) });
  const c = comp.getImageData(0, 0, width, height).data;

  const solid = (x: number, y: number) => s[(y * width + x) * 4 + 3] > 252;
  let sumComp = 0, sumRef = 0, n = 0;
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = (y * width + x) * 4;
      const a = s[i + 3] / 255;
      if (a < 0.05 || a > 0.95) continue;
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) if (solid(x + dx, y + dy)) { near = true; break; }
      if (!near) continue; // glow far from the letters is not an edge
      sumComp += lum(c[i], c[i + 1], c[i + 2]);
      sumRef += lum(reference[i], reference[i + 1], reference[i + 2]);
      n++;
    }
  }
  return n === 0 ? NaN : ((sumComp - sumRef) / sumRef) * 100;
}
