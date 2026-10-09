// Dev-only check of the fast video decode path. Each scenario is a list of steps (an export frame, or a bare layer
// time for the jump probes). The steps run once through the seek path (exportLayers without a session) and once
// through the fast path (one ExportDecodeSession, like an export), each in its own pass so the timing and the JS heap
// trend belong to one path. Every layer's picture is identified by its burned-in counter (generated clips) or by
// matching it against reference thumbnails of every frame (your own clip), and compared with the true frame.
// Like the export, a step draws everything it needs before the next request: a fast-path frame is only valid until
// the next request on the same slot. "Time" runs the real exportProject twice (seek, then fast) into a counting sink.
import { computePeaks } from '../audio/peaks';
import { createPlanner } from '../cuts/plan';
import { backgroundAt } from '../cuts/schedule';
import { createClockPlanner } from '../direction/clock';
import { frameState, type FrameState } from '../engine/frameState';
import { exportProject } from '../export/exportProject';
import { browserDecodeEnv, DECODE_HW } from '../media/decodeEnv';
import { ExportDecodeSession, type VideoDecodeMode } from '../media/exportDecode';
import { formatDecodeReport, ptsUs, type Mp4Index } from '../media/fastDecode';
import { importFiles } from '../media/import';
import { loopLayers } from '../media/loop';
import type { MediaItem } from '../media/mediaTypes';
import { indexFromParsed, makeFileReader } from '../media/mp4Index';
import { readMp4Track } from '../media/mp4Read';
import { clearExportCache, exportLayers, mediaTimeFor, releaseMedia } from '../media/sources';
import { clipWindow } from '../model/clip';
import { canvasSize } from '../model/ratio';
import { defaultProject, type Project, type Ratio } from '../model/types';
import { renderFrame, type BackgroundLayer } from '../renderer/renderFrame';
import { useStore, type AudioState } from '../state/store';
import { counterCells, heapTrend, matchFrame, meanAbsDiff, nearKeyframe, onFrameStart, readCounter, summarizeRows, trueFrame, overallVerdict, type CompareRow, type ScenarioResult, type HeapTrend } from './counter';
import { makeCounterClip } from './counterClip';
import { createCountingDir, type DirLike } from './sink';
import { trendSummary, type FrameSample } from './trend';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const out = $<HTMLPreElement>('out');
const status = $<HTMLPreElement>('status');
const log = (s: string) => { out.textContent += s + '\n'; };
const RATE = 44100;
const BPM = 120;
const RATIO: Ratio = '16:9';
/** Must match LOOP_FADE in media/sources.ts (checked: a step whose layer count differs is reported). */
const LOOP_FADE = 0.5;
/** Reference thumbnail size (own clips) and the picture size used for the picture difference. */
const TW = 96, TH = 54;
const PW = 160, PH = 90;

const heapNow = (): number | null => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null;
const mb = (b: number) => (b / 1048576).toFixed(1);

// ---- clips -------------------------------------------------------------------------------------------------------

/** What the check knows about a clip from its file (not from the fast path): frame times, keyframes, references. */
interface ClipInfo { pts: number[]; keyPts: number[]; halfTick: number; frameDur: number; refs: Uint8ClampedArray[] | null }

async function clipInfo(item: MediaItem, withRefs: boolean): Promise<ClipInfo | null> {
  const parsed = await readMp4Track(item.file).catch(() => null);
  if (!parsed) return null;
  const ix = indexFromParsed(parsed);
  const pts = ix.samples.map((s) => s.pts);
  const gaps = pts.slice(1).map((p, i) => p - pts[i]).sort((a, b) => a - b);
  return {
    pts, keyPts: ix.samples.filter((s) => s.key).map((s) => s.pts),
    halfTick: 0.5 / (parsed.mediaTimescale || 1), frameDur: gaps[gaps.length >> 1] ?? 1 / 30,
    refs: withRefs ? await referenceThumbs(item.file, ix) : null,
  };
}

/** Decodes every frame in file order with its own decoder (same settings as the fast path) into small thumbnails. */
async function referenceThumbs(file: File, ix: Mp4Index): Promise<Uint8ClampedArray[]> {
  const thumbs: Uint8ClampedArray[] = new Array(ix.samples.length);
  const byTs = new Map(ix.samples.map((s, i) => [ptsUs(s), i]));
  const c = new OffscreenCanvas(TW, TH).getContext('2d', { willReadFrequently: true })!;
  let failure: unknown = null;
  const dec = new VideoDecoder({
    output: (f) => {
      const i = byTs.get(f.timestamp);
      if (i !== undefined) { c.drawImage(f, 0, 0, TW, TH); thumbs[i] = c.getImageData(0, 0, TW, TH).data; }
      f.close();
    },
    error: (e) => { failure = e; },
  });
  dec.configure({
    codec: ix.codec, codedWidth: ix.codedWidth, codedHeight: ix.codedHeight, description: ix.description ?? undefined,
    displayAspectWidth: ix.displayWidth, displayAspectHeight: ix.displayHeight, hardwareAcceleration: DECODE_HW, optimizeForLatency: false,
  });
  const read = makeFileReader(file);
  try {
    for (let d = 0; d < ix.decodeOrder.length; d++) {
      const s = ix.samples[ix.decodeOrder[d]];
      const data = await read(s.offset, s.size);
      dec.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: ptsUs(s), duration: Math.max(0, Math.round(s.duration * 1e6)), data }));
      while (dec.decodeQueueSize > 8 && !failure) await new Promise((r) => setTimeout(r, 1));
      if (failure) throw failure;
      if (d % 60 === 0) status.textContent = `Reference decode ${d} / ${ix.decodeOrder.length}`;
    }
    await dec.flush();
    if (failure) throw failure;
  } finally {
    if (dec.state !== 'closed') dec.close();
  }
  return thumbs;
}

interface Clip { item: MediaItem; info: ClipInfo | null }

async function importClips(files: File[], withRefs: boolean): Promise<Clip[]> {
  const { items, rejected } = await importFiles(files);
  for (const r of rejected) log(`Rejected ${r.name}: ${r.reason}`);
  const clips: Clip[] = [];
  for (const item of items) {
    status.textContent = `Reading ${item.name}...`;
    clips.push({ item, info: item.kind === 'video' ? await clipInfo(item, withRefs) : null });
  }
  return clips;
}

function freeClips(clips: Clip[]): void {
  for (const c of clips) { releaseMedia(c.item.id); URL.revokeObjectURL(c.item.url); }
  clearExportCache();
}

function describeClip(c: Clip): string {
  const i = c.info;
  const keys = i ? `, ${i.pts.length} frames, ${i.keyPts.length} keyframes, ${(1 / i.frameDur).toFixed(2)} fps, half tick ${(i.halfTick * 1e6).toFixed(2)} us` : ', no MP4 index';
  return `${c.item.name} ${c.item.width}x${c.item.height} ${c.item.duration.toFixed(3)} s${keys}`;
}

// ---- scenarios ---------------------------------------------------------------------------------------------------

/** One request: an export frame (rendered) or a bare layer time (jump probe, first layer drawn). */
interface Step { t: number; item: MediaItem | null; layerTime: number; fs: FrameState | null }

function base(bg: string): Project {
  return { ...defaultProject, tempo: { bpm: BPM, offset: 0 }, clip: { start: 0, length: 'full' }, background: { ...defaultProject.background, mediaId: bg } };
}

const PROJECTS: { name: string; two: boolean; project: (a: string, b: string) => Project }[] = [
  { name: 'forward across loop wraps (crossfades)', two: false, project: (a) => base(a) },
  { name: 'reversed every 2 bars', two: false, project: (a) => ({ ...base(a), direction: { enabled: true, every: '2bars', minGap: 1 } }) },
  {
    name: 'cuts every bar, running, reversing', two: true,
    project: (a, b) => ({ ...base(a), cuts: { enabled: true, pool: [a, b], every: 'bar', minGap: 1, order: 'sequence', seed: 1, playback: 'running' }, direction: { enabled: true, every: '2bars', minGap: 1 } }),
  },
  {
    name: 'cuts every beat, restart', two: true,
    project: (a, b) => ({ ...base(a), cuts: { enabled: true, pool: [a, b], every: 'beat', minGap: 0.25, order: 'shuffle', seed: 3, playback: 'restart' } }),
  },
];

function projectSteps(project: Project, media: MediaItem[], songSec: number, fps: number): Step[] {
  const w = clipWindow(project, songSec);
  const plan = createPlanner()(project.cuts, media, null, project.tempo, w.start, w.start + w.duration, project.markers);
  const clock = createClockPlanner()(project.direction, null, project.tempo, w.start, w.start + w.duration);
  const steps: Step[] = [];
  const total = Math.round(w.duration * fps);
  for (let i = 0; i < total; i++) {
    const t = i / fps;
    const fs = frameState(w.start + t, project, RATIO, songSec, null);
    const bg = backgroundAt(plan, project.background.mediaId, project.cuts.playback, fs, clock);
    steps.push({ t, item: media.find((m) => m.id === bg.mediaId) ?? null, layerTime: bg.layerTime, fs });
  }
  return steps;
}

/**
 * Jumps onto and just before keyframes (half a tick, 2 ms and half a frame before, a tenth of a microsecond before,
 * on it, just after), first going forward, then backward, then seeded random jumps over the whole clip.
 */
function probeSteps(c: Clip, randomJumps = 40): Step[] {
  const i = c.info!;
  const keys = i.keyPts.filter((k) => k > i.pts[0] + 1e-9).slice(0, 20);
  const near = (k: number) => [k - i.frameDur / 2, k - 0.002, k - i.halfTick * 0.8, k - 1e-7, k, k + i.halfTick * 0.8]
    .map((x) => x - c.item.inPoint).filter((x) => x >= 0);
  const fwd = keys.flatMap(near);
  const back = [...keys].reverse().flatMap((k) => near(k).reverse());
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const len = c.item.outPoint - c.item.inPoint;
  const jumps = Array.from({ length: randomJumps }, () => rnd() * len);
  return [...fwd, ...back, ...jumps].map((lt, k) => ({ t: k, item: c.item, layerTime: lt, fs: null }));
}

// ---- one pass ----------------------------------------------------------------------------------------------------

interface StepResult { idx: (number | null)[]; trueIdx: number[]; nearKey: boolean[]; onBoundary: boolean[]; pic: Uint8ClampedArray; layerMismatch: boolean }
interface PassResult { steps: StepResult[]; layerMs: number; heap: HeapTrend | null; report: string | null }

async function runPass(steps: Step[], clips: Clip[], session: ExportDecodeSession | null, label: string): Promise<PassResult> {
  const { width, height } = canvasSize(RATIO);
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  const small = new OffscreenCanvas(PW, PH).getContext('2d', { willReadFrequently: true })!;
  const thumb = new OffscreenCanvas(TW, TH).getContext('2d', { willReadFrequently: true })!;
  const probe = new OffscreenCanvas(16, 16);
  const cp = probe.getContext('2d', { willReadFrequently: true })!;
  const identify = (l: BackgroundLayer, info: ClipInfo | null, expected: number): number | null => {
    if (probe.width !== l.width || probe.height !== l.height) { probe.width = l.width; probe.height = l.height; }
    cp.drawImage(l.source, 0, 0, l.width, l.height);
    // Only the rows holding the counter are read back (keeps the page's own heap use small).
    const c0 = counterCells(l.width, l.height)[0];
    const n = readCounter(cp.getImageData(0, 0, l.width, Math.min(l.height, c0.y + c0.size)).data, l.width, l.height);
    if (n !== null || !info?.refs) return n;
    thumb.drawImage(l.source, 0, 0, TW, TH);
    const px = thumb.getImageData(0, 0, TW, TH).data;
    const cands: { idx: number; mad: number }[] = [];
    for (let k = Math.max(0, expected - 4); k <= Math.min(info.refs.length - 1, expected + 4); k++) {
      if (info.refs[k]) cands.push({ idx: k, mad: meanAbsDiff(px, info.refs[k]) });
    }
    return matchFrame(cands, expected);
  };
  const results: StepResult[] = [];
  const heap: number[] = [];
  let layerMs = 0;
  for (let s = 0; s < steps.length; s++) {
    const st = steps[s];
    const clip = clips.find((c) => c.item === st.item) ?? null;
    const t0 = performance.now();
    const layers = await exportLayers(st.item, st.layerTime, session);
    layerMs += performance.now() - t0;
    // Everything below draws this step's frames before the next request (fast-path frames are borrowed).
    if (st.fs) {
      renderFrame(ctx, width, height, st.fs, layers, []);
      small.drawImage(ctx.canvas, 0, 0, PW, PH);
    } else {
      small.clearRect(0, 0, PW, PH);
      if (layers[0]) small.drawImage(layers[0].source, 0, 0, PW, PH);
    }
    const pic = small.getImageData(0, 0, PW, PH).data;
    const expect = st.item && st.item.kind === 'video' ? loopLayers(st.layerTime, st.item.outPoint - st.item.inPoint, LOOP_FADE) : [];
    const info = clip?.info ?? null;
    const trueIdx = expect.map((l) => (info ? trueFrame(info.pts, mediaTimeFor(st.item!, l.time)) : -1));
    const nearKey = expect.map((l) => (info ? nearKeyframe(info.keyPts, mediaTimeFor(st.item!, l.time), info.halfTick) : false));
    const onBoundary = expect.map((l) => (info ? onFrameStart(info.pts, mediaTimeFor(st.item!, l.time)) : false));
    const idx = st.item?.kind === 'video' ? layers.map((l, k) => identify(l, info, trueIdx[k] ?? 0)) : [];
    results.push({ idx, trueIdx, nearKey, onBoundary, pic, layerMismatch: expect.length !== layers.length && st.item?.kind === 'video' });
    const h = heapNow();
    if (h !== null) heap.push(h);
    if (s % 30 === 0) status.textContent = `${label}: step ${s} / ${steps.length}`;
  }
  return { steps: results, layerMs, heap: heapTrend(heap), report: session?.reportLine() ?? null };
}

const heapText = (h: HeapTrend | null) => (h ? `start ${mb(h.start)} peak ${mb(h.peak)} end ${mb(h.end)} MB (first tenth ${mb(h.firstMean)}, last tenth ${mb(h.lastMean)})` : 'n/a');

/** Runs both passes and prints the result; returns whether the fast path showed the true frame everywhere. */
async function compareScenario(name: string, steps: Step[], clips: Clip[]): Promise<ScenarioResult> {
  const seek = await runPass(steps, clips, null, `${name} (seek)`);
  const session = new ExportDecodeSession('auto', browserDecodeEnv());
  let fast: PassResult;
  try {
    fast = await runPass(steps, clips, session, `${name} (fast)`);
  } finally {
    session.close();
  }
  const rows: CompareRow[] = steps.map((st, i) => ({
    frame: i, t: st.t, trueIdx: fast.steps[i].trueIdx, seekIdx: seek.steps[i].idx, fastIdx: fast.steps[i].idx,
    nearKey: fast.steps[i].nearKey, onBoundary: fast.steps[i].onBoundary, mad: meanAbsDiff(seek.steps[i].pic, fast.steps[i].pic),
  }));
  const s = summarizeRows(rows);
  const mismatch = fast.steps.filter((r) => r.layerMismatch).length + seek.steps.filter((r) => r.layerMismatch).length;
  const usedFast = !!fast.report && !/: 0 of|off/.test(fast.report);
  const n = Math.max(1, steps.length);
  log('');
  log(`${name}: ${s.frames} steps, ${s.layers} layers, ${s.crossfades} with two layers (loop crossfade)`);
  log(`  fast path shows the true frame: ${usedFast ? (s.pass ? 'PASS' : 'FAIL') : 'NOT CHECKED (fast path not used)'} (wrong ${s.fastWrong}, unidentified ${s.fastUnreadable})${mismatch ? `; layer count differs on ${mismatch} steps` : ''}`);
  log(`  seek vs fast: ${s.differentFrame} steps differ (${s.seekDiffExplained} one frame next to a keyframe, ${s.seekDiffBoundary} previous frame on a frame start, ${s.seekDiffUnexplained} not explained${s.seekDiffUnexplained ? ' - FLAG' : ''}), ${s.unreadable} other steps with an unidentified picture`);
  log(`  picture difference (${PW}x${PH}): mean ${s.meanMad.toFixed(2)} max ${s.maxMad.toFixed(2)} (over 6: ${s.pictureDiffers})`);
  log(`  layers: seek ${(seek.layerMs / n).toFixed(2)} ms/step, fast ${(fast.layerMs / n).toFixed(2)} ms/step`);
  log(`  JS heap seek: ${heapText(seek.heap)}`);
  log(`  JS heap fast: ${heapText(fast.heap)}`);
  log(`  ${fast.report ?? 'no video'}`);
  for (const d of [...rows].sort((x, y) => y.mad - x.mad).slice(0, 3).filter((r) => r.mad > 12)) {
    log(`  large picture difference step ${d.frame} t ${d.t.toFixed(4)}: MAD ${d.mad.toFixed(1)} true ${JSON.stringify(d.trueIdx)} seek ${JSON.stringify(d.seekIdx)} fast ${JSON.stringify(d.fastIdx)} clip ${steps[d.frame].item?.name ?? 'none'}`);
  }
  for (const d of s.firstFastWrong) log(`  FAST WRONG step ${d.frame} t ${d.t.toFixed(4)}: true ${JSON.stringify(d.trueIdx)} fast ${JSON.stringify(d.fastIdx)} seek ${JSON.stringify(d.seekIdx)}`);
  for (const d of s.firstDiffs) log(`  seek differs step ${d.frame} t ${d.t.toFixed(4)}: true ${JSON.stringify(d.trueIdx)} seek ${JSON.stringify(d.seekIdx)} fast ${JSON.stringify(d.fastIdx)} near keyframe ${JSON.stringify(d.nearKey)} on frame start ${JSON.stringify(d.onBoundary)}`);
  return { name, checked: usedFast, wrong: s.fastWrong, unidentified: s.fastUnreadable };
}

// ---- buttons -----------------------------------------------------------------------------------------------------

function inputs() {
  return {
    songSec: Math.max(4, Number($<HTMLInputElement>('secs').value) || 16),
    fps: (Number($<HTMLSelectElement>('fps').value) === 60 ? 60 : 30) as 30 | 60,
    clipFps: Math.min(60, Math.max(5, Number($<HTMLInputElement>('clipfps').value) || 24)),
    clipSec: Math.max(1, Number($<HTMLInputElement>('clipsecs').value) || 5),
    keySec: Math.max(0.1, Number($<HTMLInputElement>('key').value) || 2),
    moovAtEnd: $<HTMLInputElement>('moovend').checked,
    bFrames: $<HTMLInputElement>('bframes').checked,
    own: $<HTMLInputElement>('own').files?.[0] ?? null,
  };
}

async function generated(o: ReturnType<typeof inputs>, withB: boolean): Promise<{ files: File[]; bNote: string }> {
  const opts = { fps: o.clipFps, width: 1280, height: 720, keyframeEverySec: o.keySec, moovAtEnd: o.moovAtEnd };
  status.textContent = 'Generating clips...';
  const a = await makeCounterClip({ ...opts, seconds: o.clipSec, hue: 0, name: 'counter-a.mp4' });
  const b = await makeCounterClip({ ...opts, seconds: o.clipSec + 1.3, hue: 180, name: 'counter-b.mp4' });
  const files = [a.file, b.file];
  let bNote = 'B-frame clip: not requested.';
  if (withB) {
    const c = await makeCounterClip({ ...opts, seconds: o.clipSec, hue: 90, name: 'counter-bframes.mp4', bFrames: true });
    if (c.reordered) { files.push(c.file); bNote = 'B-frame clip: the encoder produced reordered frames (B-frames); checked below.'; }
    else bNote = 'B-frame clip: NOT AVAILABLE - this browser\'s VideoEncoder produced no reordered frames (no B-frames), so B-frames are not checked here. Check a camera or x264 file with "Check my file".';
  }
  return { files, bNote };
}

let results: ScenarioResult[] = [];
async function scenario(name: string, steps: Step[], clips: Clip[]): Promise<void> {
  results.push(await compareScenario(name, steps, clips));
}

async function runCompare(): Promise<void> {
  out.textContent = '';
  results = [];
  const o = inputs();
  log(`Song ${o.songSec} s at ${o.fps} fps; clips ${o.clipFps} fps, keyframe every ${o.keySec} s${o.moovAtEnd ? ', header at the end' : ''}`);
  const { files, bNote } = await generated(o, o.bFrames);
  const clips = await importClips(files, false);
  try {
    if (clips.length < 2) { log('Need two clips.'); return; }
    log(`Media: ${clips.map(describeClip).join('; ')}`);
    log(bNote);
    const media = clips.map((c) => c.item);
    const [a, b] = clips;
    for (const p of PROJECTS) {
      const project = p.project(a.item.id, b.item.id);
      await scenario(p.name, projectSteps(project, p.two ? media.slice(0, 2) : [a.item], o.songSec, o.fps), clips);
    }
    await scenario('jumps onto and just before keyframes (clip A)', probeSteps(a), clips);
    const c = clips[2];
    if (c) {
      await scenario('B-frames: forward across loop wraps', projectSteps(PROJECTS[0].project(c.item.id, c.item.id), [c.item], o.songSec, o.fps), clips);
      await scenario('B-frames: reversed every 2 bars', projectSteps(PROJECTS[1].project(c.item.id, c.item.id), [c.item], o.songSec, o.fps), clips);
      await scenario('B-frames: jumps onto and just before keyframes', probeSteps(c), clips);
    }
    log('');
    log(overallVerdict(results).text);
  } finally {
    freeClips(clips);
    status.textContent = 'Done.';
  }
}

async function runOwn(): Promise<void> {
  out.textContent = '';
  results = [];
  const o = inputs();
  if (!o.own) { log('Choose an MP4 first.'); return; }
  log(`Your clip: ${o.own.name}; song ${o.songSec} s at ${o.fps} fps. Read locally; nothing is uploaded.`);
  const clips = await importClips([o.own], true);
  try {
    const a = clips[0];
    if (!a || a.item.kind !== 'video') { log('Not a video the app can import.'); return; }
    log(`Media: ${describeClip(a)}`);
    if (!a.info) log('No MP4 index: the fast path will not be used for this file (the report line says why).');
    const ok = a.info?.refs ? a.info.refs.filter(Boolean).length : 0;
    if (a.info) log(`Reference thumbnails: ${ok} of ${a.info.pts.length} frames decoded.`);
    await scenario('forward across loop wraps (crossfades)', projectSteps(PROJECTS[0].project(a.item.id, a.item.id), [a.item], o.songSec, o.fps), clips);
    await scenario('reversed every 2 bars', projectSteps(PROJECTS[1].project(a.item.id, a.item.id), [a.item], o.songSec, o.fps), clips);
    if (a.info) await scenario('jumps onto and just before keyframes, then random jumps', probeSteps(a), clips);
    log('');
    const v = overallVerdict(results);
    log(v.kind === 'PASS' ? 'OVERALL: PASS (the fast path showed the true frame on your clip)' : `${v.text} - please share this output`);
  } finally {
    freeClips(clips);
    status.textContent = 'Done.';
  }
}

async function timeExport(project: Project, media: MediaItem[], songSec: number, fps: 30 | 60, mode: VideoDecodeMode) {
  const buffer = new AudioBuffer({ length: Math.round(songSec * RATE), numberOfChannels: 2, sampleRate: RATE });
  const peaks = computePeaks([buffer.getChannelData(0), buffer.getChannelData(1)], RATE);
  const audio: AudioState = { fileName: 'silence.wav', duration: buffer.duration, sampleRate: RATE, peaks, buffer, file: new File([], 'silence.wav') };
  useStore.setState({ audio, media, analysis: null, project });
  // mp4-muxer needs a real FileSystemWritableFileStream: back the counting sink with the private file system (as on
  // the soak page; local to this browser) and remove the file afterwards.
  const backing = await navigator.storage.getDirectory().catch(() => null);
  const sink = createCountingDir((backing as unknown as DirLike | null) ?? undefined);
  const rep = { line: null as string | null };
  const samples: FrameSample[] = [];
  const heap: number[] = [];
  let total = 0;
  const t0 = performance.now();
  await exportProject({
    project, audio, media, ratios: [RATIO], fps, fadeOutSec: 0,
    dir: sink.dir as unknown as FileSystemDirectoryHandle, fileNames: { '9:16': 'check.mp4', '16:9': 'check.mp4' },
    signal: new AbortController().signal,
    onProgress: (p) => {
      samples.push({ frame: p.frame, t: performance.now() }); total = p.total;
      const h = heapNow(); if (h !== null) heap.push(h);
    },
    videoDecode: mode, onDecodeReport: (c) => { rep.line = formatDecodeReport(c); },
  });
  await sink.dir.removeEntry('check.mp4').catch(() => undefined);
  const tr = trendSummary(samples, total);
  return { sec: (performance.now() - t0) / 1000, report: rep.line, first: tr.firstMs, last: tr.lastMs, heap: heapTrend(heap) };
}

async function runTime(): Promise<void> {
  out.textContent = '';
  const o = inputs();
  const { files } = await generated(o, false);
  const clips = await importClips(o.own ? [...files, o.own] : files, false);
  try {
    const media = clips.map((c) => c.item);
    const runs: { name: string; project: Project; media: MediaItem[] }[] = [
      { name: 'generated clips, cuts every bar, reversing', project: PROJECTS[2].project(media[0].id, media[1].id), media: media.slice(0, 2) },
    ];
    if (media[2]) runs.push({ name: `${media[2].name}, forward`, project: PROJECTS[0].project(media[2].id, media[2].id), media: [media[2]] });
    for (const r of runs) {
      log(`${r.name}:`);
      for (const mode of ['seek', 'auto'] as const) {
        status.textContent = `Exporting ${r.name} (${mode})...`;
        const x = await timeExport(r.project, r.media, o.songSec, o.fps, mode);
        log(`  ${mode}: ${x.sec.toFixed(1)} s for ${o.songSec} s (${(x.sec / o.songSec).toFixed(2)}x), first 5% ${x.first.toFixed(1)} ms/frame, last 5% ${x.last.toFixed(1)} ms/frame; JS heap ${heapText(x.heap)}; ${x.report ?? 'no video'}`);
      }
    }
  } finally {
    freeClips(clips);
    status.textContent = 'Done.';
  }
}

for (const [id, fn] of [['run', runCompare], ['time', runTime], ['check', runOwn]] as const) {
  const btn = $<HTMLButtonElement>(id);
  btn.addEventListener('click', () => {
    btn.disabled = true;
    fn().catch((e: Error) => log(`ERROR: ${e.name}: ${e.message}\n${e.stack ?? ''}`)).finally(() => { btn.disabled = false; });
  });
}
