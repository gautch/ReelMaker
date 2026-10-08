/**
 * The frame grid of a video file (an integer rate and the phase of its frame times), measured once at import so
 * the export can skip seeks that would land on the frame already shown.
 *
 * Safety model: a seek to media time T shows the frame whose presentation time is the last one <= T. The export
 * may reuse the shown frame for a later time T2 only when no frame boundary lies between them. The boundaries are
 * predicted as phase + k / fps, which is only trusted when the measured presentation times fit that grid to within
 * GRID_TOL_S for an INTEGER rate (exact-timebase files). Rates such as 29.97 drift off any integer grid by about
 * 0.033 ms per frame and fail the fit after a few frames; millisecond-rounded timestamps (most WebM), variable frame
 * rates and dropped presentations fail it too. Anything that fails is unknown, and unknown means seek every frame.
 * At export a time counts as inside a frame only when it is at least GRID_TOL_S from both predicted boundaries
 * (`safeFrameIndex`), which absorbs the measurement error of the phase. Remaining assumption: a file whose rate
 * changes after the measured stretch (variable rate that is steady for the first frames) is not detected.
 */

/** How far measured frame times may sit from the integer grid, and how far from a predicted boundary a time must be. */
export const GRID_TOL_S = 1e-4;
/** Presented frames the import measurement collects. */
export const GRID_FRAMES = 8;

export interface SourceGrid { fps: number; phase: number }

/** A saved or measured grid when usable: integer fps 1..240 and a finite phase in [0, 1 / fps); else null. */
export function validSourceGrid(fps: unknown, phase: unknown): SourceGrid | null {
  if (typeof fps !== 'number' || !Number.isInteger(fps) || fps < 1 || fps > 240) return null;
  if (typeof phase !== 'number' || !Number.isFinite(phase) || phase < 0 || phase >= 1 / fps) return null;
  return { fps, phase };
}

/**
 * From at least 3 consecutive presented media times: the median delta as a rounded rate clamped to 1..240,
 * when every delta is within 20 % of the median; otherwise (too few, non-increasing, uneven) null.
 * A rough estimate only; `sourceGridFromMediaTimes` decides whether it can be trusted.
 */
export function sourceFpsFromMediaTimes(times: number[]): number | null {
  if (times.length < 3 || !times.every(Number.isFinite)) return null;
  const deltas: number[] = [];
  for (let i = 1; i < times.length; i++) {
    const d = times[i] - times[i - 1];
    if (!(d > 0)) return null;
    deltas.push(d);
  }
  const sorted = [...deltas].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  if (deltas.some((d) => Math.abs(d - median) > 0.2 * median)) return null;
  return Math.min(240, Math.max(1, Math.round(1 / median)));
}

/**
 * The integer frame grid the consecutive presented times sit on: every time within GRID_TOL_S of
 * times[0] + i / fps. Null for fewer than GRID_FRAMES times or anything that does not fit (non-integer rates such
 * as 29.97, millisecond-rounded timestamps, variable rates, dropped frames).
 */
export function sourceGridFromMediaTimes(times: number[]): SourceGrid | null {
  if (times.length < GRID_FRAMES) return null;
  const fps = sourceFpsFromMediaTimes(times);
  if (fps === null || fps >= 240) return null;
  for (let i = 1; i < times.length; i++) {
    if (Math.abs(times[i] - times[0] - i / fps) > GRID_TOL_S) return null;
  }
  const period = 1 / fps;
  let phase = times[0] - Math.floor(times[0] * fps) * period;
  if (phase < 0 || phase >= period) phase = 0; // float edge: times[0] on a multiple of the period
  return validSourceGrid(fps, phase);
}

/**
 * The index of the predicted frame containing media time `t`, or null when `t` is within GRID_TOL_S of a predicted
 * boundary (then the frame shown is not certain and the caller must seek).
 */
export function safeFrameIndex(t: number, grid: SourceGrid): number | null {
  const x = (t - grid.phase) * grid.fps;
  const idx = Math.floor(x);
  const margin = GRID_TOL_S * grid.fps;
  if (!Number.isFinite(x) || x - idx < margin || idx + 1 - x < margin) return null;
  return idx;
}

type FrameCallback = (now: number, meta: { mediaTime: number }) => void;
type MeasurableVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: FrameCallback) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

export interface MeasureOptions {
  /** Overall limit; the measurement gives null when it runs out. Default 1500 ms. */
  timeoutMs?: number;
  /** Presented frames to collect. Default GRID_FRAMES. */
  maxTimes?: number;
  /** Whether the page is visible (requestVideoFrameCallback does not fire in a hidden tab). Default: read from document. */
  visible?: boolean;
}

/**
 * Plays the muted video briefly, reads the media times of the frames it presents through
 * requestVideoFrameCallback and returns their grid (`sourceGridFromMediaTimes`). Never takes longer than `timeoutMs` (plus the restore), never throws, and leaves the
 * element paused at its old time with its old muted flag. Null in a hidden page, without the API, or on any failure.
 */
export async function measureSourceGrid(video: HTMLVideoElement, opts: MeasureOptions = {}): Promise<SourceGrid | null> {
  const v = video as MeasurableVideo;
  const visible = opts.visible ?? (typeof document !== 'undefined' && document.visibilityState === 'visible');
  if (!visible || typeof v.requestVideoFrameCallback !== 'function') return null;
  const timeoutMs = opts.timeoutMs ?? 1500;
  const maxTimes = opts.maxTimes ?? GRID_FRAMES;
  const startTime = v.currentTime;
  const wasMuted = v.muted;
  const times: number[] = [];
  let handle: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    v.muted = true;
    await new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
      const onFrame: FrameCallback = (_now, meta) => {
        handle = undefined;
        times.push(meta.mediaTime);
        if (times.length >= maxTimes) resolve();
        else handle = v.requestVideoFrameCallback!(onFrame);
      };
      handle = v.requestVideoFrameCallback!(onFrame);
      // A refused play ends the measurement at once; a play that never starts is caught by the timeout.
      Promise.resolve(v.play()).catch(() => { times.length = 0; resolve(); });
    });
    return times.length >= maxTimes ? sourceGridFromMediaTimes(times) : null;
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    try {
      if (handle !== undefined) v.cancelVideoFrameCallback?.(handle);
      v.pause();
      v.muted = wasMuted;
      if (v.currentTime !== startTime) v.currentTime = startTime;
    } catch { /* restoring is best effort */ }
  }
}
