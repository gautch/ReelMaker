import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, WHITE, contentBox, drawLines, fitTitle, metaText, nudgePx, positionY, shiftCmds, LIGHT_PANEL, panelFill, panelWaveColors, textFill, unit } from './helpers';

export const captionBox: LayoutDef = {
  id: 'caption-box', label: 'Caption box', defaultPosition: 'bottom',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const boxW = i.ratio === '9:16' ? B.w : B.w * 0.62;
    const pad = 44 * U;
    const innerW = boxW - 2 * pad;
    const c: DrawCmd[] = [];
    let y = pad;
    if (i.text.smallCaps) {
      const sz = 22 * U * s;
      c.push(T(i, i.text.smallCaps.toUpperCase(), B.x + pad, y, sz, { meta: true, spacing: 2 * U, alpha: 0.8 }));
      y += sz * 1.8;
    }
    const title = fitTitle(i.text.title, 76 * U * s, innerW, i.typeface.charW, 2);
    c.push(...drawLines(i, title.lines, B.x + pad, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 10 * U;
    const meta = metaText(i);
    if (meta) {
      const sz = 24 * U * s;
      c.push(T(i, meta, B.x + pad, y, sz, { meta: true, spacing: 2 * U, alpha: 0.85 }));
      y += sz * 1.6;
    }
    if (i.waveform.style !== 'none') {
      y += 10 * U;
      const wh = 90 * U;
      c.push(...waveformCmds(i.waveform.style, { x: B.x + pad, y, w: innerW, h: wh }, i.waveform.columns, i.waveform.progress, panelWaveColors(i), i.waveform.thickness));
      y += wh;
    }
    y += pad;
    const frame: DrawCmd[] = [
      { op: 'rect', x: B.x, y: 0, w: boxW, h: y, fill: panelFill(i), alpha: 0.72 },
      { op: 'rect', x: B.x, y: 0, w: boxW, h: y, stroke: panelFill(i) === LIGHT_PANEL ? textFill(i) : WHITE, lineWidth: Math.max(2, 2 * U) }, // a white outline vanishes on the light panel
    ];
    return shiftCmds([...frame, ...c], positionY(i.position, B, y) - nudgePx(i)); // the box lifts whole, waveform included
  },
};
