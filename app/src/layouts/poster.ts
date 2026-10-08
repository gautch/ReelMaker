import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, WHITE, contentBox, drawLines, fitTitle, metaText, nudgePx, positionY, shiftBlock, unit } from './helpers';

export const poster: LayoutDef = {
  id: 'poster', label: 'Poster', defaultPosition: 'bottom',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const c: DrawCmd[] = [];
    const fixed = new Set<DrawCmd>(); // the waveform strip stays put while the text lifts
    let y = 0;
    const title = fitTitle(i.text.title.toUpperCase(), 230 * U * s, B.w, i.typeface.charW, 4);
    const meta = metaText(i);
    const other = 28 * U + (meta ? 30 * U * s * 1.6 : 0) + (i.waveform.style !== 'none' ? 80 * U : 0);
    if (title.lines.length * title.size * 1.05 + other > B.h) title.size = Math.max(1, (B.h - other) / (title.lines.length * 1.05));
    c.push(...drawLines(i, title.lines, B.x, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 28 * U;
    if (meta) {
      const sz = 30 * U * s;
      c.push(T(i, meta, B.x, y, sz, { meta: true, spacing: 2 * U, alpha: 0.85 }));
      y += sz * 1.6;
    }
    if (i.waveform.style !== 'none') {
      const wh = 80 * U;
      const wave = waveformCmds(i.waveform.style, { x: B.x, y, w: B.w, h: wh }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }, i.waveform.thickness);
      wave.forEach((cmd) => fixed.add(cmd));
      c.push(...wave);
      y += wh;
    }
    return shiftBlock(c, positionY(i.position, B, y), nudgePx(i), fixed);
  },
};
