import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../src/audio/transport', () => ({ transport: {} }));
vi.mock('../src/analysis/controller', () => ({ runAnalysis: vi.fn(), cancelAnalysis: vi.fn() }));

import { sourceFpsFromMediaTimes, sourceGridFromMediaTimes, validSourceGrid, safeFrameIndex, measureSourceGrid, GRID_FRAMES, GRID_TOL_S } from '../src/media/sourceFps';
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

describe('validSourceGrid', () => {
  it('keeps an integer rate 1..240 with a phase in [0, 1 / fps), else null', () => {
    expect(validSourceGrid(30, 0)).toEqual({ fps: 30, phase: 0 });
    expect(validSourceGrid(24, 0.04)).toEqual({ fps: 24, phase: 0.04 });
    for (const [f, ph] of [[29.97, 0], [0, 0], [-5, 0], [241, 0], [NaN, 0], [Infinity, 0], ['30', 0], [null, 0], [30, -0.001], [30, 1 / 30], [30, NaN], [30, undefined]] as [unknown, unknown][]) {
      expect(validSourceGrid(f, ph)).toBeNull();
    }
  });
});

const grid = (fps: number, n: number, start: number, round?: (x: number) => number) =>
  Array.from({ length: n }, (_, i) => (round ?? ((x: number) => x))(start + i / fps));
const ms = (x: number) => Math.round(x * 1000) / 1000;
const us = (x: number) => Math.round(x * 1e6) / 1e6;

describe('sourceGridFromMediaTimes', () => {
  it('accepts an exact integer grid and reports its phase', () => {
    expect(sourceGridFromMediaTimes(grid(30, 8, 0.3, us))).toEqual({ fps: 30, phase: expect.closeTo(0, 5) });
    const g = sourceGridFromMediaTimes(grid(30, 8, 0.3 + 0.005, us))!;
    expect(g.fps).toBe(30);
    expect(g.phase).toBeCloseTo(0.005, 5);
    expect(sourceGridFromMediaTimes(grid(25, 8, 1, ms))).toEqual({ fps: 25, phase: expect.closeTo(0, 5) });
  });
  it('rejects NTSC rates (29.97, 59.94, 23.976)', () => {
    expect(sourceGridFromMediaTimes(grid(30000 / 1001, 8, 0.3, us))).toBeNull();
    expect(sourceGridFromMediaTimes(grid(60000 / 1001, 8, 0.3, us))).toBeNull();
    expect(sourceGridFromMediaTimes(grid(24000 / 1001, 8, 0.3, us))).toBeNull();
  });
  it('rejects millisecond-rounded times that are off the grid (30 fps WebM)', () => {
    expect(sourceGridFromMediaTimes(grid(30, 8, 0, ms))).toBeNull();
  });
  it('rejects a variable frame rate and dropped frames', () => {
    const vfr = [0, 0.033, 0.0667, 0.1, 0.1345, 0.1667, 0.2, 0.2333];
    expect(sourceGridFromMediaTimes(vfr)).toBeNull();
    const dropped = grid(30, 9, 0, us); dropped.splice(4, 1);
    expect(sourceGridFromMediaTimes(dropped)).toBeNull();
  });
  it('needs GRID_FRAMES times', () => {
    expect(sourceGridFromMediaTimes(grid(30, GRID_FRAMES - 1, 0, us))).toBeNull();
  });
});

describe('safeFrameIndex', () => {
  it('names the frame only when the time is clear of both predicted boundaries', () => {
    const g = { fps: 30, phase: 0.005 };
    expect(safeFrameIndex(0.005 + 1.5 / 30, g)).toBe(1);
    expect(safeFrameIndex(0.005 + 1 / 30, g)).toBeNull();
    expect(safeFrameIndex(0.005 + 1 / 30 + GRID_TOL_S / 2, g)).toBeNull();
    expect(safeFrameIndex(0.005 + 2 / 30 - GRID_TOL_S / 2, g)).toBeNull();
    expect(safeFrameIndex(0.005 + 1 / 30 + 2 * GRID_TOL_S, g)).toBe(1);
    expect(safeFrameIndex(0.001, g)).toBe(-1);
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

describe('measureSourceGrid', () => {
  it('measures a 30 fps stream and restores the element', async () => {
    const v = fakeMeasured({ fps: 30 });
    expect((await measureSourceGrid(v, { visible: true }))?.fps).toBe(30);
    expect(v.paused).toBe(true);
    expect(v.muted).toBe(false);
    expect(v.currentTime).toBeCloseTo(0.1, 6);
  });
  it('gives null in a hidden page, without requestVideoFrameCallback, when play fails, or on timeout', async () => {
    expect(await measureSourceGrid(fakeMeasured(), { visible: false })).toBeNull();
    expect(await measureSourceGrid(fakeMeasured({ noRvfc: true }), { visible: true })).toBeNull();
    expect(await measureSourceGrid(fakeMeasured({ playRejects: true }), { visible: true })).toBeNull();
    vi.useFakeTimers();
    const v = fakeMeasured({ neverPresents: true });
    const p = measureSourceGrid(v, { visible: true, timeoutMs: 1500 });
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
    expect(items[0].sourcePhase).toBeCloseTo(0, 5);
    expect(items[1].kind).toBe('image');
    expect(items[1].sourceFps).toBeUndefined();
    expect(items[1].sourcePhase).toBeUndefined();
  });
  it('stores null when the page is hidden', async () => {
    stubDom({ visible: false });
    const { items } = await importFiles([new File([], 'a.mp4', { type: 'video/mp4' })]);
    expect(items[0].sourceFps).toBeNull();
  });
});

describe('sourceFps persistence', () => {
  const view = { ratio: '9:16' as const, grid: 'bars' as const, mutedLanes: { kick: false, snare: false, hat: false } };
  const vid = (sourceFps?: number | null, sourcePhase = 0.004) => ({ id: 'v1', name: 'v.mp4', kind: 'video' as const, tags: [], inPoint: 0, outPoint: 4, file: { size: 10, type: 'video/mp4', lastModified: 1 }, ...(sourceFps !== undefined ? { sourceFps, sourcePhase } : {}) });
  const load = (json: unknown) => { const r = loadProject(JSON.stringify(json)); if (!r.ok) throw new Error(r.error); return r; };
  it('round-trips a measured rate and writes nothing for an unknown one', () => {
    const file = serializeProject({ name: 'p', project: defaultProject, view, track: null, media: [vid(30)] });
    expect(load(file).files[0]).toMatchObject({ sourceFps: 30, sourcePhase: 0.004 });
    const none = serializeProject({ name: 'p', project: defaultProject, view, track: null, media: [vid(null)] });
    expect('sourceFps' in none.files[0]).toBe(false);
    expect('sourceFps' in load(none).files[0]).toBe(false);
  });
  it('drops bad saved values and still loads old files', () => {
    for (const [fps, phase] of [[0, 0], [-1, 0], [1001, 0], [29.97, 0], ['x', 0], [null, 0], [1e400, 0], [30, 0.5], [30, -1], [30, 'x'], [30, undefined]]) {
      const file = serializeProject({ name: 'p', project: defaultProject, view, track: null, media: [vid()] });
      Object.assign(file.files[0], { sourceFps: fps, sourcePhase: phase });
      const r = load(file);
      expect(r.files).toHaveLength(1);
      expect(r.files[0].sourceFps).toBeUndefined();
      expect(r.files[0].sourcePhase).toBeUndefined();
    }
  });
  it('the session maps sourceFps into the serializer input', () => {
    const s: SessionState = {
      projectName: 'p', project: defaultProject, ratio: '9:16', grid: 'bars', mutedLanes: view.mutedLanes, audio: null,
      media: [{ id: 'v', name: 'v.mp4', kind: 'video', tags: [], inPoint: 0, outPoint: 4, sourceFps: 25, sourcePhase: 0.01, file: { size: 1, type: 'video/mp4', lastModified: 1 } as File }],
    };
    expect(buildSerializeInput(s).media[0]).toMatchObject({ sourceFps: 25, sourcePhase: 0.01 });
  });
  it('applyRefMeta prefers a fresh measurement and falls back to the saved rate', () => {
    const ref = { id: 'v', role: 'media' as const, name: 'v.mp4', size: 1, type: 'x', lastModified: 1, sourceFps: 24, sourcePhase: 0.02 };
    const item = (sourceFps: number | null, sourcePhase?: number) => ({ id: 'v', kind: 'video', duration: 10, tags: [], inPoint: 0, outPoint: 10, sourceFps, ...(sourcePhase !== undefined ? { sourcePhase } : {}) }) as unknown as MediaItem;
    expect(applyRefMeta(item(30, 0.001), ref)).toMatchObject({ sourceFps: 30, sourcePhase: 0.001 });
    expect(applyRefMeta(item(null), ref)).toMatchObject({ sourceFps: 24, sourcePhase: 0.02 });
    const none = applyRefMeta(item(null), { ...ref, sourceFps: undefined });
    expect(none.sourceFps).toBeNull();
    expect('sourcePhase' in none).toBe(false);
  });
});
