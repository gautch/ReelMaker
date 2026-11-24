import { describe, it, expect, beforeEach } from 'vitest';
import { useStore } from '../src/state/store';
import { defaultProject, type Project } from '../src/model/types';
import { defaultStyle, type IntensityRange } from '../src/model/lyrics';
import { EMPTY_HISTORY, newGestureKey } from '../src/state/history';
import { INTENSITY_LANE_H as H, SNAP_PX, EDGE_PX, baseY, moveSnap, rangeHit, rangeShapes, snapTime } from '../src/ui/timeline/intensityLane';
import { addIntensityRange, moveIntensityRange, removeIntensityRange, resizeIntensityRange, setFromDrops, updateIntensityRange } from '../src/ui/timeline/intensityActions';
import { COMMON_LANES, ROOMY, timelineContentHeight } from '../src/ui/timeline/timelineFit';

const r = (id: string, start: number, end: number, o: Partial<IntensityRange> = {}): IntensityRange => ({ id, start, end, level: 1, fadeIn: 0, fadeOut: 0, curve: 'linear', ...o });
const vp = { start: 0, span: 100 }; // 100 s over 1000 px: 10 px per second
const W = 1000;
const plateauY = (level: number) => H - 2 - level * (H - 4);
/** y of the curve sample nearest to x on a path of x, y pairs (the two bottom corners are not samples of the curve). */
const yAt = (path: number[], x: number) => {
  let best = 0, bd = Infinity;
  for (let i = 2; i < path.length - 2; i += 2) { const d = Math.abs(path[i] - x); if (d < bd) { bd = d; best = path[i + 1]; } }
  return best;
};

describe('rangeShapes', () => {
  it('keeps only ranges in the window and maps time to x', () => {
    const s = rangeShapes([r('a', 5, 10), r('b', 200, 210)], { start: 0, span: 100 }, W, H);
    expect(s.map((x) => x.id)).toEqual(['a']);
    expect(s[0].x0).toBeCloseTo(50);
    expect(s[0].x1).toBeCloseTo(100);
  });
  it('draws the value curve: nothing at the start of a fade in, the level on the plateau', () => {
    const [full] = rangeShapes([r('a', 10, 30, { fadeIn: 5, fadeOut: 5 })], vp, W, H);
    expect(yAt(full.path, 100)).toBeGreaterThan(plateauY(1) + (H - 4) * 0.8); // x = 100 is the very start: near the bottom
    expect(yAt(full.path, 200)).toBeCloseTo(plateauY(1), 0);
    const [half] = rangeShapes([r('a', 10, 30, { level: 0.5 })], vp, W, H);
    expect(yAt(half.path, 200)).toBeCloseTo(plateauY(0.5), 0);
  });
  it('draws a straight step for a hard curve', () => {
    const [s] = rangeShapes([r('a', 10, 30, { fadeIn: 5, fadeOut: 5, curve: 'hard' })], vp, W, H);
    expect(yAt(s.path, 101)).toBeCloseTo(plateauY(1), 0);
  });
  it('closes the outline on the bottom of the lane and stays inside the lane', () => {
    const [s] = rangeShapes([r('a', 10, 30, { fadeIn: 5, fadeOut: 5 })], vp, W, H);
    expect(s.path.slice(0, 2)).toEqual([s.x0, H]);
    expect(s.path.slice(-2)).toEqual([s.x1, H]);
    for (let i = 1; i < s.path.length; i += 2) { expect(s.path[i]).toBeGreaterThanOrEqual(0); expect(s.path[i]).toBeLessThanOrEqual(H); }
  });
  it('does not blow up for hostile ranges', () => {
    const s = rangeShapes([r('a', NaN, 5), r('b', 5, Infinity), r('c', 5, 5)], vp, W, H);
    for (const x of s) for (const v of x.path) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('rangeHit', () => {
  const shapes = rangeShapes([r('a', 10, 30), r('b', 50, 50.4), r('c', 20, 40)], vp, W, H);
  it('finds the edges and the body', () => {
    expect(rangeHit(shapes, 100 + 1)).toEqual({ id: 'a', part: 'start' });
    expect(rangeHit(shapes, 150)).toEqual({ id: 'a', part: 'body' });
    expect(rangeHit(shapes, 400 - 1)).toEqual({ id: 'c', part: 'end' });
  });
  it('lets the later range win where two overlap', () => {
    expect(rangeHit(shapes, 250)?.id).toBe('c');
  });
  it('takes the nearer edge on a narrow range and is null in a gap', () => {
    expect(rangeHit(shapes, 500 + 1)).toEqual({ id: 'b', part: 'start' });
    expect(rangeHit(shapes, 504 - 1)).toEqual({ id: 'b', part: 'end' });
    expect(rangeHit(shapes, 700)).toBeNull();
    expect(EDGE_PX).toBeGreaterThan(0);
  });
});

describe('snapTime', () => {
  const lines = [{ start: 10, end: 14 }];
  it('snaps to a line boundary within SNAP_PX and not beyond it', () => {
    const near = (SNAP_PX - 1) / 10; // seconds for SNAP_PX - 1 pixels at 10 px per second
    expect(snapTime(10 + near, lines, vp, W, false)).toBe(10);
    expect(snapTime(10 + (SNAP_PX + 1) / 10, lines, vp, W, false)).toBeCloseTo(10 + (SNAP_PX + 1) / 10);
  });
  it('does not snap while Alt is held', () => {
    expect(snapTime(10.05, lines, vp, W, true)).toBe(10.05);
  });
});

describe('baseY', () => {
  it('is the bottom for 0 and the top for 1, and clamps', () => {
    expect(baseY(0, H)).toBeCloseTo(H - 2);
    expect(baseY(1, H)).toBeCloseTo(2);
    expect(baseY(9, H)).toBeCloseTo(2);
    expect(baseY(NaN, H)).toBeCloseTo(H - 2);
  });
});

describe('intensity actions', () => {
  const withRanges = (ranges: IntensityRange[], fromDrops = false): Project => ({
    ...defaultProject, kind: 'lyrics', layoutId: 'lyrics-plain', lyrics: { ...defaultProject.lyrics, style: defaultStyle, intensity: { ranges, fromDrops } },
  });
  const ranges = (p: Project) => p.lyrics.intensity.ranges;
  it('wrap the pure edits on the project', () => {
    const p = withRanges([r('a', 10, 20)]);
    const added = addIntensityRange(p, 30, 40, 100);
    expect(added.id).not.toBeNull();
    expect(ranges(added.project).map((x) => x.start)).toEqual([10, 30]);
    expect(ranges(moveIntensityRange(p, 'a', 50, 100))[0]).toMatchObject({ start: 50, end: 60 });
    expect(ranges(resizeIntensityRange(p, 'a', 'end', 25, 100))[0].end).toBe(25);
    expect(ranges(updateIntensityRange(p, 'a', { level: 0.4, curve: 'hard' }))[0]).toMatchObject({ level: 0.4, curve: 'hard' });
    expect(ranges(removeIntensityRange(p, 'a'))).toEqual([]);
    expect(setFromDrops(p, true).lyrics.intensity.fromDrops).toBe(true);
  });
  it('return the same project when nothing changes', () => {
    const p = withRanges([r('a', 10, 20)]);
    expect(moveIntensityRange(p, 'a', 10, 100)).toBe(p);
    expect(resizeIntensityRange(p, 'a', 'end', 20, 100)).toBe(p);
    expect(updateIntensityRange(p, 'a', { level: 1 })).toBe(p);
    expect(removeIntensityRange(p, 'zz')).toBe(p);
    expect(setFromDrops(p, false)).toBe(p);
    expect(addIntensityRange(p, 1, 2, 0).project).toBe(p);
  });
  describe('in the store', () => {
    beforeEach(() => {
      const p = withRanges([r('a', 10, 20)]);
      useStore.setState({ project: p, cleanProject: p, history: EMPTY_HISTORY });
    });
    it('one gesture is one undo step and undo restores the ranges', () => {
      const before = useStore.getState().project.lyrics.intensity;
      const key = newGestureKey();
      for (const t of [12, 14, 16, 18]) useStore.getState().updateProject((p) => moveIntensityRange(p, 'a', t, 100), { label: 'Moved range', key });
      expect(useStore.getState().history.past).toHaveLength(1);
      useStore.getState().undo();
      expect(useStore.getState().project.lyrics.intensity).toEqual(before);
    });
  });
});

describe('timeline height', () => {
  it('counts the Lyrics lane, the Intensity lane and its row for a Lyrics project', () => {
    const reel = timelineContentHeight(ROOMY, COMMON_LANES);
    const lyrics = timelineContentHeight(ROOMY, { ...COMMON_LANES, lyrics: true });
    expect(lyrics).toBeGreaterThan(reel + 40 + 44);
  });
});

describe('moveSnap', () => {
  const lines = [{ start: 10, end: 14 }];
  const view = { start: 0, span: 30 }; // 30 s over 1000 px: 33 px per second
  it('snaps the start of a moved range onto a line boundary even when its end is nowhere near one', () => {
    expect(moveSnap(10.1, 3, lines, view, 1000, false)).toBe(10);
  });
  it('snaps the end onto a boundary and keeps the length', () => {
    expect(moveSnap(11.05, 3, lines, view, 1000, false)).toBeCloseTo(11); // the end 14.05 snaps to 14
  });
  it('takes the nearer of the two when both ends are close to a boundary', () => {
    expect(moveSnap(9.96, 4.1, lines, view, 1000, false)).toBeCloseTo(10); // start is off by 0.04, the end (14.06) by 0.06: the start is nearer
    expect(moveSnap(10.2, 3.85, lines, view, 1000, false)).toBeCloseTo(10.15); // end 14.05 is nearer (0.05) than the start (0.2)
  });
  it('does not snap beyond the distance or with Alt', () => {
    expect(moveSnap(10.5, 2, lines, view, 1000, false)).toBe(10.5);
    expect(moveSnap(10.1, 3, lines, view, 1000, true)).toBe(10.1);
  });
});
