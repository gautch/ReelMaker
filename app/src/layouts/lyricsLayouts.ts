import type { DrawCmd } from '../renderer/commands';
import type { LayoutDef, LayoutInput } from './types';
import { T, contentBox, fitTitle, unit } from './helpers';

// The middle of the frame is left to the lyrics (a plain text line for now, the 3D text from M3). Title and artist sit in a small block.
function render(i: LayoutInput, rule: boolean): DrawCmd[] {
  const { width: w, height: h } = i;
  const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
  const cmds: DrawCmd[] = [];
  const placement = i.lyrics?.placement ?? 'bottom-left';
  const line = i.lyrics?.line;

  if (line) {
    const f = fitTitle(line, 84 * U * s, B.w, i.typeface.charW, 4);
    const lh = f.size * 1.1;
    const y0 = h / 2 - (f.lines.length * lh) / 2;
    f.lines.forEach((l, k) => cmds.push(T(i, l, w / 2, y0 + k * lh, f.size, { bold: true, align: 'center' })));
  }

  if (placement !== 'none') {
    const centred = placement !== 'bottom-left';
    const x = centred ? w / 2 : B.x;
    const align = centred ? 'center' : 'left';
    const title = fitTitle(i.text.title, 44 * U * s, B.w * 0.7, i.typeface.charW, 2);
    const titleH = title.lines.length * title.size * 1.05;
    const artistSize = 22 * U * s;
    const hasArtist = i.text.artist.trim() !== '';
    const gap = 10 * U;
    const blockH = titleH + (hasArtist ? gap + artistSize : 0);
    const y0 = placement === 'top' ? B.y : B.y + B.h - blockH;
    if (rule) {
      const ry = y0 - 16 * U;
      const half = 40 * U;
      cmds.push({ op: 'line', x1: centred ? x - half : x, y1: ry, x2: centred ? x + half : x + 2 * half, y2: ry, stroke: i.accent, lineWidth: Math.max(1, 3 * U) });
    }
    if (i.text.title.trim()) title.lines.forEach((l, k) => cmds.push(T(i, l, x, y0 + k * title.size * 1.05, title.size, { bold: true, align })));
    if (hasArtist) cmds.push(T(i, i.text.artist.toUpperCase(), x, y0 + titleH + gap, artistSize, { meta: true, align, spacing: 2 * U, alpha: 0.75 }));
  }
  return cmds;
}

export const lyricsPlain: LayoutDef = { id: 'lyrics-plain', label: 'Plain', defaultPosition: 'center', render: (i) => render(i, false) };
export const lyricsRule: LayoutDef = { id: 'lyrics-rule', label: 'Accent rule', defaultPosition: 'center', render: (i) => render(i, true) };
