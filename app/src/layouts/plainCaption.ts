import type { DrawCmd } from '../renderer/commands';
import type { LayoutDef } from './types';
import { T, contentBox, drawLines, fitTitle, nudgePx, positionY, shiftCmds, unit } from './helpers';

export const plainCaption: LayoutDef = {
  id: 'plain-caption', label: 'Plain caption', defaultPosition: 'bottom',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const c: DrawCmd[] = [];
    let y = 0;
    const title = fitTitle(i.text.title, 84 * U * s, B.w, i.typeface.charW, 3);
    c.push(...drawLines(i, title.lines, B.x, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 14 * U;
    if (i.text.artist) {
      const sz = 40 * U * s;
      c.push(T(i, i.text.artist, B.x, y, sz, { alpha: 0.9 }));
      y += sz * 1.2;
    }
    return shiftCmds(c, positionY(i.position, B, y) - nudgePx(i));
  },
};
