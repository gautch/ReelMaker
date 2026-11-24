import { INTENSITY_LANE_H } from './intensityLane';
import { LYRICS_LANE_H } from './lyricsLane';
import { MARKER_LANE_H } from './markerLane';

/**
 * Lane sizes for the timeline. The shell gives the timeline its content height (capped so the
 * preview keeps PREVIEW_MIN, see shell.css), so these sizes decide how much room the lanes take.
 * Roomy keeps the original sizes; compact trims the wave, the lanes and the gaps so every lane
 * fits without scrolling on a laptop-height window (about 1366x768) and the preview stays usable.
 */
export interface LaneMetrics { density: 'roomy' | 'compact'; wave: number; lane: number; stem: number; gap: number; pad: number }

export const ROOMY: LaneMetrics = { density: 'roomy', wave: 96, lane: 34, stem: 26, gap: 8, pad: 12 };
export const COMPACT: LaneMetrics = { density: 'compact', wave: 64, lane: 28, stem: 22, gap: 4, pad: 8 };

/** Fixed heights set in shell.css and timeline.css (px). */
export const APP_HEADER_H = 56; // .header
export const PREVIEW_MIN = 260; // .center row minimum (.shell grid-template-rows)
export const TL_BORDER = 2; // .timeline border-top (--border-bold)
export const TL_HEAD_H = 29; // .tl-head (the Grid switch is the tallest item)
export const TL_BAR_H = 27; // Markers toolbar and inspector rows (.tl .btn)
export const TL_MINI_H = 28; // minimap row, reserved even when not zoomed
export const TL_GROUP_H = 19; // "STEMS" group label (15 text + 4 margin-top)

/** The preview height (centre row) roomy lanes must leave, or the compact sizes are used. */
export const PREVIEW_ROOMY = 400;

export interface LaneCounts {
  /** Lanes drawn at the lane height: sections, cuts, flips, kick, snare, hats. */
  lanes: number;
  /** Stem lanes shown (0 when hidden). */
  stems: number;
  /** A Lyrics project: the Lyrics lane, the Intensity lane and its row of controls are shown too. */
  lyrics?: boolean;
  /** The Markers toolbar, lane and inspector row are shown (default true). */
  markers?: boolean;
}

/** The common case: sections, cuts, kick, snare and hats, no stem lanes. */
export const COMMON_LANES: LaneCounts = { lanes: 5, stems: 0 };

/** Natural height of the loaded timeline section (border included) for the given lanes. */
export function timelineContentHeight(m: LaneMetrics, c: LaneCounts): number {
  // body rows: wave, the stem group (right under the wave), the lanes, Markers toolbar, Markers lane, inspector
  const rows = [m.wave, ...Array<number>(c.lanes).fill(m.lane)];
  if (c.markers !== false) rows.push(TL_BAR_H, MARKER_LANE_H, TL_BAR_H);
  if (c.lyrics) rows.push(LYRICS_LANE_H, INTENSITY_LANE_H, TL_BAR_H);
  if (c.stems > 0) rows.push(TL_GROUP_H, ...Array<number>(c.stems).fill(m.stem));
  const body = rows.reduce((a, b) => a + b, 0) + (rows.length - 1) * m.gap;
  // .tl: padding, head row, body, minimap row, two gaps
  return TL_BORDER + 2 * m.pad + TL_HEAD_H + body + TL_MINI_H + 2 * m.gap;
}

/** Roomy lanes when they still leave the preview PREVIEW_ROOMY in the common case, else compact. */
export function laneMetrics(viewportH: number, lyrics = false, markers = true): LaneMetrics {
  const preview = viewportH - APP_HEADER_H - timelineContentHeight(ROOMY, { ...COMMON_LANES, lyrics, markers });
  return preview >= PREVIEW_ROOMY ? ROOMY : COMPACT;
}

/** Whether the Markers rows show: the user's choice, or by default yes for a Reel project and no for a Lyrics project. */
export const markersVisible = (setting: boolean | null, kind: 'reel' | 'lyrics'): boolean => setting ?? kind === 'reel';
