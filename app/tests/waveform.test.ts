import { describe, it, expect } from 'vitest';
import { waveformCmds } from '../src/renderer/waveform';
import type { DrawCmd } from '../src/renderer/commands';
import type { WaveformStyle } from '../src/model/types';

const box = { x: 100, y: 200, w: 800, h: 160 };
const columns = Float32Array.from({ length: 120 }, (_, i) => 0.2 + 0.8 * Math.abs(Math.sin(i / 7)));
const colors = { base: '#ffffff', played: '#8c8cff' };
const styles: WaveformStyle[] = ['bars', 'mirror', 'oscilloscope', 'dots', 'radial'];

function inside(c: DrawCmd, pad: number) {
  const x0 = box.x - pad, x1 = box.x + box.w + pad, y0 = box.y - pad, y1 = box.y + box.h + pad;
  switch (c.op) {
    case 'rect': return c.x >= x0 && c.x + c.w <= x1 && c.y >= y0 && c.y + c.h <= y1;
    case 'circle': return c.cx - c.r >= x0 && c.cx + c.r <= x1 && c.cy - c.r >= y0 && c.cy + c.r <= y1;
    case 'line': return [c.x1, c.x2].every((x) => x >= x0 && x <= x1) && [c.y1, c.y2].every((y) => y >= y0 && y <= y1);
    case 'path': return c.points.every((v, k) => (k % 2 === 0 ? v >= x0 && v <= x1 : v >= y0 && v <= y1));
    default: return true;
  }
}

describe('waveformCmds', () => {
  it('none draws nothing', () => {
    expect(waveformCmds('none', box, columns, 0.5, colors)).toEqual([]);
  });
  for (const style of styles) {
    it(`${style} draws within its box`, () => {
      const cmds = waveformCmds(style, box, columns, 0.5, colors);
      expect(cmds.length).toBeGreaterThan(0);
      for (const c of cmds) expect(inside(c, 8)).toBe(true);
    });
  }
  it('dots colors played columns with the accent', () => {
    const cmds = waveformCmds('dots', box, columns, 0.5, colors);
    const accent = cmds.filter((c) => c.op === 'circle' && c.fill === colors.played).length;
    const base = cmds.filter((c) => c.op === 'circle' && c.fill === colors.base && (c.alpha ?? 1) === 1).length;
    expect(accent).toBeGreaterThan(0);
    expect(base).toBeGreaterThan(0);
  });
  it('progress 0 plays nothing, progress 1 plays everything (bars)', () => {
    const none = waveformCmds('bars', box, columns, 0, colors).filter((c) => c.op === 'rect' && c.fill === colors.played);
    const all = waveformCmds('bars', box, columns, 1, colors).filter((c) => c.op === 'rect' && c.fill === colors.base);
    expect(none).toHaveLength(0);
    expect(all).toHaveLength(0);
  });
});
