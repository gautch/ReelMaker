import { describe, it, expect, vi } from 'vitest';
import { DecodedVideo } from '../src/media/decodedVideo';
import { ExportDecodeSession, type DecodeEnv, videoDecodeFromSearch } from '../src/media/exportDecode';
import { ptsUs, SEEK_SELECTED, type ClipDecode } from '../src/media/fastDecode';
import type { MediaItem } from '../src/media/mediaTypes';
import { exportLayers, releaseMedia } from '../src/media/sources';
import { fakeEnv, linearIndex, type FakeOptions } from './helpers/fakeDecoder';

const CONFIG = { codec: 'avc1.640028' } as VideoDecoderConfig;
const IX = linearIndex(90, 30);
const item = (id: string, over: Partial<MediaItem> = {}) => ({
  id, name: `${id}.mp4`, kind: 'video', file: {} as File, url: '', width: 640, height: 360, duration: 3,
  tags: [], thumb: '', inPoint: 0, outPoint: 3, ...over,
}) as MediaItem;
const at = (time: number, slot: 0 | 1 = 0, alpha = 1) => [{ time, alpha, slot }];
const tsOf = (layers: { source: CanvasImageSource }[] | null) => (layers ?? []).map((l) => (l.source as unknown as { timestamp: number }).timestamp);

function env(o: FakeOptions = {}, reasons: Record<string, string> = {}) {
  const fake = fakeEnv(o);
  const prepared: DecodedVideo[] = [];
  const e: DecodeEnv = {
    async prepare(it) {
      if (reasons[it.id]) return { reason: reasons[it.id] };
      const v = new DecodedVideo(it, IX, CONFIG, () => fake.deps, { pollMs: 1, stallMs: 200 });
      prepared.push(v);
      return v;
    },
  };
  return { e, fake, prepared };
}

describe('DecodedVideo', () => {
  it('maps layer time through the in point and clamps inside the out point', () => {
    const v = new DecodedVideo(item('a'), IX, CONFIG, () => fakeEnv().deps);
    expect(v.targets(at(1))).toEqual([30]);
    expect(new DecodedVideo(item('a', { inPoint: 0.5 }), IX, CONFIG, () => fakeEnv().deps).targets(at(1))).toEqual([45]);
    expect(v.targets(at(5))).toEqual([89]);
  });
  it('picks the true frame by presentation time, also just before a keyframe', () => {
    const v = new DecodedVideo(item('a'), IX, CONFIG, () => fakeEnv().deps);
    expect(v.targets(at(29.5 / 30))).toEqual([29]);
    expect(v.targets(at(29.99 / 30))).toEqual([29]);
    expect(v.targets(at(30 / 30))).toEqual([30]);
  });
});

describe('ExportDecodeSession', () => {
  it('serves decoded frames for a qualifying clip and reports it', async () => {
    const { e } = env();
    const changes: ClipDecode[][] = [];
    const s = new ExportDecodeSession('auto', e, (c) => changes.push(c));
    const r = await s.layers(item('a'), at(1));
    expect(tsOf(r)).toEqual([ptsUs(IX.samples[30])]);
    expect(r![0]).toMatchObject({ width: 640, height: 360, alpha: 1 });
    expect(s.report()).toEqual([{ id: 'a', name: 'a.mp4', fast: true, reason: null }]);
    expect(s.reportLine()).toBe('Fast video decode: 1 of 1 clip.');
    expect(changes).toHaveLength(1);
    s.close();
  });
  it('the loop crossfade decodes both positions on their own slots', async () => {
    const { e, fake } = env();
    const s = new ExportDecodeSession('auto', e);
    const r = await s.layers(item('a'), [{ time: 2.9, alpha: 1, slot: 0 }, { time: 0.1, alpha: 0.2, slot: 1 }]);
    expect(tsOf(r)).toEqual([ptsUs(IX.samples[87]), ptsUs(IX.samples[3])]);
    expect(r![1].alpha).toBe(0.2);
    expect(fake.decoders).toHaveLength(2);
    s.close();
    expect(fake.log.open).toBe(0);
  });
  it('when a crossfade ends the idle slot is released, and the next crossfade starts it fresh', async () => {
    const { e, fake } = env();
    const s = new ExportDecodeSession('auto', e);
    await s.layers(item('a'), [{ time: 2.9, alpha: 1, slot: 0 }, { time: 0.1, alpha: 0.2, slot: 1 }]);
    expect(fake.decoders.map((d) => d.state)).toEqual(['configured', 'configured']);
    await s.layers(item('a'), at(0.2, 1));
    expect(fake.decoders.map((d) => d.state)).toEqual(['closed', 'configured']);
    const r = await s.layers(item('a'), [{ time: 2.9, alpha: 1, slot: 1 }, { time: 0.1, alpha: 0.2, slot: 0 }]);
    expect(tsOf(r)).toEqual([ptsUs(IX.samples[87]), ptsUs(IX.samples[3])]);
    expect(fake.decoders).toHaveLength(3);
    s.close();
    expect(fake.log.open).toBe(0);
  });
  it('the seek switch uses the seek path for every clip without preparing anything', async () => {
    const { e, prepared } = env();
    const s = new ExportDecodeSession('seek', e);
    expect(await s.layers(item('a'), at(1))).toBeNull();
    expect(prepared).toHaveLength(0);
    expect(s.report()).toEqual([{ id: 'a', name: 'a.mp4', fast: false, reason: SEEK_SELECTED }]);
    expect(s.reportLine()).toBe('Fast video decode: off (seek path selected).');
  });
  it('a clip that does not qualify falls back with its reason', async () => {
    const { e } = env({}, { b: 'codec hevc' });
    const s = new ExportDecodeSession('auto', e);
    expect(await s.layers(item('b'), at(1))).toBeNull();
    expect(await s.layers(item('a'), at(1))).not.toBeNull();
    expect(s.reportLine()).toBe('Fast video decode: 1 of 2 clips. Seek path: b.mp4 (codec hevc).');
    s.close();
  });
  it('a preparation error falls back too', async () => {
    const s = new ExportDecodeSession('auto', { prepare: async () => { throw new Error('boom'); } });
    expect(await s.layers(item('a'), at(1))).toBeNull();
    expect(s.report()[0]).toMatchObject({ fast: false, reason: 'cannot prepare (boom)' });
  });
  it('a decoder failure mid-export switches that clip to the seek path from then on and releases its frames', async () => {
    const { e, fake } = env({ failOnTs: ptsUs(IX.samples[70]) });
    const changes: ClipDecode[][] = [];
    const s = new ExportDecodeSession('auto', e, (c) => changes.push(c));
    expect(await s.layers(item('a'), at(0))).not.toBeNull();
    expect(await s.layers(item('a'), at(2.5))).toBeNull();
    expect(s.report()[0].fast).toBe(false);
    expect(s.report()[0].reason).toMatch(/^decoder failed \(/);
    expect(changes).toHaveLength(2);
    expect(fake.log.open).toBe(0);
    const fed = fake.decoders.reduce((n, d) => n + d.fed.length, 0);
    expect(await s.layers(item('a'), at(0.5))).toBeNull();
    expect(fake.decoders.reduce((n, d) => n + d.fed.length, 0)).toBe(fed);
  });
  it('keeps at most two clips decoding and releases the least recently used', async () => {
    const { e, prepared } = env();
    const s = new ExportDecodeSession('auto', e);
    await s.layers(item('a'), at(0));
    await s.layers(item('b'), at(0));
    await s.layers(item('c'), at(0));
    expect(prepared.map((v) => v.live)).toEqual([false, true, true]);
    expect(tsOf(await s.layers(item('a'), at(1)))).toEqual([ptsUs(IX.samples[30])]);
    expect(prepared.map((v) => v.live)).toEqual([true, false, true]);
    expect(s.report().every((c) => c.fast)).toBe(true);
    s.close();
  });
  it('layers carry the decoded frame own display size (drawImage measures a VideoFrame in it)', async () => {
    const { e } = env({ display: [642, 360] });
    const s = new ExportDecodeSession('auto', e);
    const r = await s.layers(item('a'), at(1));
    expect(r![0]).toMatchObject({ width: 642, height: 360, alpha: 1 });
    s.close();
  });
  it('a failure on the crossfade second slot after the first succeeded seeks both layers and closes every frame', async () => {
    const { e, fake } = env({ failOnTs: ptsUs(IX.samples[3]) });
    const s = new ExportDecodeSession('auto', e);
    // Slot 0 decodes from keyframe 60 to frame 87; slot 1 decodes 0..3 and fails on frame 3.
    expect(await s.layers(item('a'), [{ time: 2.9, alpha: 1, slot: 0 }, { time: 0.1, alpha: 0.2, slot: 1 }])).toBeNull();
    expect(fake.decoders).toHaveLength(2);
    expect(fake.log.open).toBe(0);
    expect(s.report()[0]).toMatchObject({ fast: false });
    expect(s.report()[0].reason).toMatch(/^decoder failed \(/);
    expect(await s.layers(item('a'), [{ time: 2.95, alpha: 1, slot: 0 }, { time: 0.15, alpha: 0.3, slot: 1 }])).toBeNull();
    expect(fake.log.open).toBe(0);
  });
  it('the least recently used clip released by the limit closes all its frames and its decoder', async () => {
    const fakes: Record<string, ReturnType<typeof fakeEnv>> = {};
    const e: DecodeEnv = {
      async prepare(it) {
        const f = (fakes[it.id] = fakeEnv());
        return new DecodedVideo(it, IX, CONFIG, () => f.deps, { pollMs: 1, stallMs: 200 });
      },
    };
    const s = new ExportDecodeSession('auto', e);
    await s.layers(item('a'), at(0));
    await s.layers(item('b'), at(0));
    expect(fakes.a.log.open).toBeGreaterThan(0);
    await s.layers(item('c'), at(0));
    expect(fakes.a.log.open).toBe(0);
    expect(fakes.a.decoders.every((d) => d.state === 'closed')).toBe(true);
    expect(fakes.b.log.open).toBeGreaterThan(0);
    expect(fakes.c.log.open).toBeGreaterThan(0);
    s.close();
    expect(Object.values(fakes).map((f) => f.log.open)).toEqual([0, 0, 0]);
  });
  it('close releases every frame and later requests use the seek path', async () => {
    const { e, fake } = env();
    const s = new ExportDecodeSession('auto', e);
    await s.layers(item('a'), at(1));
    s.close();
    expect(fake.log.open).toBe(0);
    expect(await s.layers(item('a'), at(1.5))).toBeNull();
  });
});

describe('exportLayers with a session', () => {
  it('uses the decoded frame for a video', async () => {
    const { e } = env();
    const s = new ExportDecodeSession('auto', e);
    const r = await exportLayers(item('a'), 1, s);
    expect(tsOf(r)).toEqual([ptsUs(IX.samples[30])]);
    s.close();
  });
  it('falls through to the seek path element when the session answers null', async () => {
    const el = {
      paused: true, currentTime: 0, readyState: 2, seeking: false, src: '',
      pause() {}, play: async () => undefined, removeAttribute() {}, load() {}, addEventListener() {}, removeEventListener() {},
    };
    vi.stubGlobal('document', { createElement: () => el });
    try {
      const { e, prepared } = env({}, { fall: 'codec hevc' });
      const s = new ExportDecodeSession('auto', e);
      const r = await exportLayers(item('fall'), 0, s);
      expect(r).toEqual([{ source: el, width: 640, height: 360, alpha: 1 }]);
      expect(prepared).toHaveLength(0);
      expect(s.report()[0]).toMatchObject({ fast: false, reason: 'codec hevc' });
    } finally {
      releaseMedia('fall');
      vi.unstubAllGlobals();
    }
  });
});

describe('videoDecodeFromSearch', () => {
  it('selects the seek path only with decode=seek in the page URL', () => {
    expect(videoDecodeFromSearch('?decode=seek')).toBe('seek');
    expect(videoDecodeFromSearch('?x=1&decode=seek')).toBe('seek');
    expect(videoDecodeFromSearch('')).toBe('auto');
    expect(videoDecodeFromSearch('?decode=fast')).toBe('auto');
  });
});
