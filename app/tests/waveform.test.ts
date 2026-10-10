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
  describe('thickness', () => {
    for (const style of styles) {
      it(`${style} at thickness 1 or omitted is identical`, () => {
        expect(waveformCmds(style, box, columns, 0.5, colors, 1)).toEqual(waveformCmds(style, box, columns, 0.5, colors));
      });
      it(`${style} at thickness 2 stays inside the box`, () => {
        for (const c of waveformCmds(style, box, columns, 0.5, colors, 2)) expect(inside(c, 8)).toBe(true);
      });
    }
    it('bars and mirror get wider but never reach the slot pitch', () => {
      for (const style of ['bars', 'mirror'] as const) {
        const a = waveformCmds(style, box, columns, 0.5, colors, 1).filter((c) => c.op === 'rect');
        const b = waveformCmds(style, box, columns, 0.5, colors, 2).filter((c) => c.op === 'rect');
        const pitch = (a[1] as { x: number }).x - (a[0] as { x: number }).x;
        const w1 = (a[0] as { w: number }).w, w2 = (b[0] as { w: number }).w;
        expect(w2).toBeGreaterThan(w1);
        const huge = waveformCmds(style, box, columns, 0.5, colors, 10).filter((c) => c.op === 'rect');
        expect((huge[0] as { w: number }).w).toBeLessThanOrEqual(pitch * 0.95 + 1e-9);
      }
    });
    it('wider bars stay centred on the thickness-1 bar and inside the box', () => {
      for (const style of ['bars', 'mirror'] as const) {
        const a = waveformCmds(style, box, columns, 0.5, colors, 1).filter((c) => c.op === 'rect') as { x: number; w: number }[];
        const b = waveformCmds(style, box, columns, 0.5, colors, 2).filter((c) => c.op === 'rect') as { x: number; w: number }[];
        for (let k = 1; k < a.length - 1; k++) expect(b[k].x + b[k].w / 2).toBeCloseTo(a[k].x + a[k].w / 2, 9);
        for (const c of b) { expect(c.x).toBeGreaterThanOrEqual(box.x); expect(c.x + c.w).toBeLessThanOrEqual(box.x + box.w + 1e-9); }
      }
    });
    it('oscilloscope line width grows', () => {
      const lw = (t: number) => (waveformCmds('oscilloscope', box, columns, 0.5, colors, t)[0] as { lineWidth: number }).lineWidth;
      expect(lw(2)).toBeGreaterThan(lw(1));
    });
    it('dots radius grows and is clamped to sp * 0.48', () => {
      const r = (t: number) => (waveformCmds('dots', box, columns, 0.5, colors, t)[0] as { r: number }).r;
      expect(r(2)).toBeGreaterThan(r(1));
      expect(r(10)).toBeCloseTo((box.h / 8) * 0.48, 9);
    });
    it('radial line width grows and is clamped to the arc pitch', () => {
      const lw = (t: number) => (waveformCmds('radial', box, columns, 0.5, colors, t)[0] as { lineWidth: number }).lineWidth;
      const pitch = (2 * Math.PI * (Math.min(box.w, box.h) / 2) * 0.44) / 90;
      expect(lw(2)).toBeGreaterThan(lw(1));
      expect(lw(10)).toBeLessThanOrEqual(Math.max(lw(1), pitch) + 1e-9);
    });
  });
});

describe('waveformCmds base alpha', () => {
  const alphaOf = (c: DrawCmd) => ('alpha' in c ? c.alpha : undefined);
  const colourOf = (c: DrawCmd) => ('fill' in c && c.fill ? c.fill : 'stroke' in c ? c.stroke : undefined);
  for (const style of styles) {
    it(`${style} without baseAlpha adds no alpha key to base commands`, () => {
      for (const c of waveformCmds(style, box, columns, 0.5, colors)) if (style !== 'dots') expect('alpha' in c).toBe(false);
    });
    it(`${style} dims only the unplayed part with baseAlpha`, () => {
      const same = { base: '#0a0a0a', played: '#0a0a0a', baseAlpha: 0.55 };
      const plain = waveformCmds(style, box, columns, 0.5, { base: '#0a0a0a', played: '#ff0000' });
      const dimmed = waveformCmds(style, box, columns, 0.5, same);
      expect(dimmed).toHaveLength(plain.length);
      let base = 0, played = 0;
      plain.forEach((c, k) => {
        const d = dimmed[k];
        if (colourOf(c) === '#ff0000') { played++; expect(alphaOf(d) ?? 1).toBe(1); }
        else if (alphaOf(c) === 0.16) expect(alphaOf(d)).toBe(0.16); // unlit dots stay as they are
        else { base++; expect(alphaOf(d)).toBe(0.55); }
      });
      expect(base).toBeGreaterThan(0);
      expect(played).toBeGreaterThan(0);
    });
  }
});
