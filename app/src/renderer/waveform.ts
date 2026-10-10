import type { WaveformStyle } from '../model/types';
import type { Box } from '../layouts/helpers';
import type { DrawCmd } from './commands';

export function resample(columns: Float32Array, n: number): Float32Array {
  const out = new Float32Array(n);
  const span = columns.length / n;
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * span);
    const b = Math.max(a + 1, Math.floor((i + 1) * span));
    let max = 0;
    for (let k = a; k < b && k < columns.length; k++) if (columns[k] > max) max = columns[k];
    out[i] = max;
  }
  return out;
}

/** Waveform colours: unplayed (base, optionally dimmed by baseAlpha) and played. */
export interface WaveColors { base: string; played: string; baseAlpha?: number }

export function waveformCmds(
  style: WaveformStyle, box: Box, columns: Float32Array, progress: number, colors: WaveColors, thickness = 1,
): DrawCmd[] {
  const cmds: DrawCmd[] = [];
  const isPlayed = (i: number, n: number) => (i + 0.5) / n <= progress;
  const colorFor = (i: number, n: number) => (isPlayed(i, n) ? colors.played : colors.base);
  // the unplayed part's alpha, only when one is given (so the default commands carry no alpha key)
  const dim = (played: boolean): { alpha?: number } => (!played && colors.baseAlpha !== undefined ? { alpha: colors.baseAlpha } : {});

  if (style === 'none') return cmds;

  if (style === 'bars' || style === 'mirror') {
    const barW = Math.max(3, box.w / 90);
    const gap = barW * 0.8;
    const pitch = barW + gap;
    const drawW = Math.min(barW * thickness, pitch * 0.95);
    const n = Math.max(8, Math.floor(box.w / pitch));
    const a = resample(columns, n);
    for (let i = 0; i < n; i++) {
      const h = Math.max(2, a[i] * box.h);
      const x = Math.max(box.x, Math.min(box.x + box.w - drawW, box.x + i * pitch + (barW - drawW) / 2)); // wider bars stay centred on their slot
      const y = style === 'bars' ? box.y + box.h - h : box.y + (box.h - h) / 2;
      cmds.push({ op: 'rect', x, y, w: drawW, h, fill: colorFor(i, n), ...dim(isPlayed(i, n)) });
    }
    return cmds;
  }

  if (style === 'oscilloscope') {
    const n = Math.max(16, Math.min(240, Math.floor(box.w / 4)));
    const a = resample(columns, n);
    const cy = box.y + box.h / 2;
    const pts: number[] = [];
    for (let i = 0; i < n; i++) pts.push(box.x + (i * box.w) / (n - 1), cy + (i % 2 === 0 ? -1 : 1) * (a[i] * box.h) / 2);
    const split = Math.max(0, Math.min(n - 1, Math.floor(progress * (n - 1))));
    const lw = Math.max(2, box.h / 40) * thickness;
    if (split >= 1) cmds.push({ op: 'path', points: pts.slice(0, (split + 1) * 2), stroke: colors.played, lineWidth: lw });
    if (split < n - 1) cmds.push({ op: 'path', points: pts.slice(split * 2), stroke: colors.base, lineWidth: lw, ...dim(false) });
    return cmds;
  }

  if (style === 'dots') {
    const rows = 8;
    const sp = box.h / rows;
    const cols = Math.max(4, Math.floor(box.w / sp));
    const a = resample(columns, cols);
    const x0 = box.x + (box.w - cols * sp) / 2;
    for (let i = 0; i < cols; i++) {
      const lit = Math.max(1, Math.round(a[i] * rows));
      for (let r = 0; r < rows; r++) {
        const on = r < lit;
        cmds.push({
          op: 'circle', cx: x0 + sp * (i + 0.5), cy: box.y + box.h - sp * (r + 0.5), r: Math.min(sp * 0.22 * thickness, sp * 0.48),
          fill: on ? colorFor(i, cols) : colors.base, alpha: on ? (dim(isPlayed(i, cols)).alpha ?? 1) : 0.16,
        });
      }
    }
    return cmds;
  }

  // radial
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const half = Math.min(box.w, box.h) / 2;
  const n = 90;
  const a = resample(columns, n);
  const r0 = half * 0.44;
  const maxLen = half - r0 - 2;
  const arcPitch = (2 * Math.PI * r0) / n;
  const lw0 = Math.max(2, arcPitch * 0.5);
  const lw = Math.min(lw0 * thickness, Math.max(lw0, arcPitch));
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
    const len = Math.max(2, a[i] * maxLen);
    cmds.push({
      op: 'line', x1: cx + Math.cos(ang) * r0, y1: cy + Math.sin(ang) * r0,
      x2: cx + Math.cos(ang) * (r0 + len), y2: cy + Math.sin(ang) * (r0 + len),
      stroke: colorFor(i, n), lineWidth: lw, cap: 'round', ...dim(isPlayed(i, n)),
    });
  }
  return cmds;
}
