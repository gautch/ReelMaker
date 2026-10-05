import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { analyze } from '../src/analysis/analyze';
import { matchHits } from '../src/analysis/metrics';
import { barIndexAt } from '../src/analysis/tempoMath';
import type { DrumLane } from '../src/analysis/types';

const SR = 22050;
const TOL = 0.04;
const LANES: DrumLane[] = ['kick', 'snare', 'hat'];
// Acceptance targets (Task 6b): mix versus Drums-stem reference, tolerance 40 ms.
const TARGETS: Record<DrumLane, { precision: number; recall: number }> = {
  kick: { precision: 0.6, recall: 0.7 },
  snare: { precision: 0.4, recall: 0.5 },
  hat: { precision: 0.4, recall: 0.5 },
};
const root = join(process.cwd(), '..', 'Docs', 'Sample Tracks');
const outDir = join(process.cwd(), '..', '.superpowers', 'analysis-out');
const expectations: Record<string, { bpm: number }> = JSON.parse(readFileSync(join(process.cwd(), 'scripts', 'sample-expectations.json'), 'utf8'));

function findMix(dir: string): string | null {
  const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.mp3'));
  return files.find((f) => /full mix/i.test(f)) ?? files.find((f) => !/(drums|bass|synth|vocals|instruments)/i.test(f)) ?? null;
}

function findDrums(dir: string): string | null {
  return readdirSync(dir).find((f) => f.toLowerCase().endsWith('.mp3') && /drums/i.test(f)) ?? null;
}

function decode(file: string): Float32Array {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(SR), 'pipe:1'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr?.toString()}`);
  const ab = r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length);
  return new Float32Array(ab);
}

const mmss = (t: number) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const f2 = (x: number) => x.toFixed(2);

if (!existsSync(root)) { console.log('No Docs/Sample Tracks folder; nothing to check.'); process.exit(0); }
mkdirSync(outDir, { recursive: true });
let failed = false;

interface Row { track: string; bpm: number; want?: number; stemBpm?: number; secPer4Min: number; lanes?: Record<DrumLane, { precision: number; recall: number }> }
const rows: Row[] = [];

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

  const row: Row = { track: name, bpm: res.detected.bpm, want, secPer4Min: (res.analysisMs / 1000) * (240 / res.durationSec) };
  const drums = findDrums(dir);
  if (!drums) {
    console.log('drums stem: none found; skipping the stem comparison');
  } else {
    const stem = analyze(decode(join(dir, drums)), SR);
    row.stemBpm = stem.detected.bpm;
    console.log(`drums stem: ${drums}`);
    console.log(`BPM: mix ${res.detected.bpm}, stem ${stem.detected.bpm}, expected ${want ?? '?'}`);
    const lanes = {} as Record<DrumLane, { precision: number; recall: number }>;
    for (const lane of LANES) {
      const m = matchHits(res.hits[lane], stem.hits[lane], TOL);
      lanes[lane] = { precision: m.precision, recall: m.recall };
      console.log(`  ${lane.padEnd(5)} stem ${String(stem.hits[lane].length).padStart(5)}  mix ${String(res.hits[lane].length).padStart(5)}  matched ${String(m.matched).padStart(5)}  precision ${f2(m.precision)}  recall ${f2(m.recall)}`);
    }
    row.lanes = lanes;
  }
  rows.push(row);
}

console.log('\n=== Summary (mix vs Drums-stem reference, tolerance 40 ms)');
console.log('track'.padEnd(44) + 'BPM(mix/stem/want)'.padEnd(22) + LANES.map((l) => `${l} P/R`.padEnd(14)).join('') + 's/4min');
for (const r of rows) {
  console.log(
    r.track.padEnd(44) + `${r.bpm}/${r.stemBpm ?? '-'}/${r.want ?? '?'}`.padEnd(22)
    + LANES.map((l) => (r.lanes ? `${f2(r.lanes[l].precision)}/${f2(r.lanes[l].recall)}` : '-').padEnd(14)).join('')
    + r.secPer4Min.toFixed(2),
  );
}
console.log('\n=== Acceptance');
const verdict = (label: string, pass: boolean) => { if (!pass) failed = true; console.log(`${pass ? 'PASS' : 'FAIL'}  ${label}`); };
for (const r of rows) {
  if (r.want !== undefined) verdict(`${r.track}: BPM ${r.bpm} within 0.5 of ${r.want}`, Math.abs(r.bpm - r.want) <= 0.5);
  for (const l of LANES) {
    const t = TARGETS[l];
    if (!r.lanes) { verdict(`${r.track}: ${l} lane (no Drums stem to compare)`, false); continue; }
    const v = r.lanes[l];
    verdict(`${r.track}: ${l} precision ${f2(v.precision)} >= ${t.precision} and recall ${f2(v.recall)} >= ${t.recall}`, v.precision >= t.precision && v.recall >= t.recall);
  }
  verdict(`${r.track}: analysis ${r.secPer4Min.toFixed(2)} s per 4 minutes < 10 s`, r.secPer4Min < 10);
}
process.exit(failed ? 1 : 0);
