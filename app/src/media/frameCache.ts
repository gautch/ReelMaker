import { evictions, keepOutput, LOOKAHEAD, movesBackwards, planRequest, type WindowLimits } from './decodePlan';
import { ptsUs, type IndexedSample, type Mp4Index } from './fastDecode';

/** The part of a VideoFrame the cache needs (fakes in tests). */
export interface FrameLike { readonly timestamp: number; close(): void }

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
/** Forward pumping may feed this far past feedTo while a decoder holds frames back for reordering. */
export const REORDER_SLACK = 16;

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
  /** After a restart: the timestamp the first output must have (the keyframe's); null once checked. */
  private expectFirstUs: number | null = null;
  private failure: Error | null = null;
  private closed = false;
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
    index.samples.forEach((s, i) => this.usToIdx.set(ptsUs(s), i));
  }

  /** Frames currently held. */
  get held(): number { return this.cache.size; }

  /** The decoded frame for presentation index `target`. Valid until the next frame() on this slot or close(). */
  async frame(target: number): Promise<FrameLike> {
    if (this.closed) throw new Error('decoder closed');
    if (this.failure) throw this.failure;
    if (!(Number.isInteger(target) && target >= 0 && target < this.index.samples.length)) throw new Error(`no frame ${target}`);
    try {
      return await this.request(target);
    } catch (e) {
      if (this.closed) throw new Error('decoder closed');
      if (!this.failure) this.failure = asError(e);
      this.release();
      throw this.failure;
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
    this.keepTo = plan.keepTo;
    for (const i of evictions(this.cache.keys(), plan.keepFrom, plan.keepTo, target, maxFrames)) this.drop(i);
    if (plan.kind === 'jump' || plan.kind === 'reverse') this.restart(plan.from);
    if (plan.kind !== 'hit') await this.produce(target, plan.kind === 'reverse', plan.feedTo);
    if (this.closed) throw new Error('decoder closed');
    const f = this.cache.get(target);
    if (!f) throw new Error('frame not produced');
    if (!backwards) await this.topUp(Math.min(this.index.samples.length - 1, this.index.samples[target].decode + LOOKAHEAD));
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
    if (idx === undefined || !keepOutput(idx, this.keepFrom, this.keepTo, this.cache.size, this.cache.has(idx), this.limits.maxFrames)) f.close();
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
    try {
      data = await this.deps.readBytes(s.offset, s.size);
    } catch (e) {
      if (!this.failure && !this.closed) this.failure = asError(e);
      return;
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
   * sample of the clip, else once after a poll without output when it cannot feed.
   */
  private async produce(target: number, block: boolean, feedTo: number): Promise<void> {
    const last = this.index.samples.length - 1;
    const limit = block ? feedTo : Math.min(last, feedTo + REORDER_SLACK);
    let flushed = false;
    this.lastProgress = this.deps.now();
    while (block ? !flushed : !this.cache.has(target)) {
      if (this.closed) throw new Error('decoder closed');
      if (this.failure) throw this.failure;
      if (this.deps.now() - this.lastProgress > this.stallMs) throw new DecodeStallError();
      const dec = this.decoder();
      // Only held frames count; the keep range (<= maxFrames wide) contains the target, so a full window holds it.
      const room = this.cache.size < this.limits.maxFrames;
      if (this.next !== null && this.next <= limit && room) {
        if (dec.decodeQueueSize > this.maxQueue) { await this.waitDequeue(dec); continue; }
        await this.feed(this.next);
        continue;
      }
      const allFed = this.next === null || this.next > limit;
      const atEnd = this.next !== null && this.next > last;
      if (!flushed && (block || atEnd)) {
        flushed = true;
        await this.flush(dec);
        continue;
      }
      if (this.inFlight.size === 0 && allFed) throw new Error('frame not produced');
      const mark = this.progressMark;
      await this.waitProgress();
      if (this.progressMark !== mark) continue;
      if (!flushed && (allFed || !room)) {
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
      && dec.decodeQueueSize <= this.maxQueue && this.cache.size < this.limits.maxFrames) {
      await this.feed(this.next);
    }
  }
}
