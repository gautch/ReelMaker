import { describe, it, expect } from 'vitest';
import {
  codecName, formatDecodeReport, frameIndexAt, isMp4Container, orderSamples, ptsUs, qualifyClip, SEEK_SELECTED, seekFrameIndex,
  type Mp4Index, type QualifyInput,
} from '../src/media/fastDecode';

const fps30 = (n: number) => Array.from({ length: n }, (_, i) => ({ pts: i / 30 }));

function goodIndex(over: Partial<Mp4Index> = {}): Mp4Index {
  const { samples, decodeOrder } = orderSamples(Array.from({ length: 10 }, (_, i) => ({
    pts: i / 30, dts: i / 30, duration: 1 / 30, offset: 1000 + i * 100, size: 100, key: i % 5 === 0,
  })));
  return {
    codec: 'avc1.640028', codedWidth: 640, codedHeight: 368, displayWidth: 640, displayHeight: 360,
    rotated: false, fragmented: false, editListOk: true, description: new Uint8Array([1, 100, 0, 40, 255, 225, 0]),
    timescale: 30, samples, decodeOrder, ...over,
  };
}
const q = (index: Mp4Index | null, over: Partial<QualifyInput> = {}) =>
  qualifyClip({ name: 'clip.mp4', mime: 'video/mp4', width: 640, height: 360, index, readError: null, ...over });
const no = (reason: string) => ({ ok: false, reason });

describe('frameIndexAt', () => {
  it('picks the frame with the greatest start at or before t', () => {
    const s = fps30(30);
    expect(frameIndexAt(s, 0)).toBe(0);
    expect(frameIndexAt(s, 0.5)).toBe(15);
    expect(frameIndexAt(s, 15 / 30 - 1e-4)).toBe(14);
  });
  it('a time exactly on a frame start is that frame (within a microsecond)', () => {
    const s = fps30(30);
    for (let i = 0; i < 30; i++) expect(frameIndexAt(s, i / 30)).toBe(i);
    expect(frameIndexAt(s, 7 / 30 - 5e-7)).toBe(7);
    expect(frameIndexAt(s, 7 / 30 - 5e-6)).toBe(6);
  });
  it('clamps to the first and the last frame', () => {
    const s = [{ pts: 0.04 }, { pts: 0.08 }, { pts: 0.12 }];
    expect(frameIndexAt(s, 0)).toBe(0);
    expect(frameIndexAt(s, -3)).toBe(0);
    expect(frameIndexAt(s, 99)).toBe(2);
    expect(frameIndexAt([], 1)).toBe(-1);
  });
  it('uses the sample times as they are (variable frame rate)', () => {
    const s = [{ pts: 0 }, { pts: 0.03 }, { pts: 0.1 }, { pts: 0.11 }];
    expect(frameIndexAt(s, 0.09)).toBe(1);
    expect(frameIndexAt(s, 0.105)).toBe(2);
  });
});

describe('seekFrameIndex', () => {
  // goodIndex: 10 frames at 30 fps, timescale 30, keyframes 0 and 5.
  it('is the frame at t away from keyframes', () => {
    const ix = goodIndex();
    for (let i = 0; i < 10; i++) expect(seekFrameIndex(ix, (i + 0.4) / 30)).toBe(i);
    expect(seekFrameIndex(ix, 3.6 / 30)).toBe(3);
  });
  it('shows the next keyframe when t rounded to the timescale reaches it (the seek starts decoding there)', () => {
    const ix = goodIndex();
    expect(seekFrameIndex(ix, 4.5 / 30)).toBe(5);
    expect(seekFrameIndex(ix, 4.9 / 30)).toBe(5);
    expect(seekFrameIndex(ix, 4.49 / 30)).toBe(4);
  });
  it('a fine timescale only moves t by under half a tick', () => {
    const ix = goodIndex({ timescale: 15360 });
    expect(seekFrameIndex(ix, 4.5 / 30)).toBe(4);
    expect(seekFrameIndex(ix, 5 / 30 - 1 / 40000)).toBe(5);
    expect(seekFrameIndex(ix, 5 / 30 - 1 / 20000)).toBe(4);
  });
  it('clamps like frameIndexAt', () => {
    const ix = goodIndex();
    expect(seekFrameIndex(ix, -1)).toBe(0);
    expect(seekFrameIndex(ix, 99)).toBe(9);
  });
});

describe('orderSamples', () => {
  it('sorts frames stored out of order (B-frames) by presentation time and keeps the decode positions', () => {
    // decode order: I0 P3 B1 B2
    const r = orderSamples([0, 3, 1, 2].map((k, d) => ({ pts: k / 30, dts: d / 30, duration: 1 / 30, offset: d * 10, size: 10, key: d === 0 })));
    expect(r.samples.map((s) => Math.round(s.pts * 30))).toEqual([0, 1, 2, 3]);
    expect(r.samples.map((s) => s.decode)).toEqual([0, 2, 3, 1]);
    expect(r.decodeOrder).toEqual([0, 3, 1, 2]);
    expect(r.samples[2].offset).toBe(30);
    expect(frameIndexAt(r.samples, 2.5 / 30)).toBe(2);
  });
  it('ptsUs is the rounded microsecond time used for chunks and frames', () => {
    expect(ptsUs({ pts: 1 / 30 })).toBe(33333);
    expect(ptsUs({ pts: 2 / 30 })).toBe(66667);
  });
});

describe('qualify rules', () => {
  it('names codecs', () => {
    expect(codecName('avc1.64001f')).toBe('h264');
    expect(codecName('avc3.640028')).toBe('h264 (avc3)');
    expect(codecName('hev1.1.6.L93.B0')).toBe('hevc');
    expect(codecName('hvc1.2.4.L120')).toBe('hevc');
    expect(codecName('vp09.00.10.08')).toBe('vp9');
    expect(codecName('av01.0.04M.08')).toBe('av1');
    expect(codecName('mp4v.20.9')).toBe('mp4v');
    expect(codecName('')).toBe('unknown');
  });
  it('recognises MP4 and MOV by type, else by extension', () => {
    expect(isMp4Container('a.mp4', 'video/mp4')).toBe(true);
    expect(isMp4Container('a.mov', 'video/quicktime')).toBe(true);
    expect(isMp4Container('a.m4v', '')).toBe(true);
    expect(isMp4Container('a.MOV', '')).toBe(true);
    expect(isMp4Container('a.mp4', 'video/webm')).toBe(false);
    expect(isMp4Container('a.webm', '')).toBe(false);
    expect(isMp4Container('a.mkv', 'video/x-matroska')).toBe(false);
  });
  it('accepts an H.264 MP4 or MOV with a complete index', () => {
    expect(q(goodIndex())).toEqual({ ok: true });
    expect(q(goodIndex(), { name: 'a.MOV', mime: 'video/quicktime' })).toEqual({ ok: true });
    expect(q(goodIndex(), { name: 'a.mp4', mime: '' })).toEqual({ ok: true });
  });
  it('gives a reason for everything it cannot handle', () => {
    expect(q(goodIndex(), { name: 'a.webm', mime: 'video/webm' })).toEqual(no('not MP4 or MOV'));
    expect(q(null, { readError: 'bad box' })).toEqual(no('cannot read file (bad box)'));
    expect(q(null)).toEqual(no('no video track'));
    expect(q(goodIndex({ fragmented: true }))).toEqual(no('fragmented MP4'));
    expect(q(goodIndex({ codec: 'hvc1.1.6.L93.B0' }))).toEqual(no('codec hevc'));
    expect(q(goodIndex({ codec: 'avc3.640028' }))).toEqual(no('codec h264 (avc3)'));
    expect(q(goodIndex({ description: null }))).toEqual(no('missing H.264 setup (avcC)'));
    expect(q(goodIndex({ description: new Uint8Array([0, 1, 2, 3, 4, 5, 6]) }))).toEqual(no('missing H.264 setup (avcC)'));
    const g = goodIndex();
    expect(q(goodIndex({ samples: g.samples.slice(0, 2), decodeOrder: [0, 1] }))).toEqual(no('too few frames'));
    expect(q(goodIndex({ decodeOrder: g.decodeOrder.slice(1) }))).toEqual(no('incomplete index'));
    const z = goodIndex(); z.samples[4] = { ...z.samples[4], size: 0 };
    expect(q(z)).toEqual(no('incomplete index'));
    const nan = goodIndex(); nan.samples[4] = { ...nan.samples[4], pts: NaN };
    expect(q(nan)).toEqual(no('incomplete index'));
    const dup = goodIndex(); dup.samples[3] = { ...dup.samples[3], pts: dup.samples[2].pts };
    expect(q(dup)).toEqual(no('duplicate frame times'));
    const k = goodIndex(); k.samples[0] = { ...k.samples[0], key: false };
    expect(q(k)).toEqual(no('no keyframe at start'));
    expect(q(goodIndex({ rotated: true }))).toEqual(no('rotated video'));
    expect(q(goodIndex({ editListOk: false }))).toEqual(no('edit list'));
    expect(q(goodIndex(), { width: 360, height: 640 })).toEqual(no('size 640x360 differs from 360x640'));
  });
});

describe('formatDecodeReport', () => {
  it('is null without video clips', () => expect(formatDecodeReport([])).toBeNull());
  it('counts fast clips and names the ones on the seek path with their reasons', () => {
    expect(formatDecodeReport([{ id: 'a', name: 'a.mp4', fast: true, reason: null }])).toBe('Fast video decode: 1 of 1 clip.');
    expect(formatDecodeReport([
      { id: 'a', name: 'a.mp4', fast: true, reason: null },
      { id: 'b', name: 'Editor[15].mp4', fast: false, reason: 'codec hevc' },
      { id: 'c', name: 'c.webm', fast: false, reason: null },
    ])).toBe('Fast video decode: 1 of 3 clips. Seek path: Editor[15].mp4 (codec hevc), c.webm (unknown).');
  });
  it('says off when the seek path was selected for every clip', () => {
    expect(formatDecodeReport([
      { id: 'a', name: 'a.mp4', fast: false, reason: SEEK_SELECTED },
      { id: 'b', name: 'b.mp4', fast: false, reason: SEEK_SELECTED },
    ])).toBe('Fast video decode: off (seek path selected).');
  });
});
