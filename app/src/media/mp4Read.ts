import type { Movie } from 'mp4box';
import type { ParsedEdit, ParsedTrack } from './mp4Index';

const CHUNK = 1024 * 1024;

interface BoxRange { start: number; size: number; hdr_size: number }
interface TrakLike {
  samples?: { cts: number; dts: number; duration: number; offset: number; size: number; is_sync: boolean }[];
  mdia?: { minf?: { stbl?: { stsd?: { entries?: unknown[] } } } };
  edts?: { elst?: { entries?: { segment_duration: number; media_time: number; media_rate_integer: number }[] } };
  tkhd?: { matrix?: ArrayLike<number> };
}

/**
 * Reads the first video track's sample table with mp4box.js (loaded on first use, its own chunk). Reads the file in
 * 1 MB pieces from the positions mp4box asks for and stops once the movie header is parsed (with keepMdatData false
 * the media data is not kept). Null when there is no video track; throws on a parse error or a file without a header.
 */
export async function readMp4Track(file: Blob): Promise<ParsedTrack | null> {
  const { createFile, MP4BoxBuffer } = await import('mp4box');
  const iso = createFile(false);
  const st: { info: Movie | null; error: string | null } = { info: null, error: null };
  iso.onReady = (info) => { st.info = info; };
  iso.onError = (_module, message) => { st.error = message; };
  let pos = 0;
  while (!st.info && !st.error && pos < file.size) {
    const end = Math.min(file.size, pos + CHUNK);
    const ab = await file.slice(pos, end).arrayBuffer();
    const next = iso.appendBuffer(MP4BoxBuffer.fromArrayBuffer(ab, pos), end >= file.size);
    pos = Number.isFinite(next) && next > pos ? next : end;
  }
  iso.flush();
  if (st.error) throw new Error(st.error);
  const info = st.info;
  if (!info) throw new Error('no movie header');
  const track = info.videoTracks[0];
  if (!track) return null;
  const trak = iso.getTrackById(track.id) as unknown as TrakLike;
  const entry = (trak.mdia?.minf?.stbl?.stsd?.entries?.[0] ?? {}) as { avcC?: BoxRange; width?: number; height?: number };
  let description: Uint8Array | null = null;
  const avcC = entry.avcC;
  if (avcC && avcC.size > avcC.hdr_size) {
    description = new Uint8Array(await file.slice(avcC.start + avcC.hdr_size, avcC.start + avcC.size).arrayBuffer());
  }
  const edits: ParsedEdit[] = (trak.edts?.elst?.entries ?? []).map((e) => ({
    segmentDuration: Number(e.segment_duration), mediaTime: Number(e.media_time), rate: Number(e.media_rate_integer),
  }));
  const m = trak.tkhd?.matrix;
  return {
    codec: track.codec,
    codedWidth: track.video?.width ?? entry.width ?? 0, codedHeight: track.video?.height ?? entry.height ?? 0,
    displayWidth: Math.round(track.track_width), displayHeight: Math.round(track.track_height),
    matrix: m ? Array.from(m) : null,
    movieTimescale: info.timescale, mediaTimescale: track.timescale,
    edits, fragmented: info.isFragmented, description,
    samples: (trak.samples ?? []).map((s) => ({ cts: s.cts, dts: s.dts, duration: s.duration, offset: s.offset, size: s.size, isSync: s.is_sync })),
  };
}
