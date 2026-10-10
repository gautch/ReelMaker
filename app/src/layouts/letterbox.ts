import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, contentBox, fitTitle, metaText, nudgePx, panelFill, panelWaveColors, unit } from './helpers';

export const letterbox: LayoutDef = {
  id: 'letterbox', label: 'Letterbox', defaultPosition: 'center',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const bar = Math.round(h * 0.18);
    const barFill = panelFill(i, '#000000'); // the bars hold the text and the waveform
    const c: DrawCmd[] = [
      { op: 'rect', x: 0, y: 0, w, h: bar, fill: barFill },
      { op: 'rect', x: 0, y: h - bar, w, h: bar, fill: barFill },
    ];
    const title = fitTitle(i.text.title, 64 * U * s, B.w, i.typeface.charW, 1);
    c.push(T(i, title.lines[0], B.x, (bar - title.size) / 2 - nudgePx(i), title.size, { bold: true })); // only the top-bar title nudges
    const meta = metaText(i);
    const msz = 22 * U * s;
    const bottomTop = h - bar;
    if (meta) c.push(T(i, meta, B.x, bottomTop + bar * 0.14, msz, { meta: true, spacing: 2 * U, alpha: 0.85 }));
    if (i.waveform.style !== 'none') {
      const top = bottomTop + bar * 0.14 + (meta ? msz * 1.8 : 0);
      const wh = Math.max(12 * U, h - bar * 0.12 - top);
      c.push(...waveformCmds(i.waveform.style, { x: B.x, y: top, w: B.w, h: Math.min(wh, bar * 0.5) }, i.waveform.columns, i.waveform.progress, panelWaveColors(i, '#000000'), i.waveform.thickness));
    }
    return c;
  },
};
