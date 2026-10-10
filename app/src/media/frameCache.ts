import { evictions, keepOutput, LOOKAHEAD, MAX_WINDOW_BYTES, movesBackwards, planRequest, type WindowLimits } from './decodePlan';
import { ptsUs, type IndexedSample, type Mp4Index } from './fastDecode';

/** The part of a VideoFrame the cache and the export need (fakes in tests). */
export interface FrameLike { readonly timestamp: number; readonly displayWidth?: number; readonly displayHeight?: number; close(): void }

/** The part of a VideoDecoder the cache needs (fakes in tests). */
export interface DecoderLike {
  readonly state: string;
  readonly decodeQueueSize: number;
  configure(config: VideoDecoderConfig): void;
  decode(chunk: EncodedVideoChunk): void;
  flush(): Promise<void>;
  reset(): void;
  close(): void;
  addEventListener(type: 'dequeue', fn: () => void): void;
  removeEventListener(type: 'dequeue', fn: () => void): void;
}

/** Everything browser-specific, injected so node tests can run the real cache logic. */
export interface DecodeDeps {
  makeDecoder(output: (f: FrameLike) => void, error: (e: unknown) => void): DecoderLike;
  makeChunk(s: IndexedSample, data: Uint8Array): EncodedVideoChunk;
  readBytes(offset: number, size: number): Promise<Uint8Array>;
  now(): number;
}

export interface SlotOptions { maxQueue?: number; stallMs?: number; pollMs?: number }

export const MAX_DECODE_QUEUE = 8;
export const STALL_MS = 5000;
export const POLL_MS = 250;
/** A pump wait longer than this many poll intervals overslept (timer throttling) and does not count toward a stall. */
export const OVERSLEEP_POLLS = 4;
/** Forward pumping may feed this far past feedTo while a decoder holds frames back for reordering. */
export const REORDER_SLACK = 16;
/**
 * Forward play widens the window by a reorder allowance: a decoder holding R frames back only outputs frame t once
 * frame t + R is fed, so with a window of maxFrames it starves (one chunk per poll) when R > maxFrames - 1. The
 * allowance starts here, grows by what a starved decoder shows (a poll without output), and is capped so the whole
 * forward window stays within MAX_WINDOW_BYTES (frame bytes = coded width x height x 1.5), but never below
 * MIN_REORDER_ALLOWANCE, and never above REORDER_SLACK. A slot therefore holds at most
 * max(floor(MAX_WINDOW_BYTES / frameBytes), maxFrames + MIN_REORDER_ALLOWANCE) frames, and at most
 * maxFrames + REORDER_SLACK (forward; reverse blocks hold maxFrames). 4K: 10 + 3 = 13 frames (162 MB); 1080p:
 * 43 + 3 = 46 frames (143 MB); 640x360: 48 + 16 = 64 frames (22 MB).
 */
export const REORDER_ALLOWANCE = 4;
/** The smallest allowance: keeps a decoder holding 12 frames back at decode speed in a 10-frame (4K) window. */
export const MIN_REORDER_ALLOWANCE = 3;

export class DecodeStallError extends Error {
  constructor() { super('decoder stalled'); this.name = 'DecodeStallError'; }
}

const asError = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));

/**
 * One decoder for one loop slot of one clip, with a window of decoded frames keyed by presentation index.
 * Forward requests keep decoding ahead; jumps restart at the keyframe before the target; backward requests decode
 * a block ending at the target, flush it and serve it backwards. Frames that leave the window are closed at once.
 * Any failure is sticky and releases every frame and the decoder.
 */
export class SlotDecoder {
  readonly stats = { fed: 0, resets: 0, flushes: 0 };
  private dec: DecoderLike | null = null;
  private readonly cache = new Map<number, FrameLike>();
  /** Fed to the decoder and not output yet (presentation indexes). */
  private readonly inFlight = new Set<number>();
  private readonly usToIdx = new Map<number, number>();
  private next: number | null = null;
  private lastTarget: number | null = null;
  private reversing = false;
  private keepFrom = 0;
  private keepTo = -1;
  /** The plan's keepTo before the forward widening. */
  private planKeepTo = -1;
  /** Frames this request may hold: maxFrames, plus the reorder allowance when not playing backwards. */
  private maxHeld: number;
  /** The forward window widening (see REORDER_ALLOWANCE); learned per slot. */
  private allowance: number;
  /** The largest allowance the byte budget permits (see REORDER_ALLOWANCE). */
  private readonly maxAllowance: number;
  private widen = false;
  /** After a restart: the timestamp the first output must have (the keyframe's); null once checked. */
  private expectFirstUs: number | null = null;
  private failure: Error | null = null;
  private closed = false;
  private busy = false;
  private lastProgress = 0;
  private progressMark = 0;
  private wake: (() => void) | null = null;
  private readonly maxQueue: number;
  private readonly stallMs: number;
  private readonly pollMs: number;

  constructor(
    private readonly index: Mp4Index,
    private readonly config: VideoDecoderConfig,
    private readonly limits: WindowLimits,
    private readonly deps: DecodeDeps,
    opts: SlotOptions = {},
  ) {
    this.maxQueue = opts.maxQueue ?? MAX_DECODE_QUEUE;
    this.stallMs = opts.stallMs ?? STALL_MS;
    this.pollMs = opts.pollMs ?? POLL_MS;
    this.maxHeld = limits.maxFrames;
    const budgetFrames = Math.floor(MAX_WINDOW_BYTES / Math.max(1, index.codedWidth * index.codedHeight * 1.5));
    this.maxAllowance = Math.min(REORDER_SLACK, Math.max(MIN_REORDER_ALLOWANCE, budgetFrames - limits.maxFrames));
    this.allowance = Math.min(REORDER_ALLOWANCE, this.maxAllowance);
    index.samples.forEach((s, i) => this.usToIdx.set(ptsUs(s), i));
  }

  /** Frames currently held. */
  get held(): number { return this.cache.size; }

  /** The current forward reorder allowance: forward play holds at most maxFrames + this (within the byte budget). */
  get reorderAllowance(): number { return this.allowance; }

  /**
   * The decoded frame for presentation index `target`.
   * Ownership: the result is the cached frame itself, not a copy. It stays valid only until the next frame() on this
   * slot or close() (either may close it), so the caller draws it before requesting this slot's next frame, or
   * clones it. The caller never closes it. One request at a time per slot: an overlapping call rejects ('slot busy').
   */
  async frame(target: number): Promise<FrameLike> {
    if (this.closed) throw new Error('decoder closed');
    if (this.failure) throw this.failure;
    if (this.busy) throw new Error('slot busy: frame() called before the previous request on this slot finished');
    if (!(Number.isInteger(target) && target >= 0 && target < this.index.samples.length)) throw new Error(`no frame ${target}`);
    this.busy = true;
    try {
      return await this.request(target);
    } catch (e) {
      if (this.closed) throw new Error('decoder closed');
      if (!this.failure) this.failure = asError(e);
      this.release();
      throw this.failure;
    } finally {
      this.busy = false;
    }
  }

  /** Closes every held frame and the decoder. Later requests reject. */
  close(): void {
    this.closed = true;
    this.release();
    this.signal();
  }

  private async request(target: number): Promise<FrameLike> {
    const maxFrames = this.limits.maxFrames;
    const st = { cached: new Set(this.cache.keys()), inFlight: this.inFlight, next: this.next, lastTarget: this.lastTarget, reversing: this.reversing };
    const backwards = movesBackwards(st, target, maxFrames);
    const plan = planRequest(this.index, st, target, this.limits);
    this.reversing = backwards;
    this.lastTarget = target;
    this.keepFrom = plan.keepFrom;
    this.planKeepTo = plan.keepTo;
    this.widen = !backwards;
    this.applyAllowance();
    for (const i of evictions(this.cache.keys(), this.keepFrom, this.keepTo, target, this.maxHeld)) this.drop(i);
    if (plan.kind === 'jump' || plan.kind === 'reverse') this.restart(plan.from);
    if (plan.kind !== 'hit') await this.produce(target, plan.kind === 'reverse', plan.feedTo);
    if (this.closed) throw new Error('decoder closed');
    const f = this.cache.get(target);
    if (!f) throw new Error('frame not produced');
    if (!backwards) await this.topUp(Math.min(this.keepCap(), this.index.samples[target].decode + LOOKAHEAD));
    if (this.closed) throw new Error('decoder closed');
    if (this.failure) throw this.failure;
    return f;
  }

  /** Closes every held frame and the decoder (a later request creates a new decoder unless the slot failed or closed). */
  private release(): void {
    for (const f of this.cache.values()) f.close();
    this.cache.clear();
    this.inFlight.clear();
    const dec = this.dec;
    this.dec = null;
    this.next = null;
    this.expectFirstUs = null;
    if (dec && dec.state !== 'closed') {
      try { dec.close(); } catch { /* already closed */ }
    }
  }

  private decoder(): DecoderLike {
    if (!this.dec) {
      this.dec = this.deps.makeDecoder((f) => this.onOutput(f), (e) => this.onError(e));
      this.dec.configure(this.config);
      this.next = null;
    }
    return this.dec;
  }

  private restart(from: number): void {
    const fresh = this.dec === null;
    const dec = this.decoder();
    if (!fresh) {
      dec.reset();
      dec.configure(this.config);
      this.stats.resets++;
    }
    this.inFlight.clear();
    this.next = from;
    this.expectFirstUs = ptsUs(this.index.samples[this.index.decodeOrder[from]]);
  }

  /**
   * The last decode position worth feeding for the keep range: the greatest decode position of a frame in it.
   * Anything fed later would come out after the range and be closed on arrival.
   */
  private keepCap(): number {
    let cap = -1;
    for (let i = this.keepFrom; i <= this.keepTo; i++) cap = Math.max(cap, this.index.samples[i].decode);
    return cap;
  }

  /** The keep range end and frame budget for this request: forward requests are widened by the allowance. */
  private applyAllowance(): void {
    const extra = this.widen ? this.allowance : 0;
    this.keepTo = Math.min(this.index.samples.length - 1, this.planKeepTo + extra);
    this.maxHeld = this.limits.maxFrames + extra;
  }

  /**
   * A forward pump that is starved (a poll without output while it cannot feed) has met a decoder holding more
   * frames back than the window allows: widen by at least one, or to what it holds (inFlight) beyond the window.
   * Returns false when the allowance is already at its byte-budget cap (maxAllowance).
   */
  private growAllowance(): boolean {
    if (!this.widen || this.allowance >= this.maxAllowance) return false;
    const need = this.inFlight.size - this.limits.maxFrames + 2;
    this.allowance = Math.min(this.maxAllowance, Math.max(this.allowance + 1, need));
    this.applyAllowance();
    return true;
  }

  /** Whether one more frame fits: held frames plus fed frames still to come out inside the keep range. */
  private room(): boolean {
    let pending = 0;
    for (const i of this.inFlight) if (i >= this.keepFrom && i <= this.keepTo && !this.cache.has(i)) pending++;
    return this.cache.size + pending < this.maxHeld;
  }

  private drop(i: number): void {
    this.cache.get(i)?.close();
    this.cache.delete(i);
  }

  private onOutput(f: FrameLike): void {
    this.progressMark++;
    this.lastProgress = this.deps.now();
    if (this.closed || this.failure) { f.close(); this.signal(); return; }
    const idx = this.usToIdx.get(f.timestamp);
    if (idx !== undefined) this.inFlight.delete(idx);
    if (this.expectFirstUs !== null) {
      const expected = this.expectFirstUs;
      this.expectFirstUs = null;
      if (f.timestamp !== expected) {
        // An open-GOP file marks a non-IDR I-frame as sync: its leading pictures need the previous GOP.
        f.close();
        this.failure = new Error(`open GOP: decoding from the keyframe at ${expected} us gave ${f.timestamp} us first`);
        this.signal();
        return;
      }
    }
    if (idx === undefined || !keepOutput(idx, this.keepFrom, this.keepTo, this.cache.size, this.cache.has(idx), this.maxHeld)) f.close();
    else this.cache.set(idx, f);
    this.signal();
  }

  private onError(e: unknown): void {
    if (!this.failure) this.failure = asError(e);
    this.signal();
  }

  private signal(): void {
    const w = this.wake;
    this.wake = null;
    w?.();
  }

  private waitProgress(): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.wake = null; resolve(); }, this.pollMs);
      this.wake = () => { clearTimeout(timer); resolve(); };
    });
  }

  /**
   * Runs one pump wait. A wait that overslept far past its poll interval (a throttled hidden tab can delay a timer by
   * a minute) restarts the stall clock: the decoder had no chance to be watched, so the gap is not a stall. A stuck
   * decoder still fails after stallMs of polls that ran on time.
   */
  private async timed(wait: Promise<void>): Promise<void> {
    const before = this.deps.now();
    await wait;
    const now = this.deps.now();
    if (now - before > OVERSLEEP_POLLS * this.pollMs) this.lastProgress = now;
  }

  /** One wait for the decoder's 'dequeue' event (or pollMs); the caller re-checks the queue and the stall clock. */
  private waitDequeue(dec: DecoderLike): Promise<void> {
    return new Promise((resolve) => {
      const done = () => { clearTimeout(timer); dec.removeEventListener('dequeue', done); resolve(); };
      const timer = setTimeout(done, this.pollMs);
      dec.addEventListener('dequeue', done);
    });
  }

  private async feed(pos: number): Promise<void> {
    const idx = this.index.decodeOrder[pos];
    const s = this.index.samples[idx];
    const dec = this.dec;
    let data: Uint8Array;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      data = await Promise.race([
        this.deps.readBytes(s.offset, s.size),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`file read timed out after ${this.stallMs} ms`)), this.stallMs); }),
      ]);
    } catch (e) {
      if (!this.failure && !this.closed) this.failure = asError(e);
      return;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
    if (this.closed || this.failure || this.next !== pos || !this.dec || this.dec !== dec) return; // reset, failed or closed while reading
    this.inFlight.add(idx);
    this.next = pos + 1;
    this.stats.fed++;
    try {
      this.dec.decode(this.deps.makeChunk(s, data));
    } catch (e) {
      this.inFlight.delete(idx);
      if (!this.failure) this.failure = asError(e);
    }
  }

  /** Drains the decoder: every frame it holds comes out. Afterwards it needs a keyframe (next = null). */
  private async flush(dec: DecoderLike): Promise<void> {
    this.stats.flushes++;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        dec.flush(),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new DecodeStallError()), this.stallMs); }),
      ]);
    } catch (e) {
      if (this.closed) throw new Error('decoder closed');
      if (!this.failure) this.failure = asError(e);
      throw this.failure;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
    this.next = null;
    this.inFlight.clear(); // whatever did not come out of a finished flush never will
  }

  /**
   * Feeds and waits until the target is held. A reverse block feeds the whole block and always flushes, so the
   * frames a decoder holds back for reordering come out; a forward pump flushes at once when it has fed the last
   * sample of the clip and the keep range reaches it, else once after a poll without output when it cannot feed.
   * Forward feeding stops at the keep range's last decode position (keepCap): outputs arrive some time after
   * decode(), and frames fed past the range would be closed on arrival and decoded again later. The forward range
   * is widened by the reorder allowance, so a decoder holding frames back keeps running at decode speed. When it
   * still starves (a poll without output), the allowance grows; once it is at REORDER_SLACK, one chunk per poll is
   * fed past the range, up to REORDER_SLACK past feedTo, while the held window has room.
   */
  private async produce(target: number, block: boolean, feedTo: number): Promise<void> {
    const last = this.index.samples.length - 1;
    const limit = block ? feedTo : Math.min(last, feedTo + REORDER_SLACK);
    let flushed = false;
    let starved = false;
    this.lastProgress = this.deps.now();
    while (block ? !flushed : !this.cache.has(target)) {
      if (this.closed) throw new Error('decoder closed');
      if (this.failure) throw this.failure;
      if (this.deps.now() - this.lastProgress > this.stallMs) throw new DecodeStallError();
      const dec = this.decoder();
      // Held frames plus in-range frames still to come out fill the window (outputs arrive after decode()); the
      // keep range (<= maxHeld wide) contains the target. Outputs outside the range are closed on arrival.
      const cap = block ? limit : this.keepCap();
      const feedable = this.next !== null && this.next <= limit;
      const held = this.cache.size < this.maxHeld;
      const normal = feedable && this.next! <= cap && this.room();
      if (normal || (feedable && starved && held)) {
        if (dec.decodeQueueSize > this.maxQueue) { await this.timed(this.waitDequeue(dec)); continue; }
        if (!normal) starved = false;
        await this.feed(this.next!);
        continue;
      }
      const allFed = this.next === null || this.next > limit;
      // Fed through the clip's last sample: the frames held for reordering only come out with a flush. Flush at once
      // when the keep range reaches the end (nothing a flush releases is lost); otherwise outputs may still be on
      // their way, so the poll below runs first and flushes if none arrives.
      const atEnd = this.next !== null && this.next > last && this.keepTo >= last;
      if (!flushed && (block || atEnd)) {
        flushed = true;
        await this.flush(dec);
        continue;
      }
      if (this.inFlight.size === 0 && allFed) throw new Error('frame not produced');
      const mark = this.progressMark;
      await this.timed(this.waitProgress());
      if (this.progressMark !== mark) continue;
      if (feedable && held && !block) {
        if (!this.growAllowance()) starved = true;
        continue;
      }
      if (!flushed && (allFed || !held)) {
        flushed = true;
        await this.flush(dec);
      }
    }
    if (this.closed) throw new Error('decoder closed');
    if (this.failure) throw this.failure;
  }

  private async topUp(feedTo: number): Promise<void> {
    const dec = this.dec;
    if (!dec) return;
    while (!this.closed && !this.failure && this.dec === dec && this.next !== null && this.next <= feedTo
      && dec.decodeQueueSize <= this.maxQueue && this.room()) {
      await this.feed(this.next);
    }
  }
}
