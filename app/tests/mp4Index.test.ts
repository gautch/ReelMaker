import { describe, it, expect } from 'vitest';
import { editShift, indexFromParsed, isIdentityMatrix, makeFileReader, type ParsedTrack } from '../src/media/mp4Index';

const ID = [65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824];
const ORDER = [0, 2, 1, 4, 3, 5]; // presentation frame of each decode position (B-frames)

function track(over: Partial<ParsedTrack> = {}): ParsedTrack {
  return {
    codec: 'avc1.640028', codedWidth: 640, codedHeight: 368, displayWidth: 640, displayHeight: 360, matrix: ID,
    movieTimescale: 1000, mediaTimescale: 15360, edits: [{ segmentDuration: 200, mediaTime: 1024, rate: 1 }], fragmented: false,
    description: new Uint8Array([1, 100, 0, 40, 255, 225, 0]),
    // 30 fps in a 15360 timescale is 512 per frame; the composition offset of 1024 is undone by the edit list.
    samples: ORDER.map((k, d) => ({ cts: k * 512 + 1024, dts: d * 512, duration: 512, offset: 48 + d * 1000, size: 1000, isSync: d === 0 })),
    ...over,
  };
}

describe('indexFromParsed', () => {
  it('applies the edit list so the first shown frame starts at 0 and sorts by presentation time', () => {
    const ix = indexFromParsed(track());
    expect(ix.samples.map((s) => Math.round(s.pts * 30))).toEqual([0, 1, 2, 3, 4, 5]);
    expect(ix.samples[0].pts).toBeCloseTo(0, 9);
    expect(ix.samples[1].pts).toBeCloseTo(1 / 30, 9);
    expect(ix.samples.map((s) => s.decode)).toEqual([0, 2, 1, 4, 3, 5]);
    expect(ix.decodeOrder).toEqual([0, 2, 1, 4, 3, 5]);
    expect(ix.samples[1].offset).toBe(2048);
    expect(ix.samples[0].key).toBe(true);
    expect(ix.samples[0].duration).toBeCloseTo(1 / 30, 9);
    expect(ix).toMatchObject({ codec: 'avc1.640028', codedWidth: 640, codedHeight: 368, displayWidth: 640, displayHeight: 360, rotated: false, fragmented: false, editListOk: true });
    expect(ix.description?.[0]).toBe(1);
    expect(ix.timescale).toBe(15360);
  });
  it('without an edit list the times stay as stored', () => {
    expect(indexFromParsed(track({ edits: [] })).samples[0].pts).toBeCloseTo(1024 / 15360, 9);
  });
  it('a leading empty edit delays the clip', () => {
    const ix = indexFromParsed(track({ edits: [{ segmentDuration: 500, mediaTime: -1, rate: 1 }, { segmentDuration: 200, mediaTime: 1024, rate: 1 }] }));
    expect(ix.samples[0].pts).toBeCloseTo(0.5, 9);
    expect(ix.editListOk).toBe(true);
  });
  it('more than one plain edit or a dwell is not handled', () => {
    expect(indexFromParsed(track({ edits: [{ segmentDuration: 100, mediaTime: 0, rate: 1 }, { segmentDuration: 100, mediaTime: 3000, rate: 1 }] })).editListOk).toBe(false);
    expect(indexFromParsed(track({ edits: [{ segmentDuration: 100, mediaTime: 0, rate: 0 }] })).editListOk).toBe(false);
  });
  it('flags a rotated or mirrored track', () => {
    expect(indexFromParsed(track({ matrix: [0, 65536, 0, -65536, 0, 0, 0, 0, 1073741824] })).rotated).toBe(true);
    expect(indexFromParsed(track({ matrix: [-65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824] })).rotated).toBe(true);
    expect(indexFromParsed(track({ matrix: null })).rotated).toBe(false);
  });
  it('editShift and isIdentityMatrix', () => {
    expect(editShift([], 1000, 90000)).toEqual({ shift: 0, ok: true });
    expect(editShift([{ segmentDuration: 1000, mediaTime: 9000, rate: 1 }], 1000, 90000)).toEqual({ shift: -0.1, ok: true });
    expect(isIdentityMatrix(ID)).toBe(true);
  });
});

describe('makeFileReader', () => {
  const bytes = new Uint8Array(1000).map((_, i) => i % 256);
  function counted() {
    const blob = new Blob([bytes]);
    const c = { slices: 0 };
    const file = { size: blob.size, slice: (a?: number, b?: number) => { c.slices++; return blob.slice(a, b); } } as unknown as Blob;
    return { file, c };
  }
  it('returns the requested bytes, reading whole blocks', async () => {
    const { file, c } = counted();
    const read = makeFileReader(file, 64);
    for (let k = 0; k < 10; k++) expect([...(await read(10 + k * 5, 5))]).toEqual([0, 1, 2, 3, 4].map((j) => 10 + k * 5 + j));
    expect(c.slices).toBe(1);
    expect([...(await read(60, 10))]).toEqual([60, 61, 62, 63, 64, 65, 66, 67, 68, 69]);
    expect([...(await read(500, 200))].slice(0, 3)).toEqual([500 % 256, 501 % 256, 502 % 256]);
    expect((await read(500, 200)).length).toBe(200);
  });
  it('rejects a read past the end of the file', async () => {
    const { file } = counted();
    await expect(makeFileReader(file, 64)(995, 10)).rejects.toThrow('past the end');
  });
});
