/**
 * Pure rules of the fast video decode path (export only): which source frame a time shows, how samples are
 * ordered, whether a clip qualifies, and the report line. No browser APIs, so all of it runs in node tests.
 */

/** One video sample. Times are seconds on the video element's timeline (the edit list already applied). */
export interface IndexedSample {
  pts: number; dts: number; duration: number;
  offset: number; size: number;
  key: boolean;
  /** Position in decode (file) order. */
  decode: number;
}

export interface Mp4Index {
  codec: string;
  codedWidth: number; codedHeight: number;
  displayWidth: number; displayHeight: number;
  rotated: boolean;
  fragmented: boolean;
  /** False when the edit list is more than leading empty edits plus one plain edit. */
  editListOk: boolean;
  /** The avcC payload (VideoDecoderConfig.description). */
  description: Uint8Array | null;
  /** The track's media timescale (ticks per second); the seek path rounds seek times to it (seekFrameIndex). */
  timescale: number;
  /** Sorted by presentation time. */
  samples: IndexedSample[];
  /** decodeOrder[d] = the index in `samples` of the sample at decode position d. */
  decodeOrder: number[];
}

/** A time within a microsecond after a frame start counts as that frame (microsecond timestamps). */
export const PTS_EPS = 1e-6;
export const MIN_SAMPLES = 3;
export const SEEK_SELECTED = 'seek path selected';

/** The chunk and VideoFrame timestamp (microseconds) of a sample. */
export function ptsUs(s: { pts: number }): number {
  return Math.round(s.pts * 1e6);
}

/**
 * The frame a video element shows at media time t: the sample with the greatest presentation time <= t.
 * Before the first frame the first frame; an empty list gives -1. `samples` must be sorted by pts.
 */
export function frameIndexAt(samples: readonly { pts: number }[], t: number): number {
  if (samples.length === 0) return -1;
  let lo = 0, hi = samples.length; // first index whose pts is after t
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].pts <= t + PTS_EPS) lo = mid + 1; else hi = mid;
  }
  return Math.max(0, lo - 1);
}

/**
 * The frame the seek path (a video element seeked to t) shows. Chrome's demuxer rounds the seek time to the track's
 * timescale and starts decoding at the last keyframe at or before that tick, so when the rounded time reaches a
 * keyframe after the frame at t (t within half a tick before it), the element shows that keyframe. Measured in
 * Chrome with an mp4-muxer clip (timescale = frame rate): at 10 fps, keyframe at 2.0 s, t = 1.95 shows the keyframe
 * and t = 1.949 the frame at 1.9. With a fine timescale this only matters within half a tick of a keyframe.
 */
export function seekFrameIndex(ix: Pick<Mp4Index, 'samples' | 'timescale'>, t: number): number {
  const i = frameIndexAt(ix.samples, t);
  if (i < 0 || !(ix.timescale > 0)) return i;
  const k = frameIndexAt(ix.samples, Math.round(t * ix.timescale) / ix.timescale);
  for (let j = k; j > i; j--) if (ix.samples[j].key) return j;
  return i;
}

/** Samples in decode (file) order -> sorted by presentation time, each remembering its decode position. */
export function orderSamples(decodeOrdered: readonly Omit<IndexedSample, 'decode'>[]): { samples: IndexedSample[]; decodeOrder: number[] } {
  const samples = decodeOrdered.map((s, decode) => ({ ...s, decode })).sort((a, b) => a.pts - b.pts || a.decode - b.decode);
  const decodeOrder = new Array<number>(samples.length);
  samples.forEach((s, i) => { decodeOrder[s.decode] = i; });
  return { samples, decodeOrder };
}

const CODEC_NAMES: Record<string, string> = {
  avc1: 'h264', avc3: 'h264 (avc3)', hvc1: 'hevc', hev1: 'hevc', vp09: 'vp9', vp08: 'vp8', av01: 'av1',
};

/** A short readable codec name from a codec string such as 'hvc1.1.6.L93.B0'. */
export function codecName(codec: string): string {
  const p = codec.split('.')[0].toLowerCase();
  return CODEC_NAMES[p] ?? (p || 'unknown');
}

const MP4_EXT = /\.(mp4|m4v|mov)$/i;
const MP4_MIME = /^video\/(mp4|quicktime|x-m4v)$/i;

/** MP4 or MOV: by the file type when the browser gives one, else by the extension. */
export function isMp4Container(name: string, mime: string): boolean {
  if (/^video\//i.test(mime)) return MP4_MIME.test(mime);
  return MP4_EXT.test(name);
}

export type Verdict = { ok: true } | { ok: false; reason: string };
export interface QualifyInput { name: string; mime: string; width: number; height: number; index: Mp4Index | null; readError: string | null }

/** Whether the fast path can decode this clip; otherwise the reason shown in the report. First failing rule wins. */
export function qualifyClip(q: QualifyInput): Verdict {
  const no = (reason: string): Verdict => ({ ok: false, reason });
  if (!isMp4Container(q.name, q.mime)) return no('not MP4 or MOV');
  if (q.readError !== null) return no(`cannot read file (${q.readError})`);
  const ix = q.index;
  if (!ix) return no('no video track');
  if (ix.fragmented) return no('fragmented MP4');
  if (!/^avc1(\.|$)/i.test(ix.codec)) return no(`codec ${codecName(ix.codec)}`);
  if (!ix.description || ix.description.length < 7 || ix.description[0] !== 1) return no('missing H.264 setup (avcC)');
  if (ix.samples.length < MIN_SAMPLES) return no('too few frames');
  if (ix.decodeOrder.length !== ix.samples.length) return no('incomplete index');
  for (const s of ix.samples) {
    if (!(s.size > 0) || !(s.offset >= 0) || !Number.isFinite(s.pts) || !Number.isFinite(s.dts)) return no('incomplete index');
  }
  for (let i = 1; i < ix.samples.length; i++) {
    if (ptsUs(ix.samples[i]) <= ptsUs(ix.samples[i - 1])) return no('duplicate frame times');
  }
  if (!ix.samples[ix.decodeOrder[0]].key) return no('no keyframe at start');
  if (ix.rotated) return no('rotated video');
  if (!ix.editListOk) return no('edit list');
  if (ix.displayWidth !== q.width || ix.displayHeight !== q.height) {
    return no(`size ${ix.displayWidth}x${ix.displayHeight} differs from ${q.width}x${q.height}`);
  }
  return { ok: true };
}

export interface ClipDecode { id: string; name: string; fast: boolean; reason: string | null }

/** "Fast video decode: N of M clips." plus the clips on the seek path and why; null without video clips. */
export function formatDecodeReport(clips: readonly ClipDecode[]): string | null {
  if (clips.length === 0) return null;
  if (clips.every((c) => !c.fast && c.reason === SEEK_SELECTED)) return 'Fast video decode: off (seek path selected).';
  const fast = clips.filter((c) => c.fast).length;
  const head = `Fast video decode: ${fast} of ${clips.length} clip${clips.length === 1 ? '' : 's'}`;
  const slow = clips.filter((c) => !c.fast).map((c) => `${c.name} (${c.reason ?? 'unknown'})`);
  return slow.length ? `${head}. Seek path: ${slow.join(', ')}.` : `${head}.`;
}
