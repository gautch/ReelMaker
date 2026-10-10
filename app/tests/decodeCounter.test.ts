import { describe, it, expect } from 'vitest';
import { counterBits, counterCells, heapTrend, matchFrame, meanAbsDiff, nearKeyframe, onFrameStart, readCounter, summarizeRows, trueFrame, overallVerdict, type CompareRow } from '../src/soak/counter';

function paint(n: number | null, w = 320, h = 180, noise = 0): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4).fill(128);
  let seed = 3;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
  const bits = n === null ? null : counterBits(n);
  counterCells(w, h).forEach((c, b) => {
    for (let y = c.y; y < c.y + c.size; y++) for (let x = c.x; x < c.x + c.size; x++) {
      const o = (y * w + x) * 4;
      const v = bits === null ? 128 : (bits[b] ? 255 : 0) + Math.round(rnd() * noise);
      px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = 255;
    }
  });
  return px;
}
const row = (seekIdx: (number | null)[], fastIdx: (number | null)[], mad = 0, trueIdx?: number[], nearKey?: boolean[], onBoundary?: boolean[]): CompareRow => ({
  frame: 0, t: 0, seekIdx, fastIdx, mad,
  trueIdx: trueIdx ?? fastIdx.map((x) => x ?? 0),
  nearKey: nearKey ?? fastIdx.map(() => false),
  onBoundary: onBoundary ?? fastIdx.map(() => false),
});

describe('burned-in counter', () => {
  it('encodes most significant bit first', () => {
    const b = counterBits(5);
    expect(b).toHaveLength(16);
    expect(b.slice(-3)).toEqual([true, false, true]);
    expect(b.slice(0, 13).every((x) => !x)).toBe(true);
  });
  it('cells sit in one row inside the picture', () => {
    const cells = counterCells(320, 180);
    expect(cells).toHaveLength(16);
    expect(cells[15].x + cells[15].size).toBeLessThanOrEqual(320);
    expect(new Set(cells.map((c) => c.y)).size).toBe(1);
  });
  it('reads back what was painted, also with compression noise', () => {
    for (const n of [0, 1, 1234, 65535]) expect(readCounter(paint(n), 320, 180)).toBe(n);
    expect(readCounter(paint(4321, 320, 180, 40), 320, 180)).toBe(4321);
    expect(readCounter(paint(77, 1280, 720), 1280, 720)).toBe(77);
  });
  it('an unreadable picture gives null', () => {
    expect(readCounter(paint(null), 320, 180)).toBeNull();
  });
});

describe('picture comparison', () => {
  it('mean absolute difference over RGB', () => {
    const a = new Uint8ClampedArray([10, 10, 10, 255, 20, 20, 20, 255]);
    const b = new Uint8ClampedArray([10, 10, 40, 0, 20, 20, 20, 255]);
    expect(meanAbsDiff(a, a)).toBe(0);
    expect(meanAbsDiff(a, b)).toBe(5);
    expect(meanAbsDiff(a, new Uint8ClampedArray(4))).toBeNaN();
  });
  it('summarizes chosen-frame differences and picture differences', () => {
    const s = summarizeRows([row([3], [3], 1), row([4], [5], 2), row([6, 7], [6, 7], 0), row([null], [8], 9), row([1], [1, 2], 0)]);
    expect(s).toMatchObject({ frames: 5, layers: 7, differentFrame: 2, unreadable: 1, pictureDiffers: 1, maxMad: 9, fastWrong: 0, fastUnreadable: 0, crossfades: 2 });
    expect(s.meanMad).toBeCloseTo(12 / 5, 9);
    expect(s.firstDiffs.map((r) => r.seekIdx)).toEqual([[4], [1]]);
    expect(summarizeRows([])).toMatchObject({ frames: 0, meanMad: 0, pass: true });
  });
  it('the fast path must show the true frame exactly; an unreadable fast frame also fails', () => {
    const s = summarizeRows([row([3], [3], 0, [3]), row([4], [5], 0, [4]), row([6], [null], 0, [6]), row([7, 2], [7, 2], 0, [7, 2])]);
    expect(s).toMatchObject({ fastWrong: 1, fastUnreadable: 1, pass: false });
    expect(s.firstFastWrong.map((r) => r.fastIdx)).toEqual([[5]]);
    expect(summarizeRows([row([3], [3], 0, [3])]).pass).toBe(true);
  });
  it('a seek difference is explained only when it is one frame next to a keyframe', () => {
    const s = summarizeRows([
      row([5], [4], 0, [4], [true]), // keyframe 5 shown one frame early by the seek path: explained
      row([6], [4], 0, [4], [true]), // two frames: not explained
      row([5], [4], 0, [4], [false]), // one frame but not next to a keyframe: not explained
      row([9, 5], [9, 4], 0, [9, 4], [false, true]), // crossfade, only slot 1 differs, next to a keyframe: explained
    ]);
    expect(s).toMatchObject({ differentFrame: 4, seekDiffExplained: 2, seekDiffBoundary: 0, seekDiffUnexplained: 2, pass: true });
  });
  it('a seek difference on a frame start is the previous frame (the seek path truncates to microseconds)', () => {
    const s = summarizeRows([
      row([3], [4], 0, [4], [false], [true]), // media time on frame 4's start, seek shows frame 3: boundary
      row([5], [4], 0, [4], [false], [true]), // the later frame is not the boundary case
      row([2], [4], 0, [4], [false], [true]), // two frames: not explained
    ]);
    expect(s).toMatchObject({ differentFrame: 3, seekDiffExplained: 0, seekDiffBoundary: 1, seekDiffUnexplained: 2 });
  });
  it('onFrameStart: the media time is within a microsecond of the true frame start', () => {
    expect(onFrameStart([0, 1 / 6, 2 / 6], 5 / 30)).toBe(true);
    expect(onFrameStart([0, 1 / 6, 2 / 6], 0.17)).toBe(false);
    expect(onFrameStart([], 0)).toBe(false);
  });
});

describe('true frame, keyframe neighbourhood, matching and heap trend', () => {
  it('true frame is the greatest presentation time <= t + 1e-6, the first frame before the start', () => {
    const pts = [0.1, 0.2, 0.3];
    expect(trueFrame(pts, 0)).toBe(0);
    expect(trueFrame(pts, 0.2 - 2e-6)).toBe(0);
    expect(trueFrame(pts, 0.2 - 5e-7)).toBe(1);
    expect(trueFrame(pts, 0.25)).toBe(1);
    expect(trueFrame(pts, 9)).toBe(2);
    expect(trueFrame([], 1)).toBe(-1);
  });
  it('near a keyframe means within half a tick of its presentation time', () => {
    const keys = [0, 2];
    expect(nearKeyframe(keys, 2 - 0.4 / 600, 0.5 / 600)).toBe(true);
    expect(nearKeyframe(keys, 2 + 0.4 / 600, 0.5 / 600)).toBe(true);
    expect(nearKeyframe(keys, 2 - 0.6 / 600, 0.5 / 600)).toBe(false);
    expect(nearKeyframe([], 2, 1)).toBe(false);
  });
  it('matchFrame takes the closest picture, prefers the expected frame on a tie and gives null when nothing is close', () => {
    expect(matchFrame([{ idx: 3, mad: 2 }, { idx: 4, mad: 0.1 }, { idx: 5, mad: 3 }], 3)).toBe(4);
    expect(matchFrame([{ idx: 3, mad: 0.1 }, { idx: 4, mad: 0 }], 3)).toBe(3);
    expect(matchFrame([{ idx: 3, mad: 9 }, { idx: 4, mad: 7 }], 3)).toBeNull();
    expect(matchFrame([], 3)).toBeNull();
  });
  it('heapTrend reports start, peak, end and the first and last tenth means', () => {
    const h = heapTrend([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 100]);
    expect(h).toMatchObject({ start: 10, peak: 190, end: 100, firstMean: 15, lastMean: 145 });
    expect(heapTrend([])).toBeNull();
  });
});

describe('overall verdict', () => {
  const ok = (name: string) => ({ name, checked: true, wrong: 0, unidentified: 0 });
  it('passes only when every scenario was checked on the fast path with nothing wrong or unidentified', () => {
    expect(overallVerdict([ok('a'), ok('b')])).toMatchObject({ kind: 'PASS' });
    expect(overallVerdict([ok('a'), ok('b')]).text).toMatch(/^OVERALL: PASS/);
  });
  it('is inconclusive when some scenarios fell back to the seek path', () => {
    const v = overallVerdict([ok('a'), { name: 'b', checked: false, wrong: 0, unidentified: 0 }, { name: 'c', checked: false, wrong: 0, unidentified: 0 }]);
    expect(v.kind).toBe('INCONCLUSIVE');
    expect(v.text).toBe('OVERALL: INCONCLUSIVE (2 scenarios not checked: b, c)');
  });
  it('fails when the fast path showed a wrong or unidentified frame, even if others were not checked', () => {
    expect(overallVerdict([{ name: 'a', checked: true, wrong: 2, unidentified: 0 }, { name: 'b', checked: false, wrong: 0, unidentified: 0 }]).kind).toBe('FAIL');
    const v = overallVerdict([{ name: 'a', checked: true, wrong: 0, unidentified: 1 }]);
    expect(v.kind).toBe('FAIL');
    expect(v.text).toContain('a');
  });
  it('a single not-checked scenario uses the singular and an empty list is inconclusive', () => {
    expect(overallVerdict([{ name: 'x', checked: false, wrong: 0, unidentified: 0 }]).text).toBe('OVERALL: INCONCLUSIVE (1 scenario not checked: x)');
    expect(overallVerdict([]).kind).toBe('INCONCLUSIVE');
  });
});
