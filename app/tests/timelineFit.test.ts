import { describe, it, expect } from 'vitest';
import { APP_HEADER_H, COMMON_LANES, COMPACT, laneMetrics, markersVisible, PREVIEW_MIN, ROOMY, TL_BAR_H, timelineContentHeight } from '../src/ui/timeline/timelineFit';
import { MARKER_LANE_H } from '../src/ui/timeline/markerLane';

describe('timelineContentHeight', () => {
  // expected values were measured in the browser (.timeline height with every lane shown)
  it('matches the measured roomy timeline: wave, sections, cuts, kick, snare, hats and Markers', () => {
    expect(timelineContentHeight(ROOMY, COMMON_LANES)).toBe(539);
  });
  it('matches the measured compact timeline, with and without the cuts lane', () => {
    expect(timelineContentHeight(COMPACT, COMMON_LANES)).toBe(429);
    expect(timelineContentHeight(COMPACT, { lanes: 4, stems: 0 })).toBe(397);
  });
  it('adds the STEMS group label and one row per stem lane', () => {
    expect(timelineContentHeight(ROOMY, { lanes: 5, stems: 4 })).toBe(539 + 8 + 19 + 4 * (26 + 8));
    expect(timelineContentHeight(COMPACT, { lanes: 5, stems: 4 })).toBe(429 + 4 + 19 + 4 * (22 + 4));
  });
  it('grows by one lane and one gap per extra lane (flips)', () => {
    expect(timelineContentHeight(ROOMY, { lanes: 6, stems: 0 }) - timelineContentHeight(ROOMY, COMMON_LANES)).toBe(ROOMY.lane + ROOMY.gap);
  });
});

describe('laneMetrics', () => {
  it('keeps the roomy sizes on a 1080p window', () => {
    expect(laneMetrics(1080)).toBe(ROOMY);
  });
  it('uses the compact sizes on laptop windows', () => {
    expect(laneMetrics(768)).toBe(COMPACT);
    expect(laneMetrics(720)).toBe(COMPACT);
  });
  it('switches where roomy lanes would leave the preview less than 400px', () => {
    const edge = APP_HEADER_H + timelineContentHeight(ROOMY, COMMON_LANES) + 400;
    expect(laneMetrics(edge)).toBe(ROOMY);
    expect(laneMetrics(edge - 1)).toBe(COMPACT);
  });
  it('fits every common lane above the preview minimum on a 1366x768 window', () => {
    expect(768 - APP_HEADER_H - timelineContentHeight(laneMetrics(768), COMMON_LANES)).toBeGreaterThanOrEqual(PREVIEW_MIN);
  });
});

describe('the Markers rows can be hidden', () => {
  it('a Reel project shows them and a Lyrics project hides them until the user chooses', () => {
    expect(markersVisible(null, 'reel')).toBe(true);
    expect(markersVisible(null, 'lyrics')).toBe(false);
    expect(markersVisible(true, 'lyrics')).toBe(true);
    expect(markersVisible(false, 'reel')).toBe(false);
  });
  it('the timeline is shorter by the toolbar, the lane, the inspector row and their gaps when hidden', () => {
    for (const m of [ROOMY, COMPACT]) {
      const shown = timelineContentHeight(m, COMMON_LANES);
      const hidden = timelineContentHeight(m, { ...COMMON_LANES, markers: false });
      expect(shown - hidden).toBe(2 * TL_BAR_H + MARKER_LANE_H + 3 * m.gap);
    }
  });
  it('hiding them leaves the Lyrics lanes counted and gives more room for the preview', () => {
    const lyricsShown = timelineContentHeight(ROOMY, { ...COMMON_LANES, lyrics: true });
    const lyricsHidden = timelineContentHeight(ROOMY, { ...COMMON_LANES, lyrics: true, markers: false });
    expect(lyricsHidden).toBeLessThan(lyricsShown);
    expect(lyricsHidden).toBeGreaterThan(timelineContentHeight(ROOMY, { ...COMMON_LANES, markers: false }));
    expect(laneMetrics(900, true, false).density).toBeDefined();
  });
});
