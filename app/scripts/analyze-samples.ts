import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { analyze } from '../src/analysis/analyze';
import { barIndexAt } from '../src/analysis/tempoMath';

const SR = 22050;
const root = join(process.cwd(), '..', 'Docs', 'Sample Tracks');
const outDir = join(process.cwd(), '..', '.superpowers', 'analysis-out');
const expectations: Record<string, { bpm: number }> = JSON.parse(readFileSync(join(process.cwd(), 'scripts', 'sample-expectations.json'), 'utf8'));

function findMix(dir: string): string | null {
  const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.mp3'));
  return files.find((f) => /full mix/i.test(f)) ?? files.find((f) => !/(drums|bass|synth|vocals|instruments)/i.test(f)) ?? null;
}

function decode(file: string): Float32Array {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(SR), 'pipe:1'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr?.toString()}`);
  const ab = r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length);
  return new Float32Array(ab);
}

const mmss = (t: number) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

if (!existsSync(root)) { console.log('No Docs/Sample Tracks folder; nothing to check.'); process.exit(0); }
mkdirSync(outDir, { recursive: true });
let failed = false;

for (const name of readdirSync(root)) {
  const dir = join(root, name);
  const mix = existsSync(dir) && readdirSync(dir).length ? findMix(dir) : null;
  if (!mix) continue;
  console.log(`\n=== ${name}`);
  const samples = decode(join(dir, mix));
  const res = analyze(samples, SR);
  const tempo = { bpm: res.detected.bpm, offset: res.detected.offset };
  const want = expectations[name]?.bpm;
  const ok = want === undefined ? undefined : Math.abs(res.detected.bpm - want) <= 0.5;
  if (ok === false) failed = true;
  console.log(`file: ${mix}`);
  console.log(`duration ${res.durationSec.toFixed(1)} s, analysis ${(res.analysisMs / 1000).toFixed(1)} s`);
  console.log(`BPM ${res.detected.bpm} (expected ${want ?? '?'}) ${ok === undefined ? '' : ok ? 'OK' : 'MISMATCH'}, offset ${res.detected.offset.toFixed(3)} s, confidence ${(res.detected.confidence * 100).toFixed(0)}%`);
  console.log(`alternatives: ${res.detected.alternatives.map((a) => `${a.bpm}(${a.score.toFixed(2)})`).join(', ')}`);
  console.log(`hits: kick ${res.hits.kick.length}, snare ${res.hits.snare.length}, hat ${res.hits.hat.length}`);
  const beat = 60 / res.detected.bpm;
  const dev = res.hits.kick.map((h) => { let d = (h.t - res.detected.offset) % beat; if (d < 0) d += beat; return Math.min(d, beat - d); }).sort((a, b) => a - b);
  const within = dev.filter((d) => d <= 0.04).length / Math.max(1, dev.length);
  console.log(`kick-to-grid: median ${(1000 * (dev[Math.floor(dev.length / 2)] ?? 0)).toFixed(0)} ms, ${(100 * within).toFixed(0)}% within 40 ms`);
  console.log('sections:');
  for (const s of res.sections) console.log(`  ${mmss(s.start)}  bar ${barIndexAt(tempo, s.start)}  ${s.label}  (${(s.confidence * 100).toFixed(0)}%)`);
  writeFileSync(join(outDir, `${name}.json`), JSON.stringify(res));
}
process.exit(failed ? 1 : 0);
