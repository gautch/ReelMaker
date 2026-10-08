import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, WHITE, contentBox, fitTitle, metaText, positionY, shiftCmds, unit } from './helpers';

export const minimal: LayoutDef = {
  id: 'minimal', label: 'Minimal', defaultPosition: 'center',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const c: DrawCmd[] = [];
    let y = 0;
    const title = fitTitle(i.text.title, 72 * U * s, B.w * 0.8, i.typeface.charW, 2);
    title.lines.forEach((l, k) => c.push(T(i, l, w / 2, y + k * title.size * 1.05, title.size, { bold: true, align: 'center' })));
    y += title.lines.length * title.size * 1.05 + 28 * U;
    c.push({ op: 'line', x1: w / 2 - B.w * 0.17, y1: y, x2: w / 2 + B.w * 0.17, y2: y, stroke: WHITE, lineWidth: Math.max(1, 2 * U), alpha: 0.7 });
    y += 36 * U;
    if (i.waveform.style !== 'none') {
      const wh = 70 * U, ww = B.w * 0.6;
      c.push(...waveformCmds(i.waveform.style, { x: w / 2 - ww / 2, y, w: ww, h: wh }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }, i.waveform.thickness));
      y += wh + 24 * U;
    }
    const meta = metaText(i);
    if (meta) {
      const sz = 22 * U * s;
      c.push(T(i, meta, w / 2, y, sz, { meta: true, align: 'center', spacing: 2 * U, alpha: 0.75 }));
      y += sz * 1.2;
    }
    return shiftCmds(c, positionY(i.position, B, y));
  },
};
