import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, WHITE, contentBox, drawLines, fitTitle, nudgePx, positionY, shiftBlock, unit } from './helpers';

export const editorial: LayoutDef = {
  id: 'editorial', label: 'Editorial', defaultPosition: 'top',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const c: DrawCmd[] = [];
    const fixed = new Set<DrawCmd>(); // the waveform strip stays put while the text and rule lift
    let y = 0;
    if (i.text.smallCaps) {
      const sz = 22 * U * s;
      c.push(T(i, i.text.smallCaps.toUpperCase(), B.x, y, sz, { meta: true, spacing: 3 * U, alpha: 0.85 }));
      y += sz * 2;
    }
    const title = fitTitle(i.text.title, 170 * U * s, B.w, i.typeface.charW, 3);
    c.push(...drawLines(i, title.lines, B.x, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 36 * U;
    c.push({ op: 'line', x1: B.x, y1: y, x2: B.x + B.w, y2: y, stroke: WHITE, lineWidth: Math.max(2, 3 * U) });
    y += 30 * U;
    const sz = 38 * U * s;
    if (i.text.artist) c.push(T(i, `by ${i.text.artist}`, B.x, y, sz));
    const right = i.text.showTempo ? [i.text.tempo, i.text.key].filter(Boolean).join('  \u00b7  ').toUpperCase() : '';
    if (right) c.push(T(i, right, B.x + B.w, y + sz * 0.15, 24 * U * s, { meta: true, align: 'right', spacing: 2 * U, alpha: 0.85 }));
    y += sz * 1.4 + 40 * U;
    if (i.waveform.style !== 'none') {
      const wh = 70 * U;
      const wave = waveformCmds(i.waveform.style, { x: B.x, y, w: B.w, h: wh }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }, i.waveform.thickness);
      wave.forEach((cmd) => fixed.add(cmd));
      c.push(...wave);
      y += wh;
    }
    return shiftBlock(c, positionY(i.position, B, y), nudgePx(i), fixed);
  },
};
