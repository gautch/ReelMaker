import type { Position } from '../model/types';
import type { DrawCmd } from '../renderer/commands';
import type { WaveColors } from '../renderer/waveform';
import { fontString, META_FAMILY } from './typefaces';
import type { LayoutInput } from './types';

export const WHITE = '#FFFFFF';
export const INK = '#0A0A0A';
/** The colour of the layout's text and the waveform's unplayed part (white when not given). */
export const textFill = (i: LayoutInput): string => i.textColor ?? WHITE;
/** Waveform colours: unplayed in the text colour, played in the accent. */
export const waveColors = (i: LayoutInput): { base: string; played: string } => ({ base: textFill(i), played: i.accent });

/** The light fill a panel behind the text takes when the text colour is dark. */
export const LIGHT_PANEL = '#F2EBDD';

/** WCAG relative luminance of a #RRGGBB colour (NaN when it does not parse). */
function relativeLuminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return NaN;
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => {
    const v = parseInt(h, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two #RRGGBB colours (1 to 21; NaN when one does not parse). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a), lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Fill for a panel drawn behind the text (caption box, card, letterbox bars, the vinyl record under the radial waveform):
 * the layout's own dark fill, or LIGHT_PANEL when that gives the text colour more contrast. White and the light presets
 * keep the dark fill, so the default output is unchanged; an unparseable colour keeps it too. Alpha and geometry stay the layout's.
 */
export const panelFill = (i: LayoutInput, dark: string = INK): string =>
  contrastRatio(textFill(i), LIGHT_PANEL) > contrastRatio(textFill(i), dark) ? LIGHT_PANEL : dark;

/** The least contrast the played part of a waveform needs against the panel it is drawn on (WCAG non-text contrast). */
export const PLAYED_MIN_CONTRAST = 3;
/** Alpha of the unplayed part when the played part falls back to the text colour, so progress still shows. */
export const DIM_BASE_ALPHA = 0.55;

/**
 * Waveform colours for a waveform drawn on a panel (see panelFill): the plain colours while the accent has at least
 * PLAYED_MIN_CONTRAST against the panel; otherwise the played part takes the text colour (chosen for contrast with this
 * panel) and the unplayed part is the text colour dimmed to DIM_BASE_ALPHA. Every accent preset passes on the dark panels,
 * so white text keeps today's output.
 */
export function panelWaveColors(i: LayoutInput, dark: string = INK): WaveColors {
  if (contrastRatio(i.accent, panelFill(i, dark)) >= PLAYED_MIN_CONTRAST) return waveColors(i);
  return { base: textFill(i), played: textFill(i), baseAlpha: DIM_BASE_ALPHA };
}

export interface Box { x: number; y: number; w: number; h: number }

export const unit = (w: number, h: number) => Math.min(w, h) / 1080;
export const contentBox = (w: number, h: number): Box => ({ x: w * 0.08, y: h * 0.08, w: w * 0.84, h: h * 0.84 });

export function positionY(position: Position, box: Box, blockH: number): number {
  if (position === 'top') return box.y;
  if (position === 'bottom') return box.y + box.h - blockH;
  return box.y + (box.h - blockH) / 2;
}

export function wrapLines(text: string, size: number, maxW: number, charW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && next.length * size * charW > maxW) { lines.push(cur); cur = w; } else cur = next;
  }
  lines.push(cur);
  return lines;
}

export function fitTitle(text: string, startSize: number, maxW: number, charW: number, maxLines: number): { size: number; lines: string[] } {
  let size = startSize;
  const min = startSize * 0.35;
  for (;;) {
    const lines = wrapLines(text, size, maxW, charW);
    const widest = Math.max(...lines.map((l) => l.length * size * charW));
    if ((lines.length <= maxLines && widest <= maxW) || size <= min) return { size, lines: lines.slice(0, maxLines) };
    size *= 0.92;
  }
}

export function metaText(i: LayoutInput): string {
  const t = i.text;
  return [t.artist, t.showTempo ? t.tempo : '', t.showTempo ? t.key : ''].filter(Boolean).join('  \u00b7  ').toUpperCase();
}

interface TOpts { bold?: boolean; fill?: string; align?: 'left' | 'center' | 'right'; meta?: boolean; spacing?: number; alpha?: number }

export function T(i: LayoutInput, text: string, x: number, y: number, size: number, o: TOpts = {}): DrawCmd {
  const font = o.meta ? `400 ${size}px "${META_FAMILY}", monospace` : fontString(i.typeface, o.bold ? 'bold' : 'regular', size);
  return { op: 'text', text, x, y, font, fill: o.fill ?? textFill(i), align: o.align ?? 'left', letterSpacing: o.spacing, alpha: o.alpha };
}

export function drawLines(i: LayoutInput, lines: string[], x: number, y: number, size: number, o: TOpts = {}): DrawCmd[] {
  return lines.map((l, k) => T(i, l, x, y + k * size * 1.05, size, o));
}

export function shiftCmds(cmds: DrawCmd[], dy: number): DrawCmd[] {
  return cmds.map((c): DrawCmd => {
    switch (c.op) {
      case 'rect': return { ...c, y: c.y + dy };
      case 'line': return { ...c, y1: c.y1 + dy, y2: c.y2 + dy };
      case 'circle': return { ...c, cy: c.cy + dy };
      case 'path': return { ...c, points: c.points.map((v, k) => (k % 2 === 1 ? v + dy : v)) };
      case 'text': return { ...c, y: c.y + dy };
    }
  });
}

/** Text nudge in pixels: how far the positioned text block lifts this frame. */
export const nudgePx = (i: LayoutInput): number => (i.nudge ?? 0) * i.height;

/** Shifts every command down by dy and lifts the ones not in `fixed` by `lift` (with lift 0 this equals shiftCmds). */
export function shiftBlock(cmds: DrawCmd[], dy: number, lift: number, fixed: ReadonlySet<DrawCmd>): DrawCmd[] {
  return cmds.map((c) => shiftCmds([c], fixed.has(c) ? dy : dy - lift)[0]);
}

export function brackets(b: Box, len: number, lineWidth: number, color: string): DrawCmd[] {
  const l = (x1: number, y1: number, x2: number, y2: number): DrawCmd => ({ op: 'line', x1, y1, x2, y2, stroke: color, lineWidth, alpha: 0.85 });
  const x2 = b.x + b.w, y2 = b.y + b.h;
  return [
    l(b.x, b.y, b.x + len, b.y), l(b.x, b.y, b.x, b.y + len),
    l(x2, b.y, x2 - len, b.y), l(x2, b.y, x2, b.y + len),
    l(b.x, y2, b.x + len, y2), l(b.x, y2, b.x, y2 - len),
    l(x2, y2, x2 - len, y2), l(x2, y2, x2, y2 - len),
  ];
}
