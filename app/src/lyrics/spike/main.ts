import { loadFont } from '../fonts';
import { createTextRenderer, type TextRenderer } from '../text3d';
import { gold } from '../presets/gold';
import { haloPercent } from './halo';
import { determinism, formatRun, runExport, webmAlphaProbe, type Background, type RunOptions } from './exportRun';
import type { IntensityMode } from './schedule';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const out = $<HTMLPreElement>('out');
const view = $<HTMLCanvasElement>('view');
const ctx = view.getContext('2d')!;

let renderer: TextRenderer | null = null;
let size = '';

async function ensureRenderer(): Promise<TextRenderer> {
  const [width, height] = $<HTMLSelectElement>('ratio').value === '9:16' ? [1080, 1920] : [1920, 1080];
  const next = `${width}x${height}`;
  if (!renderer || size !== next) {
    renderer?.dispose();
    renderer = createTextRenderer({ width, height, font: await loadFont('bowlby'), preset: gold });
    size = next;
    view.width = width;
    view.height = height;
  }
  return renderer;
}

async function redraw() {
  try {
    const r = await ensureRenderer();
    const intensity = Number($<HTMLInputElement>('intensity').value);
    const t = Number($<HTMLInputElement>('time').value);
    $('intensityOut').textContent = intensity.toFixed(2);
    $('timeOut').textContent = t.toFixed(2);
    r.debug.layer = Number($<HTMLSelectElement>('layer').value);
    r.debug.wireframe = $<HTMLInputElement>('wire').checked;
    r.debug.noBloom = $<HTMLInputElement>('nobloom').checked;
    const t0 = performance.now();
    r.draw($<HTMLInputElement>('text').value, intensity, t);
    ctx.clearRect(0, 0, view.width, view.height);
    ctx.drawImage(r.canvas, 0, 0);
    out.textContent = `drew ${size} in ${(performance.now() - t0).toFixed(1)} ms`;
  } catch (e) {
    out.textContent = 'ERROR: ' + (e as Error).message;
  }
}

for (const id of ['text', 'intensity', 'time', 'ratio', 'layer', 'wire', 'nobloom']) $(id).addEventListener('input', redraw);
$('run').addEventListener('click', redraw);
redraw();

// Halo test: Gold at full intensity, transparent render composited over a flat colour versus the same frame
// rendered by Three.js straight onto that colour, with premultiplied alpha on and off.
$('halo').addEventListener('click', async () => {
  const [width, height] = [1920, 1080];
  const font = await loadFont('bowlby');
  const text = $<HTMLInputElement>('text').value;
  const lines: string[] = ['Edge colour vs a direct render on the same background (negative = dark fringe, positive = bright, limit 5%)'];
  renderer?.dispose();
  renderer = null;
  size = '';
  for (const noBloom of [false, true]) for (const premultipliedAlpha of [true, false]) {
    const parts: string[] = [];
    for (const [name, clear] of [['white', '#ffffff'], ['grey', '#808080']] as const) {
      const rT = createTextRenderer({ width, height, font, preset: gold, premultipliedAlpha });
      const rO = createTextRenderer({ width, height, font, preset: gold, clear });
      rT.debug.noBloom = noBloom;
      rO.debug.noBloom = noBloom;
      rT.draw(text, 1, 0);
      rO.draw(text, 1, 0);
      parts.push(`over ${name} ${haloPercent(rT, rO, width, height).toFixed(1)}%`);
      rT.dispose();
      rO.dispose();
    }
    lines.push(`bloom=${!noBloom} premultipliedAlpha=${premultipliedAlpha}: ${parts.join(', ')}`);
  }
  out.textContent = lines.join(String.fromCharCode(10));
});

// ---------------------------------------------------------------- export spike
const exp = $<HTMLPreElement>('exp');
const logExp = (s: string) => { exp.textContent += s + String.fromCharCode(10); };

function dims(): [number, number] {
  return $<HTMLSelectElement>('ratio').value === '9:16' ? [1080, 1920] : [1920, 1080];
}

function runOptions(r: TextRenderer, width: number, height: number, over: Partial<RunOptions> = {}): RunOptions {
  const mode = $<HTMLSelectElement>('imode').value;
  return {
    renderer: r, width, height,
    fps: Number($<HTMLSelectElement>('fps').value),
    durationSec: Number($<HTMLInputElement>('secs').value),
    background: $<HTMLSelectElement>('bg').value as Background,
    intensity: mode === 'ramp' ? 'ramp' : (Number(mode) as 0 | 1),
    ...over,
  };
}

// The preview renderer and the export renderer must not share a WebGL context, so each run makes its own.
async function withRenderer<T>(width: number, height: number, fn: (r: TextRenderer) => Promise<T> | T): Promise<T> {
  renderer?.dispose();
  renderer = null;
  size = '';
  const r = createTextRenderer({ width, height, font: await loadFont('bowlby'), preset: gold });
  try { return await fn(r); } finally { r.dispose(); }
}

function offerDownload(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.textContent = `Download ${name} (${(blob.size / 1e6).toFixed(1)} MB)`;
  $('dl').replaceChildren(a);
}

async function guarded(fn: () => Promise<void>) {
  const buttons = ['export', 'matrix', 'determ', 'webm'].map((id) => $<HTMLButtonElement>(id));
  buttons.forEach((b) => { b.disabled = true; });
  try { await fn(); } catch (e) { logExp('ERROR: ' + (e as Error).message); } finally { buttons.forEach((b) => { b.disabled = false; }); }
}

$('export').addEventListener('click', () => guarded(async () => {
  exp.textContent = '';
  const [w, h] = dims();
  await withRenderer(w, h, async (r) => {
    const o = runOptions(r, w, h, { onProgress: (f) => { out.textContent = 'exporting ' + Math.round(f * 100) + '%'; } });
    logExp(`Export ${w}x${h} ${o.fps}fps ${o.durationSec}s bg=${o.background} intensity=${o.intensity}`);
    const res = await runExport(o);
    logExp(formatRun(res));
    offerDownload(res.blob, `lyrics-${w}x${h}-${o.fps}fps-${o.background}.mp4`);
  });
}));

// Plan matrix: each ratio at 30 fps three times (ramp), one 60 fps 16:9 pass, then each ratio pinned at 0 and at 1.
$('matrix').addEventListener('click', () => guarded(async () => {
  exp.textContent = '';
  const secs = Number($<HTMLInputElement>('secs').value);
  const bgKind = $<HTMLSelectElement>('bg').value as Background;
  const plan: { w: number; h: number; fps: number; mode: IntensityMode; label: string }[] = [];
  for (const [w, h, name] of [[1920, 1080, '16:9'], [1080, 1920, '9:16']] as const) {
    for (let i = 1; i <= 3; i++) plan.push({ w, h, fps: 30, mode: 'ramp', label: `${name} 30fps ramp run ${i}` });
  }
  plan.push({ w: 1920, h: 1080, fps: 60, mode: 'ramp', label: '16:9 60fps ramp' });
  for (const [w, h, name] of [[1920, 1080, '16:9'], [1080, 1920, '9:16']] as const) {
    for (const mode of [0, 1] as const) plan.push({ w, h, fps: 30, mode, label: `${name} 30fps pinned ${mode}` });
  }
  logExp(`Matrix: ${plan.length} runs of ${secs}s, bg=${bgKind}. GPU: ${gpuName()}`);
  for (const p of plan) {
    await withRenderer(p.w, p.h, async (r) => {
      const res = await runExport({ renderer: r, width: p.w, height: p.h, fps: p.fps, durationSec: secs, background: bgKind, intensity: p.mode });
      logExp(`${p.label}: ${formatRun(res)}`);
      offerDownload(res.blob, `lyrics-${p.label.replace(/[^a-z0-9]+/gi, '-')}.mp4`);
    });
  }
  logExp('Matrix done.');
}));

$('determ').addEventListener('click', () => guarded(async () => {
  exp.textContent = '';
  const [w, h] = dims();
  await withRenderer(w, h, (r) => {
    const o = runOptions(r, w, h, { durationSec: 10 });
    const worst = determinism(o, [0, 150, 299]);
    logExp(`Determinism, frames 0, 150, 299 redrawn after other frames: mean abs difference ${worst.toFixed(4)} per channel (limit 1) -> ${worst < 1 ? 'PASS' : 'FAIL'}`);
  });
}));

$('webm').addEventListener('click', () => guarded(async () => {
  exp.textContent = '';
  const [w, h] = dims();
  await withRenderer(w, h, async (r) => { logExp(await webmAlphaProbe(w, h, r)); });
}));

function gpuName(): string {
  try {
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2')!;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  } catch { return 'unknown'; }
}
logExp('GPU: ' + gpuName());
