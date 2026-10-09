import { describe, it, expect } from 'vitest';
import { APP_HEADER_H, COMMON_LANES, COMPACT, laneMetrics, PREVIEW_MIN, ROOMY, timelineContentHeight } from '../src/ui/timeline/timelineFit';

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
