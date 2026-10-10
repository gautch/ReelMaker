import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { INK, T, WHITE, contentBox, fitTitle, metaText, nudgePx, panelFill, panelWaveColors, positionY, unit } from './helpers';

export const vinyl: LayoutDef = {
  id: 'vinyl', label: 'Vinyl', defaultPosition: 'center',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const portrait = i.ratio === '9:16';
    const R = portrait ? B.w * 0.46 : B.h * 0.44;
    const textW = portrait ? B.w : B.x + B.w - (B.x + 2 * R + 90 * U);

    const title = fitTitle(i.text.title, 76 * U * s, textW, i.typeface.charW, 2);
    const meta = metaText(i);
    const metaSz = 26 * U * s;
    const textH = title.lines.length * title.size * 1.05 + (meta ? 16 * U + metaSz * 1.2 : 0);

    let cx: number, cy: number, tx: number, ty: number;
    if (portrait) {
      const total = 2 * R + 56 * U + textH;
      const top = positionY(i.position, B, total) - nudgePx(i); // portrait: record and text are one stacked block
      cx = w / 2; cy = top + R; tx = w / 2; ty = top + 2 * R + 56 * U;
    } else {
      cx = B.x + R; cy = positionY(i.position, B, 2 * R) + R;
      tx = cx + R + 90 * U; ty = positionY(i.position, B, textH) - nudgePx(i); // landscape: only the text lifts
    }

    const c: DrawCmd[] = [
      { op: 'circle', cx, cy, r: R, fill: panelFill(i), stroke: '#2A2A2A', lineWidth: 3 * U }, // the radial waveform sits on the record
    ];
    for (let k = 0; k < 5; k++) c.push({ op: 'circle', cx, cy, r: R * (0.52 + 0.09 * k), stroke: WHITE, lineWidth: Math.max(1, U), alpha: 0.07 });
    c.push({ op: 'circle', cx, cy, r: R * 0.3, fill: i.accent });
    c.push({ op: 'circle', cx, cy, r: R * 0.035, fill: INK });
    if (i.waveform.style !== 'none') {
      const d = R * 0.96;
      c.push(...waveformCmds('radial', { x: cx - d, y: cy - d, w: 2 * d, h: 2 * d }, i.waveform.columns, i.waveform.progress, panelWaveColors(i), i.waveform.thickness));
    }
    const align = portrait ? 'center' : 'left';
    title.lines.forEach((l, k) => c.push(T(i, l, tx, ty + k * title.size * 1.05, title.size, { bold: true, align })));
    if (meta) c.push(T(i, meta, tx, ty + title.lines.length * title.size * 1.05 + 16 * U, metaSz, { meta: true, align, spacing: 2 * U, alpha: 0.85 }));
    return c;
  },
};
