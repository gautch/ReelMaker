import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, contentBox, drawLines, fitTitle, metaText, nudgePx, positionY, shiftCmds, panelFill, panelWaveColors, unit } from './helpers';

export const waveformCard: LayoutDef = {
  id: 'waveform-card', label: 'Waveform card', defaultPosition: 'center',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const cardW = i.ratio === '9:16' ? B.w : B.w * 0.6;
    const x = (w - cardW) / 2;
    const pad = 48 * U;
    const innerW = cardW - 2 * pad;
    const c: DrawCmd[] = [];
    let y = pad;
    const title = fitTitle(i.text.title, 70 * U * s, innerW, i.typeface.charW, 2);
    c.push(...drawLines(i, title.lines, x + pad, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 10 * U;
    const meta = metaText(i);
    if (meta) {
      const sz = 24 * U * s;
      c.push(T(i, meta, x + pad, y, sz, { meta: true, spacing: 2 * U, alpha: 0.85 }));
      y += sz * 1.8;
    }
    if (i.waveform.style !== 'none') {
      y += 12 * U;
      const wh = (i.ratio === '9:16' ? 240 : 190) * U;
      c.push(...waveformCmds(i.waveform.style, { x: x + pad, y, w: innerW, h: wh }, i.waveform.columns, i.waveform.progress, panelWaveColors(i), i.waveform.thickness));
      y += wh + 16 * U;
      const sz = 22 * U * s;
      c.push(T(i, i.timeCurrent, x + pad, y, sz, { meta: true, spacing: 2 * U, alpha: 0.75 }));
      c.push(T(i, i.timeTotal, x + pad + innerW, y, sz, { meta: true, align: 'right', spacing: 2 * U, alpha: 0.75 }));
      y += sz * 1.4;
    }
    y += pad;
    const card: DrawCmd = { op: 'rect', x, y: 0, w: cardW, h: y, fill: panelFill(i), alpha: 0.8, radius: 28 * U };
    return shiftCmds([card, ...c], positionY(i.position, B, y) - nudgePx(i)); // the card lifts whole, waveform included
  },
};
