import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, WHITE, brackets, drawLines, fitTitle, metaText, nudgePx, positionY, shiftBlock, unit } from './helpers';

export const specSheet: LayoutDef = {
  id: 'spec-sheet', label: 'Spec sheet', defaultPosition: 'top',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale;
    const F = i.ratio === '9:16' ? { x: 0.066 * w, y: 0.13 * h, w: 0.868 * w, h: 0.64 * h } : { x: 0.06 * w, y: 0.12 * h, w: 0.88 * w, h: 0.76 * h };
    const pad = 36 * U;
    const inner = { x: F.x + pad, y: F.y + pad, w: F.w - 2 * pad, h: F.h - 2 * pad };
    const c: DrawCmd[] = [];
    const fixed = new Set<DrawCmd>(); // the waveform, its time labels and the meta line under them stay put
    let y = 0;
    if (i.text.smallCaps) {
      const sz = 22 * U * s;
      c.push(T(i, i.text.smallCaps.toUpperCase(), inner.x, y, sz, { meta: true, spacing: 2 * U, alpha: 0.8 }));
      y += sz * 2;
    }
    const title = fitTitle(i.text.title, 100 * U * s, inner.w, i.typeface.charW, 2);
    c.push(...drawLines(i, title.lines, inner.x, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 36 * U;
    c.push({ op: 'line', x1: inner.x, y1: y, x2: inner.x + inner.w, y2: y, stroke: WHITE, lineWidth: Math.max(1, 2 * U), alpha: 0.6 });
    y += 56 * U;
    if (i.waveform.style !== 'none') {
      const wh = 150 * U;
      const wave = waveformCmds(i.waveform.style, { x: inner.x, y, w: inner.w, h: wh }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }, i.waveform.thickness);
      c.push(...wave);
      y += wh + 18 * U;
      const sz = 22 * U * s;
      const times = [T(i, i.timeCurrent, inner.x, y, sz, { meta: true, spacing: 2 * U, alpha: 0.75 }), T(i, i.timeTotal, inner.x + inner.w, y, sz, { meta: true, align: 'right', spacing: 2 * U, alpha: 0.75 })];
      c.push(...times);
      [...wave, ...times].forEach((cmd) => fixed.add(cmd));
      y += sz * 1.8;
    }
    const meta = metaText(i);
    if (meta) {
      const sz = 22 * U * s;
      const m = T(i, meta, inner.x, y, sz, { meta: true, spacing: 2 * U, alpha: 0.8 });
      if (fixed.size) fixed.add(m); // relies on the waveform being added to `fixed` above: the meta line stays only when a waveform is drawn
      c.push(m);
      y += sz * 1.2;
    }
    const top = positionY(i.position, inner, y);
    const lift = Math.min(nudgePx(i), Math.max(0, top - (F.y + 12 * U))); // the lifted text stays inside the bracket frame
    return [...brackets(F, 32 * U, Math.max(2, 2 * U), WHITE), ...shiftBlock(c, top, lift, fixed)];
  },
};
