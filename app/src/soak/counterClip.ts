import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { waitForQueue } from '../export/waits';
import { counterBits, counterCells } from './counter';

export interface CounterClipOptions {
  seconds: number; fps: number; width: number; height: number;
  /** A keyframe every this many seconds (sparse keyframes make jumps and reverse blocks expensive). */
  keyframeEverySec: number;
  hue: number; name: string;
  /** Write the movie header after the media data (like many camera files) instead of at the start. */
  moovAtEnd?: boolean;
  /**
   * Ask the encoder for B-frames (reordered frames, like x264 files). Browsers may not produce any: the result's
   * `reordered` says whether the encoder did.
   */
  bFrames?: boolean;
}

export interface CounterClip {
  file: File;
  /** True when the encoder output frames out of presentation order (B-frames); the file then carries ctts offsets. */
  reordered: boolean;
}

interface Chunk { type: 'key' | 'delta'; timestamp: number; duration: number; data: Uint8Array; meta?: EncodedVideoChunkMetadata }

/** An H.264 MP4 whose frame i shows i as a row of black and white squares (and as digits). Dev pages only. */
export async function makeCounterClip(o: CounterClipOptions): Promise<CounterClip> {
  const chunks: Chunk[] = [];
  let failure: unknown = null;
  const enc = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      chunks.push({ type: chunk.type, timestamp: chunk.timestamp, duration: chunk.duration ?? Math.round(1e6 / o.fps), data, meta });
    },
    error: (e) => { failure = e; },
  });
  const plain: VideoEncoderConfig = { codec: 'avc1.640028', width: o.width, height: o.height, framerate: o.fps, bitrate: 6_000_000, avc: { format: 'avc' } };
  // B-frames: the quality latency mode allows frame reordering; a hardware encoder is more likely to use it.
  const bConfigs: VideoEncoderConfig[] = [
    { ...plain, latencyMode: 'quality', bitrateMode: 'variable', hardwareAcceleration: 'prefer-hardware' },
    { ...plain, latencyMode: 'quality', bitrateMode: 'variable' },
  ];
  let config = plain;
  if (o.bFrames) {
    for (const c of bConfigs) {
      const s = await VideoEncoder.isConfigSupported(c).catch(() => null);
      if (s?.supported) { config = c; break; }
    }
  }
  enc.configure(config);
  const canvas = new OffscreenCanvas(o.width, o.height);
  const ctx = canvas.getContext('2d')!;
  const cells = counterCells(o.width, o.height);
  const total = Math.max(1, Math.round(o.seconds * o.fps));
  const keyEvery = Math.max(1, Math.round(o.keyframeEverySec * o.fps));
  try {
    for (let i = 0; i < total; i++) {
      if (failure) throw failure;
      ctx.fillStyle = `hsl(${(o.hue + i * 3) % 360}, 55%, 35%)`;
      ctx.fillRect(0, 0, o.width, o.height);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(o.height / 4)}px sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i), o.width * 0.08, o.height * 0.55);
      const bits = counterBits(i);
      cells.forEach((c, b) => { ctx.fillStyle = bits[b] ? '#ffffff' : '#000000'; ctx.fillRect(c.x, c.y, c.size, c.size); });
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / o.fps), duration: Math.round(1e6 / o.fps) });
      enc.encode(frame, { keyFrame: i % keyEvery === 0 });
      frame.close();
      await waitForQueue(enc, 8);
    }
    await enc.flush();
    if (failure) throw failure;
  } finally {
    if (enc.state !== 'closed') enc.close();
  }
  // Chunks arrive in decode order with presentation timestamps. With reordering, decode times are the sorted
  // presentation times moved back by the largest reorder delay, and the offset behaviour starts them at 0 (so the
  // presentation times start one delay later; mp4-muxer writes no edit list).
  const reordered = chunks.some((c, k) => k > 0 && c.timestamp < chunks[k - 1].timestamp);
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    // No frameRate: mp4-muxer would then use the frame rate as the timescale; the default 57600 is like real files.
    target, video: { codec: 'avc', width: o.width, height: o.height },
    fastStart: o.moovAtEnd ? false : 'in-memory', firstTimestampBehavior: reordered ? 'offset' : 'strict',
  });
  const sorted = chunks.map((c) => c.timestamp).sort((a, b) => a - b);
  const delay = reordered ? Math.max(0, ...chunks.map((c, k) => sorted[k] - c.timestamp)) : 0;
  chunks.forEach((c, k) => {
    const cto = reordered ? c.timestamp - (sorted[k] - delay) : undefined;
    muxer.addVideoChunkRaw(c.data, c.type, c.timestamp, c.duration, c.meta, cto);
  });
  muxer.finalize();
  return { file: new File([target.buffer], o.name, { type: 'video/mp4' }), reordered };
}
