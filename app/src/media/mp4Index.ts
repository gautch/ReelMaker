import { orderSamples, type Mp4Index } from './fastDecode';

/** One sample as the MP4 sample table stores it: decode order, times in media timescale units. */
export interface ParsedSample { cts: number; dts: number; duration: number; offset: number; size: number; isSync: boolean }
/** One edit list entry: segmentDuration in the movie timescale, mediaTime in the media timescale (-1 = empty edit). */
export interface ParsedEdit { segmentDuration: number; mediaTime: number; rate: number }
/** What the browser reader (mp4Read.ts) extracts from the first video track. */
export interface ParsedTrack {
  codec: string; codedWidth: number; codedHeight: number; displayWidth: number; displayHeight: number;
  matrix: readonly number[] | null;
  movieTimescale: number; mediaTimescale: number;
  edits: readonly ParsedEdit[];
  fragmented: boolean;
  description: Uint8Array | null;
  samples: readonly ParsedSample[];
}

/**
 * The shift (seconds) that puts sample times on the video element's timeline: leading empty edits delay the clip,
 * one plain edit (rate 1) starts it at its media time. Anything else is not handled (ok false).
 */
export function editShift(edits: readonly ParsedEdit[], movieTimescale: number, mediaTimescale: number): { shift: number; ok: boolean } {
  let shift = 0;
  let i = 0;
  while (i < edits.length && edits[i].mediaTime === -1) { shift += edits[i].segmentDuration / movieTimescale; i++; }
  const rest = edits.slice(i);
  if (rest.length === 0) return { shift, ok: true };
  if (rest.length > 1 || rest[0].rate !== 1) return { shift, ok: false };
  return { shift: shift - rest[0].mediaTime / mediaTimescale, ok: true };
}

/** True for a missing matrix or the identity (no rotation, no mirroring). Values are 16.16 fixed point. */
export function isIdentityMatrix(m: readonly number[] | null): boolean {
  if (!m) return true;
  return m[0] === 65536 && m[1] === 0 && m[3] === 0 && m[4] === 65536;
}

export function indexFromParsed(p: ParsedTrack): Mp4Index {
  const ts = p.mediaTimescale > 0 ? p.mediaTimescale : 1;
  const { shift, ok } = editShift(p.edits, p.movieTimescale > 0 ? p.movieTimescale : ts, ts);
  const { samples, decodeOrder } = orderSamples(p.samples.map((s) => ({
    pts: s.cts / ts + shift, dts: s.dts / ts + shift, duration: s.duration / ts, offset: s.offset, size: s.size, key: s.isSync,
  })));
  return {
    codec: p.codec, codedWidth: p.codedWidth, codedHeight: p.codedHeight, displayWidth: p.displayWidth, displayHeight: p.displayHeight,
    rotated: !isIdentityMatrix(p.matrix), fragmented: p.fragmented, editListOk: ok, description: p.description,
    timescale: ts, samples, decodeOrder,
  };
}

export type ReadBytes = (offset: number, size: number) => Promise<Uint8Array>;

/**
 * Reads sample bytes through one cached block (default 4 MB), so consecutive samples cost one file read. The
 * returned view is only valid until the next call (EncodedVideoChunk copies its data). Not safe for concurrent
 * calls: each decoder slot gets its own reader.
 */
export function makeFileReader(file: Blob, blockBytes = 4 * 1024 * 1024): ReadBytes {
  let block: { start: number; bytes: Uint8Array } | null = null;
  return async (offset, size) => {
    if (offset < 0 || offset + size > file.size) throw new Error('sample past the end of the file');
    if (size > blockBytes) return new Uint8Array(await file.slice(offset, offset + size).arrayBuffer());
    if (!block || offset < block.start || offset + size > block.start + block.bytes.length) {
      block = { start: offset, bytes: new Uint8Array(await file.slice(offset, Math.min(file.size, offset + blockBytes)).arrayBuffer()) };
    }
    return block.bytes.subarray(offset - block.start, offset - block.start + size);
  };
}
