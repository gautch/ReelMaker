import { loadFont } from '../fonts';
import { createTextRenderer, type TextRenderer } from '../text3d';
import { gold } from '../presets/gold';
import { haloPercent } from './halo';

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
