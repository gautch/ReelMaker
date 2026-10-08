/**
 * The frame rate of a video file, measured once at import so the export can skip seeks that would land on the
 * frame already shown. Best effort: anything uncertain gives null, and null means "always seek".
 */

/** A saved or measured rate when it is a usable number (finite, above 0, at most 1000), else null. */
export function validSourceFps(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 1000 ? v : null;
}

/**
 * From at least 3 consecutive presented media times: the median delta as a rounded rate clamped to 1..240,
 * when every delta is within 20 % of the median; otherwise (too few, non-increasing, uneven) null.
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

type FrameCallback = (now: number, meta: { mediaTime: number }) => void;
type MeasurableVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: FrameCallback) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

export interface MeasureOptions {
  /** Overall limit; the measurement gives null when it runs out. Default 1500 ms. */
  timeoutMs?: number;
  /** Presented frames to collect. Default 6. */
  maxTimes?: number;
  /** Whether the page is visible (requestVideoFrameCallback does not fire in a hidden tab). Default: read from document. */
  visible?: boolean;
}

/**
 * Plays the muted video briefly and reads the media times of the frames it presents through
 * requestVideoFrameCallback. Never takes longer than `timeoutMs` (plus the restore), never throws, and leaves the
 * element paused at its old time with its old muted flag. Null in a hidden page, without the API, or on any failure.
 */
export async function measureSourceFps(video: HTMLVideoElement, opts: MeasureOptions = {}): Promise<number | null> {
  const v = video as MeasurableVideo;
  const visible = opts.visible ?? (typeof document !== 'undefined' && document.visibilityState === 'visible');
  if (!visible || typeof v.requestVideoFrameCallback !== 'function') return null;
  const timeoutMs = opts.timeoutMs ?? 1500;
  const maxTimes = opts.maxTimes ?? 6;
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
    return times.length >= maxTimes ? sourceFpsFromMediaTimes(times) : null;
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
