// Dev-only soak test: renders a synthetic project through the real exportProject and reports long-run behaviour.
import { analyze } from '../analysis/analyze';
import { computePeaks } from '../audio/peaks';
import { exportProject } from '../export/exportProject';
import type { VideoDecodeMode } from '../media/exportDecode';
import { formatDecodeReport } from '../media/fastDecode';
import { importFiles } from '../media/import';
import type { MediaItem } from '../media/mediaTypes';
import { releaseMedia } from '../media/sources';
import { presetReaction } from '../model/reactionPresets';
import { defaultProject, type Project, type Ratio } from '../model/types';
import { useStore, type AudioState } from '../state/store';
import { makeCounterClip } from './counterClip';
import { createCountingDir, type CountingDir, type DirLike } from './sink';
import { trendSummary, type FrameSample } from './trend';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const out = $<HTMLPreElement>('out');
const status = $<HTMLPreElement>('status');
const runBtn = $<HTMLButtonElement>('run');
const cancelBtn = $<HTMLButtonElement>('cancel');
const log = (s: string) => { out.textContent += s + '\n'; };
const mb = (b: number | null) => (b === null ? 'n/a' : (b / 1048576).toFixed(1) + ' MB');

const BPM = 140;
const RATE = 44100;
const FILE = 'soak.mp4';

// ---- synthetic song ----------------------------------------------------------------------------------------------

function syntheticSong(seconds: number): AudioBuffer {
  const len = Math.round(seconds * RATE);
  const buf = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: RATE });
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  const beat = 60 / BPM;
  // Long bass tone under everything (slowly changing note per bar).
  for (let i = 0; i < len; i++) {
    const t = i / RATE;
    const bar = Math.floor(t / (beat * 4));
    const hz = [55, 55, 65.4, 49][bar % 4];
    const v = 0.15 * Math.sin(2 * Math.PI * hz * t);
    L[i] = v; R[i] = v;
  }
  let seed = 1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const nBeats = Math.floor(seconds / beat);
  for (let b = 0; b < nBeats; b++) {
    // Kick on every beat.
    const k0 = Math.round(b * beat * RATE);
    let ph = 0;
    for (let n = 0; n < 0.15 * RATE && k0 + n < len; n++) {
      const tt = n / RATE;
      ph += (2 * Math.PI * (50 + 90 * Math.exp(-tt * 40))) / RATE;
      const v = 0.8 * Math.sin(ph) * Math.exp(-tt * 22);
      L[k0 + n] += v; R[k0 + n] += v;
    }
    // Noise burst on the off-beat.
    const n0 = Math.round((b + 0.5) * beat * RATE);
    for (let n = 0; n < 0.06 * RATE && n0 + n < len; n++) {
      const env = Math.exp(-(n / RATE) * 60);
      L[n0 + n] += 0.35 * (rnd() * 2 - 1) * env;
      R[n0 + n] += 0.35 * (rnd() * 2 - 1) * env;
    }
  }
  return buf;
}

// ---- synthetic media ---------------------------------------------------------------------------------------------

function canvasBlob(c: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), type));
}

async function syntheticImages(count: number): Promise<File[]> {
  const files: File[] = [];
  const c = document.createElement('canvas');
  c.width = 1920; c.height = 1080;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < count; i++) {
    const g = ctx.createLinearGradient(0, 0, 1920, 1080);
    g.addColorStop(0, `hsl(${i * 60}, 70%, 35%)`);
    g.addColorStop(1, `hsl(${i * 60 + 120}, 70%, 60%)`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1920, 1080);
    ctx.fillStyle = '#fff'; ctx.font = '700 360px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), 960, 540);
    files.push(new File([await canvasBlob(c, 'image/png')], `soak-${i + 1}.png`, { type: 'image/png' }));
  }
  return files;
}

async function syntheticVideo(seconds: number, keyframeMs: number): Promise<File | null> {
  if (typeof MediaRecorder === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 1280; c.height = 720;
  if (typeof c.captureStream !== 'function') return null;
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) return null;
  const ctx = c.getContext('2d')!;
  const stream = c.captureStream(30);
  let timer: ReturnType<typeof setInterval> | null = null;
  let rec: MediaRecorder | null = null;
  try {
  // Every seek decodes from the previous keyframe, so the keyframe interval sets the cost of a video frame in export.
  // Chrome's recorder otherwise emits very few keyframes; phone and camera files usually have one every 0.5-2 s.
  const opts: MediaRecorderOptions & { videoKeyFrameIntervalDuration?: number } = { mimeType: type, videoBitsPerSecond: 4_000_000 };
  if (keyframeMs > 0) opts.videoKeyFrameIntervalDuration = keyframeMs;
  rec = new MediaRecorder(stream, opts);
  const recorder = rec;
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise<void>((res) => { recorder.onstop = () => res(); });
  let f = 0;
  const draw = () => {
    f++;
    ctx.fillStyle = `hsl(${(f * 4) % 360}, 60%, 30%)`; ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = '#ff0'; ctx.beginPath(); ctx.arc(640 + 400 * Math.sin(f / 10), 360, 80, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '700 120px sans-serif'; ctx.fillText(String(f), 60, 160);
  };
  draw();
  recorder.start(250);
  timer = setInterval(draw, 1000 / 30); // setInterval, not requestAnimationFrame: rAF stops in a hidden pane
  await new Promise((r) => setTimeout(r, seconds * 1000));
  clearInterval(timer); timer = null;
  recorder.stop();
  await done;
  return new File(chunks, 'soak-clip.webm', { type: 'video/webm' });
  } finally {
    if (timer !== null) clearInterval(timer);
    if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch { /* already stopped */ } }
    stream.getTracks().forEach((t) => t.stop());
  }
}

/** MediaRecorder WebM has no duration in its header; seeking far past the end makes the browser find it. */
function measuredDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true; v.preload = 'auto';
    const finish = (d: number) => { clearTimeout(timer); v.removeAttribute('src'); v.load(); resolve(d); };
    const timer = setTimeout(() => finish(Number.isFinite(v.duration) ? v.duration : 0), 10000);
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration)) { finish(v.duration); return; }
      v.ondurationchange = () => { if (Number.isFinite(v.duration)) finish(v.duration); };
      v.currentTime = 1e7;
    };
    v.onerror = () => finish(0);
    v.src = url;
  });
}

// ---- memory ------------------------------------------------------------------------------------------------------

interface MemSample { frac: number; bytes: number | null; hidden: boolean }

async function memoryNow(): Promise<number | null> {
  const p = performance as Performance & {
    measureUserAgentSpecificMemory?: () => Promise<{ bytes: number }>;
    memory?: { usedJSHeapSize: number };
  };
  if (self.crossOriginIsolated && p.measureUserAgentSpecificMemory) {
    try { return (await p.measureUserAgentSpecificMemory()).bytes; } catch { /* fall through */ }
  }
  return p.memory?.usedJSHeapSize ?? null;
}

// ---- run ---------------------------------------------------------------------------------------------------------

let abort: AbortController | null = null;
cancelBtn.addEventListener('click', () => abort?.abort());

async function opfsDir(): Promise<DirLike | null> {
  try {
    const root = await navigator.storage.getDirectory();
    return root as unknown as DirLike;
  } catch { return null; }
}

function freeMedia(): void {
  for (const m of useStore.getState().media) { releaseMedia(m.id); URL.revokeObjectURL(m.url); }
  useStore.setState({ media: [] });
}

async function run(): Promise<void> {
  out.textContent = ''; status.textContent = '';
  const secs = Math.max(8, Number($<HTMLInputElement>('secs').value) || 240);
  const fps = Number($<HTMLSelectElement>('fps').value) === 60 ? 60 : 30;
  const ratio = $<HTMLSelectElement>('ratio').value as Ratio;
  const cutsOn = $<HTMLInputElement>('cuts').checked;
  const heavy = $<HTMLInputElement>('heavy').checked;
  const wantVideo = $<HTMLInputElement>('video').checked;
  const wantOpfs = $<HTMLInputElement>('opfs').checked;
  const wantMp4 = $<HTMLInputElement>('mp4').checked;
  const vsecs = Math.max(1, Number($<HTMLInputElement>('vsecs').value) || 4);
  const decode: VideoDecodeMode = $<HTMLSelectElement>('decode').value === 'seek' ? 'seek' : 'auto';
  log(`Soak: ${secs}s @ ${fps}fps ${ratio}, cuts ${cutsOn ? 'on' : 'off'}, Heavy ${heavy ? 'on' : 'off'}, video decode ${decode}`);
  log(`UA: ${navigator.userAgent}`);

  freeMedia(); // also done when a run ends; kept here in case a previous run died early

  const tSetup = performance.now();
  status.textContent = 'Generating song...';
  const buffer = syntheticSong(secs);
  const L = buffer.getChannelData(0), R = buffer.getChannelData(1);
  const peaks = computePeaks([L, R], RATE);
  const mono = new Float32Array(L.length);
  for (let i = 0; i < mono.length; i++) mono[i] = (L[i] + R[i]) / 2;
  status.textContent = 'Analyzing...';
  await new Promise((r) => setTimeout(r, 0));
  const analysis = analyze(mono, RATE);
  log(`Analysis: ${analysis.detected.bpm.toFixed(1)} BPM detected, ${analysis.hits.kick.length} kicks, ${analysis.hits.snare.length} snares, ${Math.round(analysis.analysisMs)} ms`);

  status.textContent = 'Generating media...';
  const files = await syntheticImages(6);
  const keyframeMs = Math.max(0, Number($<HTMLInputElement>('keyframe').value) || 0);
  const video = !wantVideo ? null : wantMp4
    ? (await makeCounterClip({ seconds: vsecs, fps: 30, width: 1280, height: 720, keyframeEverySec: keyframeMs > 0 ? keyframeMs / 1000 : 2, hue: 200, name: 'soak-clip.mp4' })).file
    : await syntheticVideo(vsecs, keyframeMs);
  if (video) files.push(video);
  const { items, rejected } = await importFiles(files);
  for (const r of rejected) log(`Rejected ${r.name}: ${r.reason}`);
  const media: MediaItem[] = [];
  for (const it of items) {
    if (it.kind === 'video' && !Number.isFinite(it.outPoint)) {
      const d = (await measuredDuration(it.url)) || 4;
      media.push({ ...it, duration: d, outPoint: d });
    } else media.push(it);
  }
  const hasVideo = media.some((m) => m.kind === 'video');
  const directionOn = $<HTMLInputElement>('direction').checked && hasVideo;
  log(`Media: ${media.map((m) => `${m.name} ${m.width}x${m.height}${m.kind === 'video' ? ` ${m.duration.toFixed(2)}s, source ${m.sourceFps ?? 'unknown'} fps` : ''}`).join(', ')}`);
  log(`Direction ${directionOn ? 'on' : 'off'}${!hasVideo ? ' (no video)' : ''}${hasVideo ? `, video keyframes ${keyframeMs > 0 ? `every ${keyframeMs} ms` : 'encoder default'}` : ''}`);

  const audio: AudioState = { fileName: 'soak.wav', duration: buffer.duration, sampleRate: RATE, peaks, buffer, file: new File([], 'soak.wav') };
  const project: Project = {
    ...defaultProject,
    tempo: { bpm: BPM, offset: 0 },
    clip: { start: 0, length: 'full' },
    background: { ...defaultProject.background, mediaId: media[0]?.id ?? null },
    cuts: { enabled: cutsOn, pool: media.map((m) => m.id), every: 'bar', minGap: 1, order: 'shuffle', seed: 1, playback: 'running' },
    direction: { enabled: directionOn, every: '2bars', minGap: 1 },
    reaction: presetReaction(heavy ? 'heavy' : 'subtle'),
  };
  useStore.setState({ audio, media, analysis, project });
  log(`Setup: ${((performance.now() - tSetup) / 1000).toFixed(1)} s`);

  const backing = wantOpfs ? await opfsDir() : null;
  if (wantOpfs && !backing) log('Private file system unavailable; data is discarded.');
  if (backing) await backing.removeEntry(FILE).catch(() => undefined);
  const sink: CountingDir = createCountingDir(backing ?? undefined);
  log(`Sink: ${backing ? 'OPFS (real FileSystemWritableFileStream)' : 'counting only (data discarded)'}`);

  const decodeReport = { line: null as string | null };
  abort = new AbortController();
  cancelBtn.disabled = false;
  const samples: FrameSample[] = [];
  const mem: MemSample[] = [];
  let frac = 0, total = 0, frame = 0, lastPaint = 0;
  let hiddenSamples = 0, sampleCount = 0, progressCount = 0, hiddenProgress = 0;
  const t0 = performance.now();
  const takeMem = async () => {
    const hidden = document.hidden;
    sampleCount++; if (hidden) hiddenSamples++;
    mem.push({ frac, bytes: await memoryNow(), hidden });
  };
  await takeMem();
  // Self-scheduling: the next sample starts a second after the previous one finished, so calls never overlap.
  let sampling = true;
  const memLoop = (async () => {
    while (sampling) {
      await new Promise((r) => setTimeout(r, 1000));
      if (sampling) await takeMem();
    }
  })();
  let error: unknown = null;
  try {
    await exportProject({
      project, audio, media, ratios: [ratio], fps, fadeOutSec: 0.5,
      dir: sink.dir as unknown as FileSystemDirectoryHandle,
      fileNames: { '9:16': FILE, '16:9': FILE },
      signal: abort.signal,
      videoDecode: decode, onDecodeReport: (c) => { decodeReport.line = formatDecodeReport(c); },
      onProgress: (p) => {
        const now = performance.now();
        samples.push({ frame: p.frame, t: now });
        progressCount++; if (document.hidden) hiddenProgress++; // counted here too: timers are throttled in a hidden tab
        frac = p.fraction; total = p.total; frame = p.frame;
        if (now - lastPaint > 250) {
          lastPaint = now;
          status.textContent = `Frame ${frame}/${total} (${(frac * 100).toFixed(1)}%), ${((now - t0) / 1000).toFixed(1)} s, ${mb(p.bytes)}${document.hidden ? ' [hidden]' : ''}`;
        }
      },
    });
  } catch (e) {
    error = e;
  } finally {
    sampling = false;
    await memLoop;
    await takeMem();
    abort = null;
    cancelBtn.disabled = true;
  }
  const ms = performance.now() - t0;
  status.textContent = error ? 'Stopped.' : 'Done.';

  if (error) {
    const e = error as Error;
    if (e.name === 'AbortError') log(`Cancelled after ${(ms / 1000).toFixed(1)} s at frame ${frame}/${total}`);
    else log(`ERROR after ${(ms / 1000).toFixed(1)} s at frame ${frame}/${total}: ${e.name}: ${e.message}`);
    if (e.name !== 'AbortError' && e.stack) log(e.stack);
  } else {
    log(`Export only (setup and analysis excluded): ${(ms / 1000).toFixed(1)} s for ${secs} s of video = ${(ms / 1000 / secs).toFixed(2)}x clip length (${total} frames)`);
  }
  // Start-up (typeface, audio resample, encoder set-up, first decodes) is reported apart so it does not mask a trend.
  if (samples.length) log(`Start-up to first frame: ${((samples[0].t - t0) / 1000).toFixed(2)} s`);
  const tr = trendSummary(samples, total || frame);
  log('');
  log('Trend (ms per frame):');
  log('  range       ms/frame');
  for (const b of tr.buckets) log(`  ${String(Math.round(b.fromPct)).padStart(3)}-${String(Math.round(b.toPct)).padEnd(4)}%  ${b.msPerFrame.toFixed(2).padStart(8)}`);
  log(`  first 5%: ${tr.firstMs.toFixed(2)} ms, last 5%: ${tr.lastMs.toFixed(2)} ms, ratio ${tr.ratio.toFixed(2)}${tr.ratio > 1.3 ? '  <-- slowdown over time' : ''}`);

  const known = mem.filter((m) => m.bytes !== null) as { frac: number; bytes: number; hidden: boolean }[];
  log('');
  if (known.length) {
    log(`Memory (${self.crossOriginIsolated ? 'measureUserAgentSpecificMemory' : 'usedJSHeapSize'}): start ${mb(known[0].bytes)}, peak ${mb(Math.max(...known.map((m) => m.bytes)))}, final ${mb(known[known.length - 1].bytes)}`);
    const curve: string[] = [];
    for (let k = 0; k <= 10; k++) {
      const target = k / 10;
      let best = known[0];
      for (const m of known) if (Math.abs(m.frac - target) < Math.abs(best.frac - target)) best = m;
      curve.push(`${k * 10}%:${(best.bytes / 1048576).toFixed(0)}`);
    }
    log(`  curve (MB): ${curve.join(' ')}`);
  } else log('Memory: not available in this browser');
  log(`Samples: ${sampleCount} memory samples, ${hiddenSamples} while the tab was hidden; ${progressCount} progress callbacks, ${hiddenProgress} while hidden`);
  log(`Output: ${mb(sink.bytes())} (${sink.bytes()} bytes, ${sink.written()} bytes written incl. patches)`);
  log(decodeReport.line ?? 'Fast video decode: no video in this run');

  if (backing) await backing.removeEntry(FILE).catch(() => undefined);
}

runBtn.addEventListener('click', () => {
  runBtn.disabled = true;
  run().catch((e: Error) => log(`ERROR: ${e.name}: ${e.message}\n${e.stack ?? ''}`)).finally(() => { freeMedia(); runBtn.disabled = false; });
});
