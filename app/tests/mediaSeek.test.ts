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

const vidItem = (sourceFps?: number | null) => ({ id: 'v', name: 'v.mp4', kind: 'video', file: {} as File, url: 'blob:v', width: 640, height: 360, duration: 100, tags: [], thumb: '', inPoint: 0, outPoint: 100, sourceFps }) as MediaItem;

function makeSource(sourceFps?: number | null) {
  const els = [fakeSlot(), fakeSlot()];
  let i = 0;
  const src = new VideoSource(vidItem(sourceFps), () => els[i++] as unknown as HTMLVideoElement);
  return { src, el: els[0], el1: els[1] };
}
const at = (time: number, slot: 0 | 1 = 0) => [{ time, alpha: 1, slot }];

describe('VideoSource.frameAt seek skipping', () => {
  it('60 fps export over 30 fps footage seeks once per source frame (one per two frames)', async () => {
    const { src, el } = makeSource(30);
    for (let i = 0; i < 60; i++) await src.frameAt(at(i / 60));
    expect(el.seeks).toBe(30);
  });
  it('seeks on every frame at 30 over 30 and for unknown fps', async () => {
    const a = makeSource(30);
    for (let i = 0; i < 30; i++) await a.src.frameAt(at(i / 30));
    expect(a.el.seeks).toBe(30);
    for (const fps of [null, undefined]) {
      const b = makeSource(fps);
      for (let i = 0; i < 60; i++) await b.src.frameAt(at(i / 60));
      expect(b.el.seeks).toBe(60);
    }
  });
  it('a backwards time always seeks', async () => {
    const { src, el } = makeSource(30);
    await src.frameAt(at(1.0)); await src.frameAt(at(0.5));
    expect(el.seeks).toBe(2);
    expect(el.currentTime).toBe(0.5);
  });
  it('slots remember their own frame', async () => {
    const { src, el, el1 } = makeSource(30);
    await src.frameAt([{ time: 1, alpha: 1, slot: 0 }, { time: 0, alpha: 0.5, slot: 1 }]);
    await src.frameAt([{ time: 1 + 1 / 60, alpha: 1, slot: 0 }, { time: 1 / 60, alpha: 0.5, slot: 1 }]);
    expect([el.seeks, el1.seeks]).toEqual([1, 1]);
  });
  it('a preview move (syncPreview or prefetch) forces a re-seek', async () => {
    const { src, el } = makeSource(30);
    await src.frameAt(at(1));
    src.syncPreview(at(1.0001), false);
    const before = el.seeks;
    await src.frameAt(at(1 + 1 / 60));
    expect(el.seeks).toBe(before + 1);
    await src.frameAt(at(1 + 1 / 60 + 0.001));
    expect(el.seeks).toBe(before + 1);
    src.forgetFrames();
    await src.frameAt(at(1 + 1 / 60 + 0.002));
    expect(el.seeks).toBe(before + 2);
  });
  it('never skips while the element is seeking or not ready', async () => {
    const { src, el } = makeSource(30);
    await src.frameAt(at(1));
    el.seeking = true;
    await src.frameAt(at(1 + 1 / 120));
    expect(el.seeks).toBe(2);
    el.seeking = false; el.readyState = 1;
    await src.frameAt(at(1 + 2 / 120));
    expect(el.seeks).toBe(3);
  });
  it('dispose clears the memory', async () => {
    const { src, el } = makeSource(30);
    await src.frameAt(at(1));
    src.dispose();
    await src.frameAt(at(1 + 1 / 120));
    expect(el.seeks).toBe(2);
  });
  it('a replaced item with a different file or rate clears the memory', async () => {
    const { src, el } = makeSource(30);
    await src.frameAt(at(1));
    src.setItem({ ...src.item, tags: ['same file, same rate'] });
    await src.frameAt(at(1 + 1 / 240));
    expect(el.seeks).toBe(1);
    src.setItem({ ...src.item, file: {} as File });
    await src.frameAt(at(1 + 2 / 240));
    expect(el.seeks).toBe(2);
    src.setItem({ ...src.item, sourceFps: 25 });
    await src.frameAt(at(1 + 3 / 240));
    expect(el.seeks).toBe(3);
  });
});
