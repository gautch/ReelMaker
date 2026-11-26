import { lineIntensity } from '../../lyrics/intensity';
import type { IntensityData, LyricLine } from '../../model/lyrics';
import type { Marker } from '../../model/markers';
import { timeToX, type Viewport } from './viewport';

export const LYRICS_LANE_H = 40;
export const EDGE_PX = 5;

export interface LyricBlock { id: string; x0: number; x1: number; text: string; /** The intensity the line is drawn at, 0 to 1 (0 when no intensity data was given). */ intensity: number }

/** What decides a line's intensity: the base level, the ranges and the markers. */
export interface IntensityInputs { base: number; data: IntensityData; markers: readonly Marker[] }

export function laneBlocks(lines: readonly LyricLine[], vp: Viewport, width: number, intensity?: IntensityInputs): LyricBlock[] {
  const to = vp.start + vp.span;
  const out: LyricBlock[] = [];
  for (const l of lines) {
    if (l.end < vp.start || l.start > to) continue;
    const x0 = timeToX(l.start, vp, width);
    out.push({ id: l.id, x0, x1: Math.max(timeToX(l.end, vp, width), x0 + 2), text: l.glint ? `\u2726 ${l.text}` : l.text, intensity: intensity ? lineIntensity(l, intensity.base, intensity.data, intensity.markers) : 0 });
  }
  return out;
}

export type LyricPart = 'left' | 'right' | 'body';

export function hitBlock(blocks: readonly Pick<LyricBlock, 'id' | 'x0' | 'x1'>[], x: number): { id: string; part: LyricPart } | null {
  for (const b of blocks) {
    if (x < b.x0 || x > b.x1) continue;
    const zone = Math.min(EDGE_PX, (b.x1 - b.x0) / 3); // a narrow block keeps its middle third for the body
    return { id: b.id, part: x - b.x0 <= zone ? 'left' : b.x1 - x <= zone ? 'right' : 'body' };
  }
  return null;
}

/** What a drag asks retimeLine for: `line` is the line as it was when the drag started, grabT the time under the pointer then. */
export function dragPatch(part: LyricPart, grabT: number, nowT: number, line: LyricLine):
  { mode: 'edge'; patch: { start?: number; end?: number } } | { mode: 'move'; patch: { start: number } } {
  if (part === 'left') return { mode: 'edge', patch: { start: nowT } };
  if (part === 'right') return { mode: 'edge', patch: { end: nowT } };
  return { mode: 'move', patch: { start: line.start + (nowT - grabT) } };
}
