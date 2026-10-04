import { encodeClip } from '../export/encode';

const out = document.getElementById('out') as HTMLPreElement;
const log = (s: string) => { out.textContent += s + '\n'; };

function syntheticAudio(seconds: number): AudioBuffer {
  const rate = 44100;
  const buf = new AudioBuffer({ length: seconds * rate, numberOfChannels: 2, sampleRate: rate });
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = Math.sin((2 * Math.PI * (220 + c * 3) * i) / rate) * 0.2 * (i % rate < rate / 8 ? 1 : 0.3);
  }
  return buf;
}

document.getElementById('run')!.addEventListener('click', async () => {
  out.textContent = '';
  const secs = Number((document.getElementById('secs') as HTMLInputElement).value);
  const fps = Number((document.getElementById('fps') as HTMLSelectElement).value);
  const ratio = (document.getElementById('ratio') as HTMLSelectElement).value;
  const [width, height] = ratio === '9:16' ? [1080, 1920] : [1920, 1080];
  log(`Running ${secs}s @ ${fps}fps ${width}x${height}`);
  const t0 = performance.now();
  try {
  const blob = await encodeClip({
    width, height, fps, durationSec: secs,
    audio: { buffer: syntheticAudio(secs), startSec: 0, fadeOutSec: 0.5 },
    target: { kind: 'memory' },
    drawFrame: (ctx, t) => {
      ctx.fillStyle = '#08090d'; ctx.fillRect(0, 0, width, height);
      for (let i = 0; i < 64; i++) {
        const h = (0.2 + 0.8 * Math.abs(Math.sin(t * 3 + i * 0.4))) * height * 0.3;
        ctx.fillStyle = '#8C8CFF'; ctx.fillRect(40 + i * ((width - 80) / 64), height / 2 - h / 2, (width - 80) / 64 - 4, h);
      }
      ctx.fillStyle = '#fff'; ctx.font = '700 96px sans-serif'; ctx.fillText(`t=${t.toFixed(2)}`, 60, 140);
    },
    onProgress: (f) => { if (Math.round(f * 100) % 10 === 0) out.textContent = out.textContent!.split('\n').slice(0, 1).join('\n') + `\nprogress ${Math.round(f * 100)}%`; },
  });
  const ms = performance.now() - t0;
  log(`Done in ${(ms / 1000).toFixed(1)}s = ${(ms / 1000 / secs).toFixed(2)}x clip length. Output ${(blob!.size / 1e6).toFixed(1)} MB`);
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob!); a.download = 'spike.mp4'; a.textContent = 'Download spike.mp4'; out.append(a);
  } catch (e) {
    log('ERROR: ' + (e as Error).message);
  }
});
