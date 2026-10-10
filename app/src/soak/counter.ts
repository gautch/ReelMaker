// Pure helpers for the decode check page: a frame counter burned into test clips as a row of black and white
// squares, read back from pixels, picture comparison, the true-frame rule and the comparison summary.

export const COUNTER_BITS = 16;

export interface Cell { x: number; y: number; size: number }

/** One row of COUNTER_BITS squares near the top edge, most significant bit first. */
export function counterCells(width: number, height: number): Cell[] {
  const size = Math.floor(width / (COUNTER_BITS + 2));
  const y = Math.round(height * 0.04);
  return Array.from({ length: COUNTER_BITS }, (_, b) => ({ x: size * (b + 1), y, size }));
}

export function counterBits(n: number): boolean[] {
  const v = Math.max(0, Math.floor(n)) & 0xffff;
  return Array.from({ length: COUNTER_BITS }, (_, b) => ((v >> (COUNTER_BITS - 1 - b)) & 1) === 1);
}

/** The counter in an RGBA picture: the mean luma of each cell's centre half; null when any cell is in between. */
export function readCounter(rgba: ArrayLike<number>, width: number, height: number): number | null {
  let n = 0;
  for (const c of counterCells(width, height)) {
    const q = Math.max(1, Math.floor(c.size / 4));
    let sum = 0, count = 0;
    for (let y = c.y + q; y < c.y + c.size - q; y++) {
      for (let x = c.x + q; x < c.x + c.size - q; x++) {
        const o = (y * width + x) * 4;
        sum += 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
        count++;
      }
    }
    const luma = count ? sum / count : 128;
    if (luma > 160) n = n * 2 + 1;
    else if (luma < 96) n = n * 2;
    else return null;
  }
  return n;
}

/** Mean absolute difference of the R, G and B values (0..255); NaN when the sizes differ. */
export function meanAbsDiff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length || a.length % 4 !== 0) return NaN;
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) {
    sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
  }
  return a.length ? sum / ((a.length / 4) * 3) : 0;
}

/**
 * The true frame at media time t: the greatest presentation time <= t + 1e-6 (before the first frame the first
 * frame; -1 for no frames). A plain scan written independently of the fast path's lookup, so the check does not
 * reuse the rule it checks. `pts` sorted ascending.
 */
export function trueFrame(pts: readonly number[], t: number): number {
  if (pts.length === 0) return -1;
  let i = 0;
  while (i + 1 < pts.length && pts[i + 1] <= t + 1e-6) i++;
  return i;
}

/** Whether t lies within half a track tick (plus a microsecond) of a keyframe's presentation time. */
export function nearKeyframe(keyPts: readonly number[], t: number, halfTick: number): boolean {
  return keyPts.some((k) => Math.abs(k - t) <= halfTick + 1e-6);
}

/**
 * Whether t lies within a microsecond of the start of its true frame. There the seek path can show the previous
 * frame: the element's time is truncated to microseconds while the frame's timestamp is rounded.
 */
export function onFrameStart(pts: readonly number[], t: number): boolean {
  const i = trueFrame(pts, t);
  return i >= 0 && Math.abs(pts[i] - t) <= 1e-6;
}

/**
 * Identifies a picture by its distance to reference pictures: the closest one, preferring `preferred` when it is
 * within `tie` of the closest (identical-looking neighbours), null when even the closest is over `maxMad`.
 */
export function matchFrame(cands: readonly { idx: number; mad: number }[], preferred: number, tie = 0.25, maxMad = 6): number | null {
  if (cands.length === 0) return null;
  let best = cands[0];
  for (const c of cands) if (c.mad < best.mad) best = c;
  if (!(best.mad <= maxMad)) return null;
  const pref = cands.find((c) => c.idx === preferred);
  return pref && pref.mad <= best.mad + tie ? pref.idx : best.idx;
}

export interface HeapTrend { start: number; peak: number; end: number; firstMean: number; lastMean: number }

/** Start, peak and end of a series of heap samples and the mean of its first and last tenth; null when empty. */
export function heapTrend(samples: readonly number[]): HeapTrend | null {
  if (samples.length === 0) return null;
  const n = Math.max(1, Math.floor(samples.length / 10));
  const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return {
    start: samples[0], peak: Math.max(...samples), end: samples[samples.length - 1],
    firstMean: mean(samples.slice(0, n)), lastMean: mean(samples.slice(-n)),
  };
}

/**
 * One export frame: per layer the true source frame, the frames the seek and fast paths showed (null when the
 * picture could not be identified), whether the layer's media time is within half a tick of a keyframe or on the
 * start of its true frame, and the picture difference of the two rendered frames.
 */
export interface CompareRow {
  frame: number; t: number;
  trueIdx: number[]; seekIdx: (number | null)[]; fastIdx: (number | null)[]; nearKey: boolean[]; onBoundary: boolean[];
  mad: number;
}
export interface CompareSummary {
  frames: number; layers: number; crossfades: number;
  /** Hard criterion: rows where the fast path did not show the true frame, or could not be identified. */
  fastWrong: number; fastUnreadable: number; pass: boolean;
  /** Informational: rows where the seek and fast paths chose different frames, split by the keyframe rule. */
  differentFrame: number; seekDiffExplained: number; seekDiffBoundary: number; seekDiffUnexplained: number;
  unreadable: number; pictureDiffers: number; meanMad: number; maxMad: number;
  firstDiffs: CompareRow[]; firstFastWrong: CompareRow[];
}

const differs = (a: readonly (number | null)[], b: readonly (number | null)[]) =>
  a.length !== b.length || a.some((x, k) => x !== null && b[k] !== null && x !== b[k]);

/**
 * Pass when the fast path showed the true frame on every layer. Seek-path differences are counted; one is
 * explained when every differing layer is exactly one frame off and within half a tick of a keyframe (the seek
 * path rounds its time to the track timescale and can land on the keyframe). Otherwise one is a boundary case when
 * every differing layer shows the previous frame and its media time is on the start of the true frame.
 */
export function summarizeRows(rows: readonly CompareRow[], madLimit = 6): CompareSummary {
  let differentFrame = 0, unreadable = 0, pictureDiffers = 0, sum = 0, max = 0;
  let fastWrong = 0, fastUnreadable = 0, explained = 0, boundary = 0, layers = 0, crossfades = 0;
  const firstDiffs: CompareRow[] = [];
  const firstFastWrong: CompareRow[] = [];
  for (const r of rows) {
    layers += r.trueIdx.length;
    if (r.trueIdx.length > 1) crossfades++;
    sum += r.mad;
    if (r.mad > max) max = r.mad;
    if (r.mad > madLimit) pictureDiffers++;
    if (differs(r.fastIdx, r.trueIdx)) { fastWrong++; if (firstFastWrong.length < 10) firstFastWrong.push(r); }
    if (r.fastIdx.some((x) => x === null)) fastUnreadable++;
    if (differs(r.seekIdx, r.fastIdx)) {
      differentFrame++;
      if (firstDiffs.length < 10) firstDiffs.push(r);
      const ok = r.seekIdx.length === r.fastIdx.length && r.seekIdx.every((s, k) => {
        const f = r.fastIdx[k];
        return s === null || f === null || s === f || (Math.abs(s - f) === 1 && r.nearKey[k] === true);
      });
      const atStart = r.seekIdx.length === r.fastIdx.length && r.seekIdx.every((s, k) => {
        const f = r.fastIdx[k];
        return s === null || f === null || s === f || (s === f - 1 && r.onBoundary[k] === true);
      });
      if (ok) explained++;
      else if (atStart) boundary++;
      continue;
    }
    if ([...r.seekIdx, ...r.fastIdx].some((x) => x === null)) unreadable++;
  }
  return {
    frames: rows.length, layers, crossfades, fastWrong, fastUnreadable, pass: fastWrong === 0 && fastUnreadable === 0,
    differentFrame, seekDiffExplained: explained, seekDiffBoundary: boundary, seekDiffUnexplained: differentFrame - explained - boundary,
    unreadable, pictureDiffers, meanMad: rows.length ? sum / rows.length : 0, maxMad: max, firstDiffs, firstFastWrong,
  };
}

export interface ScenarioResult { name: string; checked: boolean; wrong: number; unidentified: number }
export interface Verdict { kind: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; text: string }

/**
 * PASS only when every scenario was checked on the fast path with nothing wrong and nothing unidentified. A wrong or
 * unidentified fast frame is a FAIL. Scenarios that fell back to the seek path were not checked: INCONCLUSIVE.
 */
export function overallVerdict(results: readonly ScenarioResult[]): Verdict {
  const bad = results.filter((r) => r.checked && (r.wrong > 0 || r.unidentified > 0));
  if (bad.length) return { kind: 'FAIL', text: `OVERALL: FAIL (${bad.length} scenario${bad.length === 1 ? '' : 's'}: ${bad.map((r) => r.name).join(', ')})` };
  const skipped = results.filter((r) => !r.checked);
  if (skipped.length || !results.length) {
    return { kind: 'INCONCLUSIVE', text: `OVERALL: INCONCLUSIVE (${skipped.length} scenario${skipped.length === 1 ? '' : 's'} not checked: ${skipped.map((r) => r.name).join(', ') || 'none ran'})` };
  }
  return { kind: 'PASS', text: 'OVERALL: PASS (the fast path showed the true frame in every scenario)' };
}
