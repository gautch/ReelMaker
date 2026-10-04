export interface Viewport { start: number; span: number }

const MIN_SPAN = 2;
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

export const fitViewport = (total: number): Viewport => ({ start: 0, span: total });
export const timeToX = (t: number, vp: Viewport, width: number) => ((t - vp.start) / vp.span) * width;
export const xToTime = (x: number, vp: Viewport, width: number) => vp.start + (x / width) * vp.span;

const clampStart = (start: number, span: number, total: number) => Math.min(Math.max(0, total - span), Math.max(0, start));

export function zoomViewport(vp: Viewport, factor: number, anchorT: number, total: number): Viewport {
  const span = Math.min(total, Math.max(Math.min(MIN_SPAN, total), vp.span * factor));
  const frac = (anchorT - vp.start) / vp.span;
  return { start: clampStart(anchorT - frac * span, span, total), span };
}
export const panViewport = (vp: Viewport, dt: number, total: number): Viewport => ({ start: clampStart(vp.start + dt, vp.span, total), span: vp.span });
export const centerOn = (vp: Viewport, t: number, total: number): Viewport => ({ start: clampStart(t - vp.span / 2, vp.span, total), span: vp.span });

export function niceStep(span: number, widthPx: number, minPx = 80): number {
  const pxPerSec = widthPx / span;
  return STEPS.find((s) => s * pxPerSec >= minPx) ?? STEPS[STEPS.length - 1];
}
