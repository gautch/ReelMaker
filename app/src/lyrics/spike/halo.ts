import { renderFrame } from '../../renderer/renderFrame';
import type { FrameState } from '../../engine/frameState';
import { drawTextLayer } from '../composite';
import type { TextRenderer } from '../text3d';

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// Composites the text over a flat background through renderFrame, then compares the colour of the pixels on
// the glyph edge with what they should be: alpha * (nearby solid colour) + (1 - alpha) * background.
// A negative number is a dark fringe, a positive one a bright fringe.
export function haloPercent(r: TextRenderer, width: number, height: number, bg: string, bgLum: number): number {
  // Alpha and colour of the text layer alone.
  const solo = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  solo.drawImage(r.canvas, 0, 0);
  const s = solo.getImageData(0, 0, width, height).data;
  // The same layer over the background through the real frame path.
  const comp = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  const fs = { focus: { x: 0.5, y: 0.5 }, zoom: 0, darken: 0, flash: 0 } as unknown as FrameState;
  // A flat background layer covers renderFrame's own #0A0A0A fill.
  const flat = new OffscreenCanvas(width, height);
  const fc = flat.getContext('2d')!;
  fc.fillStyle = bg;
  fc.fillRect(0, 0, width, height);
  renderFrame(comp, width, height, fs, [{ source: flat, width, height, alpha: 1 }], [], { draw: (c) => drawTextLayer(c, r.canvas) });
  const c = comp.getImageData(0, 0, width, height).data;

  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && s[(y * width + x) * 4 + 3] > 252;
  let sumActual = 0, sumExpected = 0, n = 0;
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = (y * width + x) * 4;
      const a = s[i + 3] / 255;
      if (a < 0.05 || a > 0.95) continue;
      // Nearest solid neighbour within 2 px gives the colour this edge pixel should have.
      let sx = -1, sy = -1;
      for (let dy = -2; dy <= 2 && sx < 0; dy++) for (let dx = -2; dx <= 2; dx++) if (solid(x + dx, y + dy)) { sx = x + dx; sy = y + dy; break; }
      if (sx < 0) continue; // glow far from the letters is not an edge
      const j = (sy * width + sx) * 4;
      sumExpected += a * lum(s[j], s[j + 1], s[j + 2]) + (1 - a) * bgLum;
      sumActual += lum(c[i], c[i + 1], c[i + 2]);
      n++;
    }
  }
  return n === 0 ? NaN : ((sumActual - sumExpected) / sumExpected) * 100;
}
