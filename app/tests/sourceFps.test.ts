import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../src/audio/transport', () => ({ transport: {} }));
vi.mock('../src/analysis/controller', () => ({ runAnalysis: vi.fn(), cancelAnalysis: vi.fn() }));

import { sourceFpsFromMediaTimes, validSourceFps, measureSourceFps } from '../src/media/sourceFps';
import { importFiles } from '../src/media/import';
import { serializeProject } from '../src/project/schema';
import { loadProject } from '../src/project/load';
import { applyRefMeta } from '../src/project/files';
import { buildSerializeInput, type SessionState } from '../src/project/session';
import { defaultProject } from '../src/model/types';
import type { MediaItem } from '../src/media/mediaTypes';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const seq = (fps: number, n: number, start = 0.3) => Array.from({ length: n }, (_, i) => start + i / fps);

describe('sourceFpsFromMediaTimes', () => {
  it('reads common frame rates from consecutive presented media times', () => {
    expect(sourceFpsFromMediaTimes(seq(30, 6))).toBe(30);
    expect(sourceFpsFromMediaTimes(seq(24, 4))).toBe(24);
    expect(sourceFpsFromMediaTimes(seq(60, 6))).toBe(60);
    expect(sourceFpsFromMediaTimes(seq(29.97, 6))).toBe(30);
  });
  it('tolerates millisecond-rounded timestamps', () => {
    expect(sourceFpsFromMediaTimes([0.3, 0.333, 0.367, 0.4, 0.433, 0.467])).toBe(30);
  });
  it('needs at least 3 times', () => {
    expect(sourceFpsFromMediaTimes([])).toBeNull();
    expect(sourceFpsFromMediaTimes([0.1, 0.2])).toBeNull();
  });
  it('rejects non-increasing times', () => {
    expect(sourceFpsFromMediaTimes([0.1, 0.1, 0.2, 0.3])).toBeNull();
    expect(sourceFpsFromMediaTimes([0.3, 0.2, 0.1])).toBeNull();
  });
  it('rejects inconsistent deltas (a dropped frame)', () => {
    expect(sourceFpsFromMediaTimes([0, 1 / 30, 2 / 30, 4 / 30, 5 / 30])).toBeNull();
  });
  it('rejects non-finite values and clamps to 1..240', () => {
    expect(sourceFpsFromMediaTimes([0, NaN, 0.2])).toBeNull();
    expect(sourceFpsFromMediaTimes(seq(1000, 5))).toBe(240);
    expect(sourceFpsFromMediaTimes([0, 4, 8, 12])).toBe(1);
  });
});

describe('validSourceFps', () => {
  it('keeps positive finite rates up to 1000, else null', () => {
    expect(validSourceFps(30)).toBe(30);
    expect(validSourceFps(1000)).toBe(1000);
    for (const bad of [0, -5, 1001, NaN, Infinity, '30', null, undefined, {}]) expect(validSourceFps(bad)).toBeNull();
  });
});

/** A fake video whose requestVideoFrameCallback presents frames of a `fps` stream while playing. */
function fakeMeasured(opts: { fps?: number; neverPresents?: boolean; playRejects?: boolean; noRvfc?: boolean } = {}) {
  let playing = false;
  let t = 0.1;
  const cbs = new Map<number, (now: number, meta: { mediaTime: number }) => void>();
  let next = 1;
  const v: Record<string, unknown> = {
    muted: false,
    get paused() { return !playing; },
    get currentTime() { return t; },
    set currentTime(x: number) { t = x; },
    play: () => {
      if (opts.playRejects) return Promise.reject(new Error('no'));
      playing = true;
      if (!opts.neverPresents) {
        const tick = () => {
          if (!playing) return;
          t += 1 / (opts.fps ?? 30);
          const pending = [...cbs.entries()]; cbs.clear();
          for (const [, cb] of pending) cb(0, { mediaTime: t });
          setTimeout(tick, 1);
        };
        setTimeout(tick, 1);
      }
      return Promise.resolve();
    },
    pause: () => { playing = false; },
    cancelVideoFrameCallback: (h: number) => { cbs.delete(h); },
  };
  if (!opts.noRvfc) v.requestVideoFrameCallback = (cb: (now: number, meta: { mediaTime: number }) => void) => { const h = next++; cbs.set(h, cb); return h; };
  return v as unknown as HTMLVideoElement;
}

describe('measureSourceFps', () => {
  it('measures a 30 fps stream and restores the element', async () => {
    const v = fakeMeasured({ fps: 30 });
    expect(await measureSourceFps(v, { visible: true })).toBe(30);
    expect(v.paused).toBe(true);
    expect(v.muted).toBe(false);
    expect(v.currentTime).toBeCloseTo(0.1, 6);
  });
  it('gives null in a hidden page, without requestVideoFrameCallback, when play fails, or on timeout', async () => {
    expect(await measureSourceFps(fakeMeasured(), { visible: false })).toBeNull();
    expect(await measureSourceFps(fakeMeasured({ noRvfc: true }), { visible: true })).toBeNull();
    expect(await measureSourceFps(fakeMeasured({ playRejects: true }), { visible: true })).toBeNull();
    vi.useFakeTimers();
    const v = fakeMeasured({ neverPresents: true });
    const p = measureSourceFps(v, { visible: true, timeoutMs: 1500 });
    await vi.advanceTimersByTimeAsync(1500);
    expect(await p).toBeNull();
    expect(v.paused).toBe(true);
  });
});

/** Stubs the DOM pieces importFiles touches. Videos load and seek at once and present `fps` frames when playing. */
function stubDom(opts: { visible: boolean; fps?: number }) {
  const makeVideo = () => {
    const v = fakeMeasured({ fps: opts.fps ?? 30 }) as unknown as Record<string, unknown>;
    let cur = 0;
    Object.defineProperty(v, 'currentTime', {
      get: () => cur,
      set: (x: number) => { cur = x; queueMicrotask(() => (v.onseeked as (() => void) | undefined)?.()); },
    });
    Object.assign(v, { videoWidth: 640, videoHeight: 360, duration: 8, preload: '' });
    Object.defineProperty(v, 'src', { set: () => queueMicrotask(() => (v.onloadeddata as () => void)()) });
    return v;
  };
  vi.stubGlobal('document', {
    visibilityState: opts.visible ? 'visible' : 'hidden',
    createElement: (tag: string) => tag === 'video' ? makeVideo() : { width: 0, height: 0, getContext: () => ({ drawImage: () => undefined }), toDataURL: () => 'data:x' },
  });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 100, height: 50, close: () => undefined }));
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined });
}

describe('importFiles source fps', () => {
  it('stores a measured sourceFps on videos and none on images', async () => {
    stubDom({ visible: true, fps: 30 });
    const { items } = await importFiles([new File([], 'a.webm', { type: 'video/webm' }), new File([], 'b.png', { type: 'image/png' })]);
    expect(items[0].kind).toBe('video');
    expect(items[0].sourceFps).toBe(30);
    expect(items[1].kind).toBe('image');
    expect(items[1].sourceFps).toBeUndefined();
  });
  it('stores null when the page is hidden', async () => {
    stubDom({ visible: false });
    const { items } = await importFiles([new File([], 'a.mp4', { type: 'video/mp4' })]);
    expect(items[0].sourceFps).toBeNull();
  });
});

describe('sourceFps persistence', () => {
  const view = { ratio: '9:16' as const, grid: 'bars' as const, mutedLanes: { kick: false, snare: false, hat: false } };
  const vid = (sourceFps?: number | null) => ({ id: 'v1', name: 'v.mp4', kind: 'video' as const, tags: [], inPoint: 0, outPoint: 4, file: { size: 10, type: 'video/mp4', lastModified: 1 }, ...(sourceFps !== undefined ? { sourceFps } : {}) });
  const load = (json: unknown) => { const r = loadProject(JSON.stringify(json)); if (!r.ok) throw new Error(r.error); return r; };
  it('round-trips a measured rate and writes nothing for an unknown one', () => {
    const file = serializeProject({ name: 'p', project: defaultProject, view, track: null, media: [vid(30)] });
    expect(load(file).files[0].sourceFps).toBe(30);
    const none = serializeProject({ name: 'p', project: defaultProject, view, track: null, media: [vid(null)] });
    expect('sourceFps' in none.files[0]).toBe(false);
    expect('sourceFps' in load(none).files[0]).toBe(false);
  });
  it('drops bad saved values and still loads old files', () => {
    for (const bad of [0, -1, 1001, 'x', null, 1e400]) {
      const file = serializeProject({ name: 'p', project: defaultProject, view, track: null, media: [vid()] });
      (file.files[0] as unknown as Record<string, unknown>).sourceFps = bad;
      const r = load(file);
      expect(r.files).toHaveLength(1);
      expect(r.files[0].sourceFps).toBeUndefined();
    }
  });
  it('the session maps sourceFps into the serializer input', () => {
    const s: SessionState = {
      projectName: 'p', project: defaultProject, ratio: '9:16', grid: 'bars', mutedLanes: view.mutedLanes, audio: null,
      media: [{ id: 'v', name: 'v.mp4', kind: 'video', tags: [], inPoint: 0, outPoint: 4, sourceFps: 25, file: { size: 1, type: 'video/mp4', lastModified: 1 } as File }],
    };
    expect(buildSerializeInput(s).media[0].sourceFps).toBe(25);
  });
  it('applyRefMeta prefers a fresh measurement and falls back to the saved rate', () => {
    const ref = { id: 'v', role: 'media' as const, name: 'v.mp4', size: 1, type: 'x', lastModified: 1, sourceFps: 24 };
    const item = (sourceFps: number | null) => ({ id: 'v', kind: 'video', duration: 10, tags: [], inPoint: 0, outPoint: 10, sourceFps }) as unknown as MediaItem;
    expect(applyRefMeta(item(30), ref).sourceFps).toBe(30);
    expect(applyRefMeta(item(null), ref).sourceFps).toBe(24);
    expect(applyRefMeta(item(null), { ...ref, sourceFps: undefined }).sourceFps).toBeNull();
  });
});
