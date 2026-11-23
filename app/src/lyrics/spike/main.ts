import { loadFont } from '../fonts';
import { createTextRenderer, type TextRenderer } from '../text3d';
import { gold } from '../presets/gold';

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
