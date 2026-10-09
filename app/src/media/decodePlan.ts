import type { Mp4Index } from './fastDecode';

/** Per loop slot: at most this many decoded frames held, and at most this many bytes of them (w x h x 1.5 each). */
export const MAX_WINDOW_FRAMES = 48;
export const MAX_WINDOW_BYTES = 128 * 1024 * 1024;
export const MIN_WINDOW_FRAMES = 4;
/** Reverse playback decodes blocks of about this length (or the window, whichever is smaller). */
export const REVERSE_BLOCK_S = 2;
/** A forward request at most this many decode positions past the feed point keeps decoding instead of jumping. */
export const FORWARD_REACH = 8;
/** Forward decoding stays this many decode positions ahead of the request. */
export const LOOKAHEAD = 8;

export interface WindowLimits { maxFrames: number }

export function windowLimits(width: number, height: number): WindowLimits {
  const frameBytes = Math.max(1, width * height * 1.5);
  return { maxFrames: Math.max(MIN_WINDOW_FRAMES, Math.min(MAX_WINDOW_FRAMES, Math.floor(MAX_WINDOW_BYTES / frameBytes))) };
}

export type IndexOrder = Pick<Mp4Index, 'samples' | 'decodeOrder'>;

/** The decode position of the last keyframe at or before decode position d (0 when there is none). */
export function keyframeAtOrBefore(ix: IndexOrder, d: number): number {
  for (let p = Math.min(d, ix.decodeOrder.length - 1); p >= 0; p--) {
    if (ix.samples[ix.decodeOrder[p]].key) return p;
  }
  return 0;
}

export interface SlotState {
  cached: ReadonlySet<number>;
  inFlight: ReadonlySet<number>;
  /** The next decode position to feed; null when the decoder needs a keyframe (new, reset or flushed). */
  next: number | null;
  lastTarget: number | null;
  /** Whether the slot is playing backwards: the last request was a reverse step (see movesBackwards). */
  reversing: boolean;
}

/**
 * Whether a request for `target` is a reverse step: it moves back from the last target by 1 to maxFrames frames
 * (export fps > source fps can repeat a frame: a repeat keeps the current direction). A backwards move of more than
 * maxFrames frames (a loop restart or a wrap) is not a reverse step: it is planned like a forward request (a jump).
 * The caller stores the result as `reversing` together with `lastTarget = target` after each request.
 */
export function movesBackwards(st: Pick<SlotState, 'lastTarget' | 'reversing'>, target: number, maxFrames: number): boolean {
  if (st.lastTarget === null) return false;
  const step = st.lastTarget - target;
  if (step === 0) return st.reversing;
  return step > 0 && step <= maxFrames;
}

export type Plan =
  | { kind: 'hit'; keepFrom: number; keepTo: number }
  | { kind: 'forward'; keepFrom: number; keepTo: number; feedTo: number }
  | { kind: 'jump'; from: number; keepFrom: number; keepTo: number; feedTo: number }
  | { kind: 'reverse'; from: number; keepFrom: number; keepTo: number; feedTo: number };

/** What one slot must do to show presentation frame `target`. See the rules in the plan (Task 3). */
export function planRequest(ix: IndexOrder, st: SlotState, target: number, limits: WindowLimits): Plan {
  const last = ix.samples.length - 1;
  const backwards = movesBackwards(st, target, limits.maxFrames);
  const keepFrom = target;
  const keepTo = Math.min(last, target + limits.maxFrames - 1);
  if (st.cached.has(target)) {
    return backwards ? { kind: 'hit', keepFrom: Math.max(0, target - limits.maxFrames + 1), keepTo: target } : { kind: 'hit', keepFrom, keepTo };
  }
  if (backwards) {
    const minPts = ix.samples[target].pts - REVERSE_BLOCK_S;
    let from = target;
    while (from > 0 && target - from + 1 < limits.maxFrames && ix.samples[from - 1].pts >= minPts - 1e-9) from--;
    let dMin = Infinity, dMax = -Infinity;
    for (let i = from; i <= target; i++) {
      const p = ix.samples[i].decode;
      if (p < dMin) dMin = p;
      if (p > dMax) dMax = p;
    }
    return { kind: 'reverse', from: keyframeAtOrBefore(ix, dMin), keepFrom: from, keepTo: target, feedTo: dMax };
  }
  const d = ix.samples[target].decode;
  const feedTo = Math.min(last, d + LOOKAHEAD);
  if (st.inFlight.has(target)) return { kind: 'forward', keepFrom, keepTo, feedTo };
  if (st.next !== null && d >= st.next && (keyframeAtOrBefore(ix, d) <= st.next || d - st.next <= FORWARD_REACH)) {
    return { kind: 'forward', keepFrom, keepTo, feedTo };
  }
  return { kind: 'jump', from: keyframeAtOrBefore(ix, d), keepFrom, keepTo, feedTo };
}

/** Cached frames to close: outside [keepFrom, keepTo], then the farthest from the target while more than maxFrames remain. */
export function evictions(cached: Iterable<number>, keepFrom: number, keepTo: number, target: number, maxFrames: number): number[] {
  const out: number[] = [];
  const kept: number[] = [];
  for (const i of cached) (i < keepFrom || i > keepTo ? out : kept).push(i);
  kept.sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || a - b);
  out.push(...kept.slice(maxFrames));
  return out.sort((a, b) => a - b);
}

/** Whether a decoded frame is kept: not already held, inside the keep range, and the window not full. */
export function keepOutput(idx: number, keepFrom: number, keepTo: number, cachedCount: number, alreadyCached: boolean, maxFrames: number): boolean {
  return !alreadyCached && idx >= keepFrom && idx <= keepTo && cachedCount < maxFrames;
}
