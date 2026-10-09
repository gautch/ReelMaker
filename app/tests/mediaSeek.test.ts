import { describe, it, expect, vi, afterEach } from 'vitest';
import { seekTo, VideoSource } from '../src/media/sources';
import type { MediaItem } from '../src/media/mediaTypes';

afterEach(() => { vi.useRealTimers(); });

function fakeVideo(opts: { completeOnAssign: (n: number) => boolean; start?: number }) {
  const listeners = new Map<string, Set<() => void>>();
  let assigns = 0;
  let cur = opts.start ?? 0;
  const fire = (t: string) => [...(listeners.get(t) ?? [])].forEach((f) => f());
  const el = {
    readyState: 4,
    get currentTime() { return cur; },
    set currentTime(v: number) {
      assigns += 1; const n = assigns;
      if (opts.completeOnAssign(n)) { cur = v; queueMicrotask(() => fire('seeked')); }
    },
    addEventListener: (t: string, f: () => void) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(f); },
    removeEventListener: (t: string, f: () => void) => { listeners.get(t)?.delete(f); },
    get assigns() { return assigns; },
  };
  return el as unknown as HTMLVideoElement & { assigns: number };
}

describe('seekTo', () => {
  it('returns at once when already at the time', async () => {
    const el = fakeVideo({ completeOnAssign: () => true, start: 2 });
    await seekTo(el, 2);
    expect(el.assigns).toBe(0);
  });
  it('retries once after a timeout and succeeds', async () => {
    vi.useFakeTimers();
    const el = fakeVideo({ completeOnAssign: (n) => n === 2 });
    const p = seekTo(el, 3, 1000);
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(el.assigns).toBe(2);
  });
  it('fails after the second timeout', async () => {
    vi.useFakeTimers();
    const el = fakeVideo({ completeOnAssign: () => false });
    const p = seekTo(el, 3, 1000);
    const caught = p.then(() => new Error("no error"), (e: Error) => e);
    await vi.advanceTimersByTimeAsync(2000);
    expect((await caught).message).toBe('Video seek failed');
    expect(el.assigns).toBe(2);
  });
});

/** A paused fake element for VideoSource: every currentTime assignment seeks at once and fires 'seeked'. */
function fakeSlot(start = 99) {
  const listeners = new Map<string, Set<() => void>>();
  let cur = start;
  const el = {
    readyState: 4, seeking: false, paused: true, seeks: 0,
    get currentTime() { return cur; },
    set currentTime(v: number) { el.seeks += 1; cur = v; queueMicrotask(() => [...(listeners.get('seeked') ?? [])].forEach((f) => f())); },
    addEventListener: (t: string, f: () => void) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(f); },
    removeEventListener: (t: string, f: () => void) => { listeners.get(t)?.delete(f); },
    pause: () => undefined, play: () => Promise.resolve(), removeAttribute: () => undefined, load: () => undefined,
  };
  return el;
}

const PHASE = 0.005;
const vidItem = (sourceFps?: number | null, sourcePhase: number | undefined = PHASE) => ({ id: 'v', name: 'v.mp4', kind: 'video', file: {} as File, url: 'blob:v', width: 640, height: 360, duration: 100, tags: [], thumb: '', inPoint: 0, outPoint: 100, sourceFps, sourcePhase }) as MediaItem;

function makeSource(sourceFps?: number | null, sourcePhase?: number) {
  const els = [fakeSlot(), fakeSlot()];
  let i = 0;
  const src = new VideoSource(vidItem(sourceFps, sourcePhase), () => els[i++] as unknown as HTMLVideoElement);
  return { src, el: els[0], el1: els[1] };
}
const at = (time: number, slot: 0 | 1 = 0) => [{ time, alpha: 1, slot }];
/** Media time `frac` of the way through 30 fps source frame `k` (phase PHASE). */
const inFrame = (k: number, frac: number) => PHASE + (k + frac) / 30;

describe('VideoSource.frameAt seek skipping', () => {
  it('60 fps export over 30 fps footage with a phase offset seeks once per source frame', async () => {
    const { src, el } = makeSource(30);
    for (let i = 0; i < 60; i++) await src.frameAt(at(i / 60));
    // time 0 lies in frame -1 (before the first boundary); then one seek per source frame
    expect(el.seeks).toBe(31);
  });
  it('phase 0: every 60 fps export time either sits on a frame boundary or follows one, so every frame seeks', async () => {
    const { src, el } = makeSource(30, 0);
    for (let i = 0; i < 60; i++) await src.frameAt(at(i / 60));
    expect(el.seeks).toBe(60);
  });
  it('120 fps over 30 fps at phase 0 skips only clear of the boundaries', async () => {
    const { src, el } = makeSource(30, 0);
    for (let i = 0; i < 120; i++) await src.frameAt(at(i / 120));
    // per source frame: the boundary time seeks (not recorded), the next seeks and records, the last two skip
    expect(el.seeks).toBe(60);
  });
  it('seeks on every frame at 30 over 30, for unknown fps, a non-integer rate or a missing phase', async () => {
    const a = makeSource(30);
    for (let i = 0; i < 30; i++) await a.src.frameAt(at(i / 30));
    expect(a.el.seeks).toBe(30);
    for (const [fps, phase] of [[null, PHASE], [undefined, PHASE], [30000 / 1001, PHASE], [30, undefined], [30, 0.5]] as [number | null | undefined, number | undefined][]) {
      const b = makeSource(fps, phase);
      if (phase === undefined) b.src.setItem({ ...b.src.item, sourcePhase: undefined });
      for (let i = 0; i < 60; i++) await b.src.frameAt(at(i / 60));
      expect(b.el.seeks).toBe(60);
    }
  });
  it('a time close to a predicted boundary always seeks', async () => {
    const { src, el } = makeSource(30);
    await src.frameAt(at(inFrame(30, 0.5)));
    await src.frameAt(at(inFrame(31, 0) - 0.00005));
    expect(el.seeks).toBe(2);
  });
  it('a backwards time across a boundary seeks; inside the frame it does not', async () => {
    const { src, el } = makeSource(30);
    await src.frameAt(at(inFrame(30, 0.75)));
    await src.frameAt(at(inFrame(30, 0.25)));
    expect(el.seeks).toBe(1);
    await src.frameAt(at(inFrame(29, 0.5)));
    expect(el.seeks).toBe(2);
    expect(el.currentTime).toBe(inFrame(29, 0.5));
  });
  it('does not remember a seek that landed away from the target (loose seeked acceptance)', async () => {
    const { src, el } = makeSource(30);
    const real = Object.getOwnPropertyDescriptor(el, 'currentTime')!;
    let off = 0.05;
    Object.defineProperty(el, 'currentTime', { get: real.get, set(v: number) { real.set!.call(el, v + off); } });
    await src.frameAt(at(inFrame(30, 0.25)));
    off = 0;
    await src.frameAt(at(inFrame(30, 0.5)));
    expect(el.seeks).toBe(2);
  });
  it('slots remember their own frame', async () => {
    const { src, el, el1 } = makeSource(30);
    await src.frameAt([{ time: inFrame(30, 0.25), alpha: 1, slot: 0 }, { time: inFrame(0, 0.25), alpha: 0.5, slot: 1 }]);
    await src.frameAt([{ time: inFrame(30, 0.75), alpha: 1, slot: 0 }, { time: inFrame(0, 0.75), alpha: 0.5, slot: 1 }]);
    expect([el.seeks, el1.seeks]).toEqual([1, 1]);
  });
  it('a preview move (syncPreview, prefetch or an outside currentTime change) forces a re-seek', async () => {
    const { src, el } = makeSource(30);
    await src.frameAt(at(inFrame(30, 0.25)));
    src.syncPreview(at(inFrame(30, 0.26)), false);
    const before = el.seeks;
    await src.frameAt(at(inFrame(30, 0.5)));
    expect(el.seeks).toBe(before + 1);
    await src.frameAt(at(inFrame(30, 0.6)));
    expect(el.seeks).toBe(before + 1);
    src.forgetFrames();
    await src.frameAt(at(inFrame(30, 0.7)));
    expect(el.seeks).toBe(before + 2);
    el.currentTime = inFrame(31, 0.5); // moved by something that did not call forgetFrames
    await src.frameAt(at(inFrame(30, 0.8)));
    expect(el.seeks).toBe(before + 4);
  });
  it('never skips while the element is seeking or not ready', async () => {
    const { src, el } = makeSource(30);
    await src.frameAt(at(inFrame(30, 0.25)));
    el.seeking = true;
    await src.frameAt(at(inFrame(30, 0.5)));
    expect(el.seeks).toBe(2);
    el.seeking = false; el.readyState = 1;
    await src.frameAt(at(inFrame(30, 0.75)));
    expect(el.seeks).toBe(3);
  });
  it('dispose clears the memory', async () => {
    const { src, el } = makeSource(30);
    await src.frameAt(at(inFrame(30, 0.25)));
    src.dispose();
    await src.frameAt(at(inFrame(30, 0.5)));
    expect(el.seeks).toBe(2);
  });
  it('a replaced item with a different file, rate or phase clears the memory', async () => {
    const { src, el } = makeSource(30);
    await src.frameAt(at(inFrame(30, 0.2)));
    src.setItem({ ...src.item, tags: ['same file, same grid'] });
    await src.frameAt(at(inFrame(30, 0.3)));
    expect(el.seeks).toBe(1);
    src.setItem({ ...src.item, file: {} as File });
    await src.frameAt(at(inFrame(30, 0.4)));
    expect(el.seeks).toBe(2);
    src.setItem({ ...src.item, sourcePhase: PHASE + 0.001 });
    await src.frameAt(at(inFrame(30, 0.5)));
    expect(el.seeks).toBe(3);
    src.setItem({ ...src.item, sourceFps: 25, sourcePhase: PHASE });
    await src.frameAt(at(inFrame(30, 0.6)));
    expect(el.seeks).toBe(4);
  });
});

/** fakeSlot with requestVideoFrameCallback: callbacks are held until present() is called. */
function rvfcSlot() {
  const el = fakeSlot() as ReturnType<typeof fakeSlot> & {
    requestVideoFrameCallback(cb: () => void): number; cancelVideoFrameCallback(id: number): void;
    present(): void; requests: number; cancels: number;
  };
  const cbs = new Map<number, () => void>();
  let next = 1;
  el.requests = 0; el.cancels = 0;
  el.requestVideoFrameCallback = (cb) => { el.requests += 1; cbs.set(next, cb); return next++; };
  el.cancelVideoFrameCallback = (id) => { el.cancels += 1; cbs.delete(id); };
  el.present = () => { const all = [...cbs.values()]; cbs.clear(); all.forEach((f) => f()); };
  return el;
}
function primeSource() {
  const els = [rvfcSlot(), rvfcSlot()];
  let i = 0;
  const src = new VideoSource(vidItem(null), () => els[i++] as unknown as HTMLVideoElement);
  return { src, el: els[0] };
}
const settled = async (p: Promise<unknown>) => { let done = false; void p.then(() => { done = true; }); for (let k = 0; k < 10; k++) await Promise.resolve(); return done; };

describe('VideoSource.frameAt first presented frame', () => {
  it('the first export seek of an element waits for its first presented frame; later seeks do not', async () => {
    const { src, el } = primeSource();
    const first = src.frameAt(at(1));
    expect(await settled(first)).toBe(false);
    expect(el.requests).toBe(1);
    el.present();
    await first;
    const second = src.frameAt(at(2));
    expect(await settled(second)).toBe(true);
    expect([el.seeks, el.requests]).toEqual([2, 1]);
  });
  it('without requestVideoFrameCallback there is no wait', async () => {
    const { src, el } = makeSource(null);
    expect(await settled(src.frameAt(at(1)))).toBe(true);
    expect(el.seeks).toBe(1);
  });
  it('gives up after 100 ms (no callbacks in a hidden tab) and counts the element as primed', async () => {
    vi.useFakeTimers();
    const { src, el } = primeSource();
    const first = src.frameAt(at(1));
    expect(await settled(first)).toBe(false);
    await vi.advanceTimersByTimeAsync(99);
    expect(await settled(first)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await first;
    expect(el.cancels).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(await settled(src.frameAt(at(2)))).toBe(true);
    expect(el.requests).toBe(1);
  });
  it('the callback clears the timer', async () => {
    vi.useFakeTimers();
    const { src, el } = primeSource();
    const first = src.frameAt(at(1));
    await settled(first);
    el.present();
    await first;
    expect(vi.getTimerCount()).toBe(0);
  });
  it('dispose forgets the priming (the element is reloaded)', async () => {
    const { src, el } = primeSource();
    const first = src.frameAt(at(1));
    await settled(first); el.present(); await first;
    src.dispose();
    const again = src.frameAt(at(2));
    expect(await settled(again)).toBe(false);
    expect(el.requests).toBe(2);
    el.present();
    await again;
  });
});
