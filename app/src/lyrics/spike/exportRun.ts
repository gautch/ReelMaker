import { encodeClip } from '../../export/encode';
import { renderFrame, type BackgroundLayer } from '../../renderer/renderFrame';
import type { FrameState } from '../../engine/frameState';
import { percentile } from '../../analysis/dsp/util';
import { drawTextLayer } from '../composite';
import type { TextRenderer } from '../text3d';
import { intensityAt, lineAt, type IntensityMode } from './schedule';

export type Background = 'image' | 'green' | 'black';

export interface RunOptions {
  renderer: TextRenderer;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  background: Background;
  intensity: IntensityMode;
  onProgress?: (fraction: number) => void;
}

export interface Stats { median: number; p95: number }
export interface RunResult {
  blob: Blob;
  totalSec: number;
  ratio: number;
  three: Stats;
  drawImage: Stats;
  encode: Stats;
  peakHeapMB: number | null;
}

const stat = (a: number[]): Stats => ({ median: percentile(a, 0.5), p95: percentile(a, 0.95) });

// Click once per second on a quiet tone, so a lyric change can be checked against the audio by ear.
export function syntheticAudio(seconds: number): AudioBuffer {
  const rate = 44100;
  const buf = new AudioBuffer({ length: seconds * rate, numberOfChannels: 2, sampleRate: rate });
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = Math.sin((2 * Math.PI * (220 + c * 3) * i) / rate) * 0.05 + (i % rate < rate / 40 ? 0.5 : 0);
  }
  return buf;
}

export function backgroundLayer(kind: Background, width: number, height: number): BackgroundLayer {
  const c = new OffscreenCanvas(width, height);
  const g = c.getContext('2d')!;
  if (kind === 'image') {
    const grad = g.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#1b2a49');
    grad.addColorStop(0.5, '#7a4e8a');
    grad.addColorStop(1, '#d98a3d');
    g.fillStyle = grad;
  } else g.fillStyle = kind === 'green' ? '#00FF00' : '#000000';
  g.fillRect(0, 0, width, height);
  return { source: c, width, height, alpha: 1 };
}

const FS = { focus: { x: 0.5, y: 0.5 }, zoom: 0, darken: 0, flash: 0 } as unknown as FrameState;

// The same drawing the export uses, usable on its own so the determinism check can call it directly.
export function drawLyricFrame(ctx: OffscreenCanvasRenderingContext2D, o: Omit<RunOptions, 'onProgress'>, bg: BackgroundLayer, t: number): void {
  renderFrame(ctx, o.width, o.height, FS, [bg], [], {
    draw: (c) => {
      o.renderer.draw(lineAt(t, o.durationSec), intensityAt(t, o.intensity), t);
      drawTextLayer(c, o.renderer.canvas);
    },
  });
}

export async function runExport(o: RunOptions): Promise<RunResult> {
  const bg = backgroundLayer(o.background, o.width, o.height);
  const three: number[] = [];
  const drawImage: number[] = [];
  const encode: number[] = [];
  let peakHeap = 0;
  let prevEnd = -1;
  o.renderer.debug.finish = true; // measurement only
  o.renderer.debug.noBloom = o.background === 'green'; // glow cannot be keyed out of a green screen
  const t0 = performance.now();
  const blob = await encodeClip({
    width: o.width, height: o.height, fps: o.fps, durationSec: o.durationSec,
    audio: { buffer: syntheticAudio(o.durationSec), startSec: 0, fadeOutSec: 0.5 },
    target: { kind: 'memory' },
    drawFrame: (ctx, t, index) => {
      const start = performance.now();
      if (prevEnd >= 0) encode.push(start - prevEnd); // time spent outside drawFrame: VideoFrame, encode, queue wait
      let threeMs = 0;
      let drawMs = 0;
      renderFrame(ctx, o.width, o.height, FS, [bg], [], {
        draw: (c) => {
          const a = performance.now();
          o.renderer.draw(lineAt(t, o.durationSec), intensityAt(t, o.intensity), t);
          const b = performance.now();
          drawTextLayer(c, o.renderer.canvas);
          threeMs = b - a;
          drawMs = performance.now() - b;
        },
      });
      three.push(threeMs);
      drawImage.push(drawMs);
      const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
      if (heap && heap > peakHeap) peakHeap = heap;
      prevEnd = performance.now();
      if (index % 30 === 0) o.onProgress?.(t / o.durationSec);
    },
  });
  o.renderer.debug.finish = false;
  o.renderer.debug.noBloom = false;
  const totalSec = (performance.now() - t0) / 1000;
  return { blob: blob!, totalSec, ratio: totalSec / o.durationSec, three: stat(three), drawImage: stat(drawImage), encode: stat(encode), peakHeapMB: peakHeap ? peakHeap / 1048576 : null };
}

export function formatRun(r: RunResult): string {
  const pair = (s: Stats) => `${s.median.toFixed(1)}/${s.p95.toFixed(1)}`;
  const heap = r.peakHeapMB ? `, peak JS heap ${r.peakHeapMB.toFixed(0)} MB` : '';
  return `${r.totalSec.toFixed(1)} s (${r.ratio.toFixed(2)}x clip) | per frame ms median/p95: three ${pair(r.three)}, drawImage ${pair(r.drawImage)}, encode+wait ${pair(r.encode)}${heap}`;
}

// Determinism: draw frames fresh and again after drawing other frames first; the pixels must match.
export function determinism(o: Omit<RunOptions, 'onProgress'>, frames: number[]): number {
  const bg = backgroundLayer(o.background, o.width, o.height);
  const grab = (ctx: OffscreenCanvasRenderingContext2D) => ctx.getImageData(0, 0, o.width, o.height).data;
  const ctx = new OffscreenCanvas(o.width, o.height).getContext('2d', { willReadFrequently: true })!;
  const first = frames.map((f) => {
    drawLyricFrame(ctx, o, bg, f / o.fps);
    return grab(ctx).slice();
  });
  for (let i = 0; i < 40; i++) drawLyricFrame(ctx, o, bg, (i * 7) / o.fps); // disturb any hidden state
  let worst = 0;
  frames.forEach((f, k) => {
    drawLyricFrame(ctx, o, bg, f / o.fps);
    const now = grab(ctx);
    let sum = 0;
    for (let i = 0; i < now.length; i++) sum += Math.abs(now[i] - first[k][i]);
    worst = Math.max(worst, sum / now.length);
  });
  return worst; // mean absolute difference per channel value, 0..255
}

// Probe only: can this browser encode VP9 with an alpha channel, and does a short encode run?
export async function webmAlphaProbe(width: number, height: number, renderer: TextRenderer): Promise<string> {
  const config = { codec: 'vp09.00.10.08', width, height, bitrate: 4_000_000, framerate: 30, alpha: 'keep' as const };
  const s = await VideoEncoder.isConfigSupported(config);
  if (!s.supported) return 'VP9 with alpha: not supported by this browser';
  let bytes = 0;
  let chunks = 0;
  let error = '';
  const enc = new VideoEncoder({ output: (c) => { bytes += c.byteLength; chunks++; }, error: (e) => { error = e.message; } });
  enc.configure(config);
  for (let i = 0; i < 90; i++) {
    renderer.draw('HOLD ON', 1, i / 30);
    const f = new VideoFrame(renderer.canvas, { timestamp: Math.round((i * 1e6) / 30), alpha: 'keep' });
    enc.encode(f, { keyFrame: i % 30 === 0 });
    f.close();
  }
  await enc.flush();
  enc.close();
  return error
    ? `VP9 with alpha: encoder error: ${error}`
    : `VP9 with alpha: supported, 90 frames encoded into ${chunks} chunks, ${(bytes / 1e6).toFixed(2)} MB (no WebM muxer in the project, so no file written)`;
}
