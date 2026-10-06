import { Muxer, ArrayBufferTarget, FileSystemWritableFileStreamTarget } from 'mp4-muxer';
import { resampleSlice } from '../audio/resample';
import { waitForQueue } from './waits';

export interface EncodeOptions {
  width: number; height: number; fps: number; durationSec: number;
  audio: { buffer: AudioBuffer; startSec: number; fadeOutSec: number } | null;
  drawFrame: (ctx: OffscreenCanvasRenderingContext2D, tSec: number, index: number) => void | Promise<void>;
  target: { kind: 'memory' } | { kind: 'stream'; stream: FileSystemWritableFileStream };
  onProgress?: (fraction: number, frame: number, total: number) => void;
  signal?: AbortSignal;
}

const AUDIO_RATE = 48000;
const AUDIO_BLOCK = 4800; // 0.1 s

function abortError() { return new DOMException('Aborted', 'AbortError'); }

export async function encodeClip(o: EncodeOptions): Promise<Blob | null> {
  const { width, height, fps, durationSec } = o;
  const videoCodec = fps > 30 ? 'avc1.64002A' : 'avc1.640028';
  const videoConfig: VideoEncoderConfig = {
    codec: videoCodec, width, height, framerate: fps,
    bitrate: fps > 30 ? 16_000_000 : 12_000_000,
  };
  const vSupport = await VideoEncoder.isConfigSupported(videoConfig);
  if (!vSupport.supported) throw new Error('This browser cannot encode H.264 video at this size. Try Chrome or Edge on Windows.');

  let audioBuf: AudioBuffer | null = null;
  let audioConfig: AudioEncoderConfig | null = null;
  if (o.audio) {
    audioBuf = await resampleSlice(o.audio.buffer, o.audio.startSec, durationSec, AUDIO_RATE);
    audioConfig = { codec: 'mp4a.40.2', sampleRate: AUDIO_RATE, numberOfChannels: audioBuf.numberOfChannels, bitrate: 192_000 };
    const aSupport = await AudioEncoder.isConfigSupported(audioConfig);
    if (!aSupport.supported) throw new Error('This browser cannot encode AAC audio.');
  }

  const memory = o.target.kind === 'memory';
  const target = o.target.kind === 'memory' ? new ArrayBufferTarget() : new FileSystemWritableFileStreamTarget(o.target.stream);
  const muxer = new Muxer({
    target: target as ArrayBufferTarget,
    video: { codec: 'avc', width, height, frameRate: fps },
    audio: audioConfig ? { codec: 'aac', numberOfChannels: audioConfig.numberOfChannels, sampleRate: AUDIO_RATE } : undefined,
    fastStart: memory ? 'in-memory' : false,
  });

  let encoderError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { encoderError = e; },
  });
  videoEncoder.configure(videoConfig);

  let audioEncoder: AudioEncoder | null = null;
  try {
  if (audioConfig) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (e) => { encoderError = e; },
    });
    audioEncoder.configure(audioConfig);
  }

  let audioFrameOffset = 0;
  const totalAudioFrames = audioBuf ? audioBuf.length : 0;
  const fade = o.audio?.fadeOutSec ?? 0;
  const pumpAudio = (upToSec: number) => {
    if (!audioBuf || !audioEncoder) return;
    const target = Math.min(totalAudioFrames, Math.floor(upToSec * AUDIO_RATE));
    while (audioFrameOffset < target) {
      const n = Math.min(AUDIO_BLOCK, target - audioFrameOffset);
      const ch = audioBuf.numberOfChannels;
      const data = new Float32Array(n * ch);
      for (let c = 0; c < ch; c++) {
        const src = audioBuf.getChannelData(c);
        for (let i = 0; i < n; i++) {
          const frame = audioFrameOffset + i;
          const tLeft = durationSec - frame / AUDIO_RATE;
          const gain = fade > 0 && tLeft < fade ? Math.max(0, tLeft / fade) : 1;
          data[c * n + i] = src[frame] * gain;
        }
      }
      const ad = new AudioData({
        format: 'f32-planar', sampleRate: AUDIO_RATE, numberOfFrames: n, numberOfChannels: ch,
        timestamp: Math.round((audioFrameOffset / AUDIO_RATE) * 1e6), data,
      });
      audioEncoder.encode(ad);
      ad.close();
      audioFrameOffset += n;
    }
  };

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d')!;
  const total = Math.max(1, Math.round(durationSec * fps));
    for (let i = 0; i < total; i++) {
      if (o.signal?.aborted) throw abortError();
      if (encoderError) throw encoderError;
      await o.drawFrame(ctx, i / fps, i);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      videoEncoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      pumpAudio((i + 1) / fps);
      await waitForQueue(videoEncoder, 6, o.signal);
      o.onProgress?.((i + 1) / total, i + 1, total);
    }
    pumpAudio(durationSec);
    await videoEncoder.flush();
    if (audioEncoder) await audioEncoder.flush();
    if (encoderError) throw encoderError;
    muxer.finalize();
  } finally {
    if (videoEncoder.state !== 'closed') videoEncoder.close();
    if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
  }
  return memory ? new Blob([(target as ArrayBufferTarget).buffer], { type: 'video/mp4' }) : null;
}
