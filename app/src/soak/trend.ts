export interface FrameSample { frame: number; t: number } // t = performance.now() in ms when frame `frame` finished
export interface TrendSummary {
  buckets: { fromPct: number; toPct: number; msPerFrame: number }[];
  firstMs: number; lastMs: number; ratio: number; // ratio = lastMs / firstMs
}

/** Sorted samples with one entry per frame number (the latest time wins). */
function clean(samples: FrameSample[]): FrameSample[] {
  const byFrame = new Map<number, number>();
  for (const s of samples) if (Number.isFinite(s.frame) && Number.isFinite(s.t)) byFrame.set(s.frame, s.t);
  return [...byFrame.entries()].sort((a, b) => a[0] - b[0]).map(([frame, t]) => ({ frame, t }));
}

/** Finish time at (fractional) frame f, interpolated between samples and extrapolated past either end. */
function timeAt(s: FrameSample[], f: number): number {
  let i = 1;
  while (i < s.length - 1 && s[i].frame < f) i++;
  const a = s[i - 1], b = s[i];
  return a.t + ((b.t - a.t) * (f - a.frame)) / (b.frame - a.frame);
}

/**
 * Milliseconds per frame across the render: `bucketCount` equal slices (10 by default), plus the mean of the first
 * and the last 5 % of frames. Samples may be sparse (one per progress callback); times are interpolated between them.
 */
export function trendSummary(samples: FrameSample[], total: number, bucketCount = 10): TrendSummary {
  const s = clean(samples);
  const n = Math.max(1, Math.floor(bucketCount));
  const usable = s.length >= 2;
  const frames = total > 0 ? total : (s.length ? s[s.length - 1].frame : 0);
  const rate = (from: number, to: number): number => {
    if (!usable || !(to > from)) return 0;
    const v = (timeAt(s, to) - timeAt(s, from)) / (to - from);
    return Number.isFinite(v) ? v : 0;
  };
  const buckets = Array.from({ length: n }, (_, k) => {
    const fromPct = (100 * k) / n, toPct = (100 * (k + 1)) / n;
    return { fromPct, toPct, msPerFrame: rate((frames * fromPct) / 100, (frames * toPct) / 100) };
  });
  const edge = frames * 0.05;
  const firstMs = rate(0, edge);
  const lastMs = rate(frames - edge, frames);
  return { buckets, firstMs, lastMs, ratio: firstMs > 0 ? lastMs / firstMs : 0 };
}
