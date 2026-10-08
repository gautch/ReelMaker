import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, WHITE, contentBox, drawLines, fitTitle, nudgePx, positionY, shiftCmds, unit } from './helpers';

export const headline: LayoutDef = {
  id: 'headline', label: 'Headline', defaultPosition: 'top',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const waveH = i.waveform.style === 'none' ? 0 : 240 * U;
    const textBox = { ...B, h: B.h - waveH - (waveH ? 40 * U : 0) };
    const c: DrawCmd[] = [];
    let y = 0;
    const title = fitTitle(i.text.title, 140 * U * s, B.w, i.typeface.charW, 3);
    c.push(...drawLines(i, title.lines, B.x, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 20 * U;
    if (i.text.artist) {
      const sz = 42 * U * s;
      c.push(T(i, i.text.artist, B.x, y, sz, { alpha: 0.9 }));
      y += sz * 1.2;
    }
    const out = shiftCmds(c, positionY(i.position, textBox, y) - nudgePx(i));
    if (waveH) out.push(...waveformCmds(i.waveform.style, { x: B.x, y: B.y + B.h - waveH, w: B.w, h: waveH }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }, i.waveform.thickness));
    return out;
  },
};
