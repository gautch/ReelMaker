import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { DecodeEnv } from '../src/media/exportDecode';
import type { ClipDecode } from '../src/media/fastDecode';
import type { MediaItem } from '../src/media/mediaTypes';
import { DecodedVideo } from '../src/media/decodedVideo';
import { fakeEnv, linearIndex, type FakeFrame } from './helpers/fakeDecoder';

const h = vi.hoisted(() => ({
  env: null as unknown as DecodeEnv,
  fail: null as unknown as () => Error | null,
  drawn: [] as { ts: number; closed: boolean }[],
}));

vi.mock('../src/layouts/typefaces', () => ({ getTypeface: () => ({}), loadTypeface: async () => undefined }));
vi.mock('../src/audio/peaks', () => ({ waveformLevels: () => [] }));
vi.mock('../src/audio/waveSource', () => ({ peaksForWaveform: () => null }));
vi.mock('../src/cuts/plan', () => ({ createPlanner: () => () => ({}) }));
vi.mock('../src/cuts/schedule', () => ({ backgroundAt: (_p: unknown, _m: unknown, _pb: unknown, fs: { t?: number }) => ({ mediaId: 'a', layerTime: fs.t ?? 0 }) }));
vi.mock('../src/direction/clock', () => ({ createClockPlanner: () => () => ({}) }));
vi.mock('../src/model/clip', () => ({ clipWindow: () => ({ start: 0, duration: 3 }) }));
vi.mock('../src/engine/frameState', () => ({ frameState: (t: number) => ({ t }) }));
vi.mock('../src/renderer/scene', () => ({ buildLayoutCommands: () => [], WAVE_COLUMNS: 8 }));
vi.mock('../src/state/store', () => ({ useStore: { getState: () => ({ analysis: null, stems: null }) } }));
vi.mock('../src/renderer/renderFrame', () => ({
  renderFrame: (_ctx: unknown, _w: number, _h: number, _fs: unknown, layers: { source: FakeFrame }[]) => {
    for (const l of layers) h.drawn.push({ ts: l.source.timestamp, closed: l.source.closed });
  },
}));
vi.mock('../src/export/encode', () => ({
  encodeClip: async (o: { drawFrame: (ctx: unknown, t: number, i: number) => Promise<void> }) => {
    for (let i = 0; i < 6; i++) await o.drawFrame({}, i / 10, i);
    const err = h.fail();
    if (err) throw err;
  },
}));
vi.mock('../src/media/decodeEnv', () => ({ browserDecodeEnv: () => h.env }));

const { exportProject } = await import('../src/export/exportProject');

const IX = linearIndex(90, 30);
const CONFIG = { codec: 'avc1.640028' } as VideoDecoderConfig;
const item = {
  id: 'a', name: 'a.mp4', kind: 'video', file: {} as File, url: '', width: 640, height: 360, duration: 3,
  tags: [], thumb: '', inPoint: 0, outPoint: 3,
} as unknown as MediaItem;

function setup() {
  const fake = fakeEnv();
  h.env = { prepare: async (it) => new DecodedVideo(it, IX, CONFIG, () => fake.deps, { pollMs: 1, stallMs: 200 }) };
  h.drawn = [];
  const reports: ClipDecode[][] = [];
  const writable = { write: async () => undefined, close: async () => undefined, abort: async () => undefined };
  const dir = {
    getFileHandle: async (_n: string, o?: { create?: boolean }) => {
      if (!o?.create) throw new Error('missing');
      return { createWritable: async () => writable };
    },
    removeEntry: async () => undefined,
  } as unknown as FileSystemDirectoryHandle;
  const ctrl = new AbortController();
  const req = {
    project: { typefaceId: 'x', cuts: { playback: 'loop' }, background: { mediaId: 'a' } },
    audio: { duration: 3, peaks: null, buffer: {} },
    media: [item], ratios: ['16:9'], fps: 30, fadeOutSec: 0, dir, fileNames: { '16:9': 'out.mp4' },
    onProgress: () => undefined, signal: ctrl.signal, onDecodeReport: (c: ClipDecode[]) => reports.push(c),
  } as unknown as Parameters<typeof exportProject>[0];
  return { fake, req, ctrl, reports };
}

describe('exportProject with fast decode', () => {
  beforeEach(() => { h.drawn = []; });
  it('draws decoded frames while they are open and releases every decoder and frame when the export fails', async () => {
    const { fake, req, reports } = setup();
    h.fail = () => new Error('encoder broke');
    await expect(exportProject(req)).rejects.toThrow('encoder broke');
    expect(h.drawn.map((d) => d.ts)).toEqual([0, 1, 2, 3, 4, 5].map((i) => i * 100000));
    expect(h.drawn.every((d) => !d.closed)).toBe(true);
    expect(reports.at(-1)).toEqual([{ id: 'a', name: 'a.mp4', fast: true, reason: null }]);
    expect(fake.log.open).toBe(0);
    expect(fake.decoders.length).toBeGreaterThan(0);
    expect(fake.decoders.every((d) => d.state === 'closed')).toBe(true);
  });
  it('releases every decoder and frame when the export is cancelled', async () => {
    const { fake, req, ctrl } = setup();
    h.fail = () => { ctrl.abort(); return new DOMException('cancelled', 'AbortError'); };
    await expect(exportProject(req)).rejects.toThrow('cancelled');
    expect(h.drawn).toHaveLength(6);
    expect(fake.log.open).toBe(0);
    expect(fake.decoders.every((d) => d.state === 'closed')).toBe(true);
  });
  it('reports each finished file, so a cancel during the second shape can say the first one stays', async () => {
    const { req, ctrl } = setup();
    let calls = 0;
    h.fail = () => { calls++; if (calls === 1) return null; ctrl.abort(); return new DOMException('cancelled', 'AbortError'); };
    const written: string[] = [];
    const two = { ...req, ratios: ['9:16', '16:9'], fileNames: { '9:16': 'first.mp4', '16:9': 'second.mp4' }, onFileWritten: (n: string) => written.push(n) } as typeof req;
    await expect(exportProject(two)).rejects.toThrow('cancelled');
    expect(written).toEqual(['first.mp4']);
  });
});
