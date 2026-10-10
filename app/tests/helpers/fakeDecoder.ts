import type { DecodeDeps, DecoderLike, FrameLike } from '../../src/media/frameCache';
import { orderSamples, ptsUs, type Mp4Index } from '../../src/media/fastDecode';

export interface FrameLog { open: number; created: number }

export class FakeFrame implements FrameLike {
  closed = false;
  readonly displayWidth?: number;
  readonly displayHeight?: number;
  constructor(readonly timestamp: number, private readonly log: FrameLog, display?: readonly [number, number]) {
    log.open++; log.created++;
    if (display) [this.displayWidth, this.displayHeight] = display;
  }
  close(): void { if (!this.closed) { this.closed = true; this.log.open--; } }
}

export interface FakeOptions {
  /** Frames held back for reordering before output (like a decoder with B-frames). */
  reorder?: number;
  /** Never outputs anything and never finishes a flush. */
  silent?: boolean;
  /** Reports a decoder error when the chunk with this timestamp is decoded. */
  failOnTs?: number;
  /** Chunks wait in a queue (decodeQueueSize, 'dequeue' events) and are processed one per timer tick. */
  queued?: boolean;
  /** Outputs are delivered this many ms after the decoder releases them (a real decoder is not synchronous). */
  latency?: number;
  /** Every output released until the timer fires is delivered in one timer callback (latency ms, default 1). */
  burst?: boolean;
  /** Frames report this display size (displayWidth, displayHeight); default none. */
  display?: readonly [number, number];
}

/** A VideoDecoder stand-in: outputs in presentation order on a microtask, honours reset/flush/close like WebCodecs. */
export class FakeDecoder implements DecoderLike {
  state: 'unconfigured' | 'configured' | 'closed' = 'unconfigured';
  decodeQueueSize = 0;
  declare ondequeue?: null;
  /** Chunk timestamps in the order decode() accepted them (across resets). */
  readonly fed: number[] = [];
  resets = 0;
  maxQueueSeen = 0;
  private held: number[] = [];
  private pending: { timestamp: number; type: string }[] = [];
  private ticking = false;
  private gen = 0;
  private needKey = true;
  private readonly listeners = new Set<() => void>();
  private readonly flushes = new Set<(e: unknown) => void>();
  private burstTs: { ts: number; g: number }[] = [];
  constructor(private readonly output: (f: FrameLike) => void, private readonly error: (e: unknown) => void, private readonly log: FrameLog, private readonly o: FakeOptions) {
    if (o.queued) this.ondequeue = null;
  }
  configure(): void { this.state = 'configured'; this.needKey = true; }
  decode(chunk: EncodedVideoChunk): void {
    if (this.state !== 'configured') throw new Error(`decode in state ${this.state}`);
    const c = chunk as unknown as { timestamp: number; type: string };
    if (this.needKey && c.type !== 'key') throw new Error('key frame required');
    this.needKey = false;
    if (this.o.queued) {
      this.pending.push(c);
      this.decodeQueueSize = this.pending.length;
      this.maxQueueSeen = Math.max(this.maxQueueSeen, this.decodeQueueSize);
      this.tick();
      return;
    }
    this.accept(c.timestamp);
    const g = this.gen;
    queueMicrotask(() => { if (g === this.gen) for (const fn of [...this.listeners]) fn(); });
  }
  private tick(): void {
    if (this.ticking) return;
    this.ticking = true;
    const g = this.gen;
    setTimeout(() => {
      this.ticking = false;
      if (g !== this.gen) return;
      const c = this.pending.shift();
      this.decodeQueueSize = this.pending.length;
      if (c) this.accept(c.timestamp);
      for (const fn of [...this.listeners]) fn();
      if (this.pending.length) this.tick();
    }, 0);
  }
  private accept(ts: number): void {
    this.fed.push(ts);
    if (this.o.failOnTs !== undefined && ts === this.o.failOnTs) {
      const g = this.gen;
      queueMicrotask(() => { if (g === this.gen) { this.state = 'closed'; this.error(new Error('fake decode error')); } });
      return;
    }
    if (this.o.silent) return;
    this.held.push(ts);
    this.held.sort((a, b) => a - b);
    while (this.held.length > (this.o.reorder ?? 0)) this.emit(this.held.shift()!);
  }
  private emit(ts: number): void {
    const g = this.gen;
    if (this.o.burst) {
      this.burstTs.push({ ts, g });
      if (this.burstTs.length > 1) return;
      setTimeout(() => {
        const all = this.burstTs;
        this.burstTs = [];
        for (const b of all) if (b.g === this.gen && this.state === 'configured') this.output(new FakeFrame(b.ts, this.log, this.o.display));
      }, this.o.latency ?? 1);
      return;
    }
    const deliver = () => { if (g === this.gen && this.state === 'configured') this.output(new FakeFrame(ts, this.log, this.o.display)); };
    if (this.o.latency) setTimeout(deliver, this.o.latency);
    else queueMicrotask(deliver);
  }
  /** Like WebCodecs: reset() and close() reject a pending flush with an AbortError. */
  flush(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.flushes.add(reject);
      const g = this.gen;
      void this.drain().then(() => {
        if (!this.flushes.delete(reject)) return;
        if (g === this.gen) resolve();
        else reject(new DOMException('flush aborted', 'AbortError'));
      });
    });
  }
  private async drain(): Promise<void> {
    if (this.o.silent) return new Promise<void>(() => undefined);
    while (this.pending.length) await new Promise((r) => setTimeout(r, 1));
    while (this.held.length) this.emit(this.held.shift()!);
    this.needKey = true;
    if (this.o.latency || this.o.burst) await new Promise((r) => setTimeout(r, (this.o.latency ?? 1) + 1));
    await Promise.resolve();
    await Promise.resolve();
  }
  private abortFlushes(): void {
    const pending = [...this.flushes];
    this.flushes.clear();
    for (const reject of pending) reject(new DOMException('flush aborted', 'AbortError'));
  }
  reset(): void { this.gen++; this.held = []; this.pending = []; this.decodeQueueSize = 0; this.resets++; this.state = 'unconfigured'; this.abortFlushes(); }
  close(): void { this.gen++; this.held = []; this.pending = []; this.decodeQueueSize = 0; this.state = 'closed'; this.abortFlushes(); }
  addEventListener(_type: 'dequeue', fn: () => void): void { this.listeners.add(fn); }
  removeEventListener(_type: 'dequeue', fn: () => void): void { this.listeners.delete(fn); }
}

export function fakeEnv(o: FakeOptions = {}) {
  const log: FrameLog = { open: 0, created: 0 };
  const decoders: FakeDecoder[] = [];
  const deps: DecodeDeps = {
    makeDecoder: (output, error) => { const d = new FakeDecoder(output, error, log, o); decoders.push(d); return d; },
    makeChunk: (s, _data) => ({ type: s.key ? 'key' : 'delta', timestamp: ptsUs(s) }) as unknown as EncodedVideoChunk,
    readBytes: async (_offset, size) => new Uint8Array(size),
    now: () => Date.now(),
  };
  return { log, decoders, deps };
}

/** An index whose decode position d holds presentation frame order[d]; `keys` are presentation frames. */
export function indexFrom(order: number[], keys: number[], fps = 30): Mp4Index {
  const { samples, decodeOrder } = orderSamples(order.map((k, d) => ({ pts: k / fps, dts: d / fps, duration: 1 / fps, offset: d * 100, size: 100, key: keys.includes(k) })));
  return {
    codec: 'avc1.640028', codedWidth: 640, codedHeight: 360, displayWidth: 640, displayHeight: 360,
    rotated: false, fragmented: false, editListOk: true, description: new Uint8Array([1, 100, 0, 40, 255, 225, 0]),
    samples, decodeOrder,
  };
}

export function linearIndex(n: number, keyEvery: number, fps = 30): Mp4Index {
  const all = Array.from({ length: n }, (_, i) => i);
  return indexFrom(all, all.filter((i) => i % keyEvery === 0), fps);
}
