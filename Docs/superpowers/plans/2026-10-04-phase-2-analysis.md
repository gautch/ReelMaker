# Phase 2 (Analysis) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add automatic tempo, beat grid, drum hit and section detection (mix only, constant tempo) with timeline lanes, tempo-correction tools, and bar-snapped clips.

**Architecture:** A pure `analyze(samples, sampleRate)` function (spectrum → onset envelopes → tempo/grid → hits → sections) runs in a Web Worker. The editable result is a `Tempo` (`{ bpm, offset }`) stored in the project; beats, bars and clip windows are pure functions of it (`clipWindow`). Hits and sections live in the app store and are displayed read-only on the timeline.

**Tech Stack:** TypeScript, Web Worker, vitest, React + zustand (existing). No new runtime dependencies. `ffmpeg` (already installed on the user's machine) is used only by a local dev script.

Spec: `Docs/superpowers/specs/2026-10-04-phase-2-analysis-design.md`. Phase 1 code is on `master` (`app/`). Read the spec before starting.

## Global Constraints

- Work in `app/`. Do not modify Phase 1 behavior except where a task says so.
- No network requests at runtime. No new runtime npm dependencies. Toolchain stays pinned (Vite 5, Vitest 2, TypeScript 5, Node 20.10).
- Analysis input is mono PCM at 22,050 Hz. Time signature is fixed at 4/4. Tempo is constant per track. `Tempo.offset` is in `[0, barLength)` seconds and means "time of beat 1 of a bar".
- Analysis never blocks the app: it runs in a worker, reports progress, can be cancelled, and any failure leaves the app fully usable (clips fall back to whole seconds when `project.tempo` is null).
- `analyze()` is a pure function (no DOM, no globals except `performance.now`) so the same code runs in the worker, in vitest and in the Node dev script.
- UI follows NASA Punk × Braun exactly as in Phase 1: sharp corners (2px components, 40px pills only), max font weight 700, 14px minimum for interactive text, text labels only (no icons), explicit solid button backgrounds, only CSS-variable tokens for colors (data-viz tokens for timeline lanes), no gradients or glows.
- Tests: vitest; pure modules test-first. Run `npx vitest run` and `npx tsc --noEmit` from `app/` before every commit. Detection thresholds and constants may be tuned to satisfy the tests, but never weaken, delete or loosen a test to make it pass; if a test cannot be satisfied, stop and report BLOCKED with measurements.
- `Docs/Sample Tracks/` is the user's audio. It is git-ignored; never commit, copy or upload any file from it. Scripts read it in place.
- Commit messages end with the trailer line `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` on its own line after a blank line.
- Vitest rewrites `app/tests/__snapshots__/layouts.snapshot.test.ts.snap` line endings on this Windows machine; do not commit that file (`git checkout -- app/tests/__snapshots__` if it shows as modified).

## File Structure

```
app/
  scripts/analyze-samples.ts          local real-track check (Task 6)
  scripts/sample-expectations.json    expected BPMs for the sample tracks
  src/
    model/types.ts                    + Tempo, Project.tempo, TextFields.tempoAuto   (Tasks 1, 7)
    model/clip.ts                     + clipWindow, snapStartToBars                  (Task 7)
    analysis/types.ts                 SectionLabel, Hit, SectionGuess, AnalysisResult
    analysis/tempoMath.ts             beat/bar math, Half/Double/Set BPM/nudge, formatting
    analysis/dsp/fft.ts               radix-2 FFT
    analysis/dsp/util.ts              percentile, clamp01, interpolation
    analysis/dsp/spectrum.ts          STFT, band flux/energy, centroid, rms
    analysis/dsp/tempo.ts             onset function, tempo + offset + downbeat estimate
    analysis/dsp/hits.ts              kick/snare/hat peak picking
    analysis/dsp/sections.ts          bar features, novelty, boundaries, labels
    analysis/analyze.ts               analyze(), AnalysisError
    analysis/worker.ts                Web Worker entry
    analysis/client.ts                prepareMono, startAnalysis (main thread)
    analysis/controller.ts            runAnalysis/cancelAnalysis wired to the store (Task 8)
    state/store.ts                    + analysis, analysisStatus, tempoUserEdited, grid, mutedLanes, setTempo (Task 7)
    ui/panels/TempoPanel.tsx          Tempo group in the Audio tab (Task 9)
    ui/timeline/lanes.ts              pure lane/grid/section geometry (Task 10)
    ui/timeline/Timeline.tsx          grid, lanes, bar-aware grip (Task 10)
  tests/
    helpers/synth.ts                  synthetic drum/song generator
    tempoMath.test.ts, analysis/*.test.ts, clipWindow.test.ts, lanes.test.ts, ...
```

---

### Task 1: Tempo model, types and tempo math

**Files:**
- Modify: `app/src/model/types.ts` (add `Tempo` only)
- Create: `app/src/analysis/types.ts`, `app/src/analysis/tempoMath.ts`
- Test: `app/tests/tempoMath.test.ts`

**Interfaces:**
- Produces:
  - `model/types.ts`: `export interface Tempo { bpm: number; offset: number }`
  - `analysis/types.ts`: `SectionLabel`, `Hit`, `SectionGuess`, `DrumLane`, `AnalysisResult` (see code)
  - `analysis/tempoMath.ts`: `BEATS_PER_BAR`, `MIN_BPM`, `MAX_BPM`, `beatLength(bpm)`, `barLength(bpm)`, `wrap(x, period)`, `normalizeOffset(offset, bpm)`, `makeTempo(bpm, offset): Tempo`, `beatTimes(t, from, to): number[]`, `barTimes(t, from, to): number[]`, `nearestBar(t, time): number`, `halveTempo(t): Tempo | null`, `doubleTempo(t): Tempo | null`, `setBpm(t: Tempo | null, bpm): Tempo`, `nudgeOffset(t, deltaSec): Tempo`, `parseBpm(input): number | null`, `barsForLength(seconds, bpm): number`, `barIndexAt(t, time): number` (1-based bar number of the bar line nearest `time`), `formatBpm(bpm): string`, `signedOffsetDelta(current, baseline, bpm): number`, `formatSignedSeconds(d): string`

- [ ] **Step 1: Write the failing tests**

`app/tests/tempoMath.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import {
  barLength, beatLength, beatTimes, barTimes, nearestBar, halveTempo, doubleTempo, setBpm, nudgeOffset,
  parseBpm, barsForLength, barIndexAt, formatBpm, signedOffsetDelta, formatSignedSeconds, makeTempo,
} from '../src/analysis/tempoMath';

describe('lengths', () => {
  it('computes beat and bar length', () => {
    expect(beatLength(120)).toBe(0.5);
    expect(barLength(140)).toBeCloseTo(240 / 140, 10);
  });
});

describe('grid times', () => {
  const t = { bpm: 120, offset: 0.25 };
  it('lists beats inside a window', () => {
    expect(beatTimes(t, 0, 2).map((x) => +x.toFixed(6))).toEqual([0.25, 0.75, 1.25, 1.75]);
  });
  it('lists bar lines inside a window', () => {
    expect(barTimes(t, 0, 5).map((x) => +x.toFixed(6))).toEqual([0.25, 2.25, 4.25]);
  });
  it('includes a boundary exactly at the window edge', () => {
    expect(beatTimes(t, 0.25, 0.75).length).toBe(2);
  });
  it('finds the nearest bar line', () => {
    expect(nearestBar(t, 3.0)).toBeCloseTo(2.25, 10);
    expect(nearestBar(t, 3.4)).toBeCloseTo(4.25, 10);
  });
  it('numbers bars from 1', () => {
    expect(barIndexAt(t, 0.25)).toBe(1);
    expect(barIndexAt(t, 4.3)).toBe(3);
  });
});

describe('tempo edits', () => {
  it('halves and doubles and re-normalises the offset', () => {
    expect(halveTempo({ bpm: 140, offset: 0.3 })).toEqual({ bpm: 70, offset: 0.3 });
    const d = doubleTempo({ bpm: 140, offset: 1.2 })!;
    expect(d.bpm).toBe(280);
    expect(d.offset).toBeCloseTo(1.2 - barLength(280), 10);
  });
  it('refuses results outside 40..300', () => {
    expect(halveTempo({ bpm: 60, offset: 0 })).toBeNull();
    expect(doubleTempo({ bpm: 160, offset: 0 })).toBeNull();
  });
  it('sets a BPM keeping the offset (or 0 when there is no tempo)', () => {
    expect(setBpm(null, 128)).toEqual({ bpm: 128, offset: 0 });
    expect(setBpm({ bpm: 140, offset: 0.2 }, 148)).toEqual({ bpm: 148, offset: 0.2 });
  });
  it('nudges the offset and wraps inside one bar', () => {
    const n = nudgeOffset({ bpm: 120, offset: 0.01 }, -0.02);
    expect(n.offset).toBeCloseTo(2 - 0.01, 10);
    expect(makeTempo(120, 2.5).offset).toBeCloseTo(0.5, 10);
  });
});

describe('parseBpm', () => {
  it('accepts plain numbers in range and rounds to 0.1', () => {
    expect(parseBpm('140')).toBe(140);
    expect(parseBpm(' 148.04 ')).toBe(148);
    expect(parseBpm('140,5')).toBe(140.5);
  });
  it('rejects bad input', () => {
    for (const s of ['', 'abc', '12', '301', '-5', '1e3', '140 bpm']) expect(parseBpm(s)).toBeNull();
  });
});

describe('bars for clip lengths', () => {
  it('rounds to the nearest whole bar and never goes below one', () => {
    expect(barsForLength(30, 140)).toBe(18);
    expect(barsForLength(15, 140)).toBe(9);
    expect(barsForLength(60, 140)).toBe(35);
    expect(barsForLength(1, 40)).toBe(1);
  });
});

describe('formatting', () => {
  it('formats BPM and signed offsets', () => {
    expect(formatBpm(140)).toBe('140');
    expect(formatBpm(140.5)).toBe('140.5');
    expect(signedOffsetDelta(0.213, 0.181, 140)).toBeCloseTo(0.032, 10);
    expect(signedOffsetDelta(0.01, 1.7, 140)).toBeCloseTo(0.01 + barLength(140) - 1.7, 10);
    expect(formatSignedSeconds(0.032)).toBe('+0.032 s');
    expect(formatSignedSeconds(-0.0044)).toBe('-0.004 s');
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `cd app && npx vitest run tests/tempoMath.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement**

Append to `app/src/model/types.ts` (after `BackgroundRef`):
```ts
export interface Tempo { bpm: number; offset: number } // offset: seconds of beat 1 of a bar, in [0, barLength)
```

`app/src/analysis/types.ts`:
```ts
export type DrumLane = 'kick' | 'snare' | 'hat';
export type SectionLabel = 'intro' | 'verse' | 'build' | 'chorus' | 'drop' | 'break' | 'outro';

export interface Hit { t: number; strength: number } // seconds, 0..1
export interface SectionGuess { start: number; label: SectionLabel; confidence: number } // runs to the next start or the track end

export interface AnalysisResult {
  detected: { bpm: number; offset: number; confidence: number; alternatives: { bpm: number; score: number }[] };
  hits: Record<DrumLane, Hit[]>;
  sections: SectionGuess[];
  durationSec: number;
  analysisMs: number;
}
```

`app/src/analysis/tempoMath.ts`:
```ts
import type { Tempo } from '../model/types';

export const BEATS_PER_BAR = 4;
export const MIN_BPM = 40;
export const MAX_BPM = 300;

const round1 = (x: number) => Math.round(x * 10) / 10;

export const beatLength = (bpm: number) => 60 / bpm;
export const barLength = (bpm: number) => (BEATS_PER_BAR * 60) / bpm;
export const wrap = (x: number, period: number) => {
  const r = x % period;
  return r < 0 ? r + period : r;
};
export const normalizeOffset = (offset: number, bpm: number) => wrap(offset, barLength(bpm));
export const makeTempo = (bpm: number, offset: number): Tempo => ({ bpm, offset: normalizeOffset(offset, bpm) });

function gridTimes(period: number, offset: number, from: number, to: number): number[] {
  const out: number[] = [];
  const k0 = Math.ceil((from - offset) / period - 1e-9);
  for (let k = k0; ; k++) {
    const t = offset + k * period;
    if (t > to + 1e-9) break;
    out.push(t);
  }
  return out;
}

export const beatTimes = (t: Tempo, from: number, to: number) => gridTimes(beatLength(t.bpm), t.offset, from, to);
export const barTimes = (t: Tempo, from: number, to: number) => gridTimes(barLength(t.bpm), t.offset, from, to);

export function nearestBar(t: Tempo, time: number): number {
  const bl = barLength(t.bpm);
  return t.offset + Math.round((time - t.offset) / bl) * bl;
}

/** 1-based number of the bar line nearest to `time` (the bar line at `offset` is bar 1). */
export function barIndexAt(t: Tempo, time: number): number {
  return Math.round((time - t.offset) / barLength(t.bpm)) + 1;
}

export function halveTempo(t: Tempo): Tempo | null {
  const bpm = round1(t.bpm / 2);
  return bpm < MIN_BPM ? null : makeTempo(bpm, t.offset);
}

export function doubleTempo(t: Tempo): Tempo | null {
  const bpm = round1(t.bpm * 2);
  return bpm > MAX_BPM ? null : makeTempo(bpm, t.offset);
}

export const setBpm = (t: Tempo | null, bpm: number): Tempo => makeTempo(bpm, t?.offset ?? 0);
export const nudgeOffset = (t: Tempo, deltaSec: number): Tempo => makeTempo(t.bpm, t.offset + deltaSec);

export function parseBpm(input: string): number | null {
  const s = input.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const v = round1(parseFloat(s));
  return v >= MIN_BPM && v <= MAX_BPM ? v : null;
}

export const barsForLength = (seconds: number, bpm: number) => Math.max(1, Math.round((seconds * bpm) / 240));

export const formatBpm = (bpm: number) => (Number.isInteger(bpm) ? String(bpm) : bpm.toFixed(1));

export function signedOffsetDelta(current: number, baseline: number, bpm: number): number {
  const bl = barLength(bpm);
  let d = wrap(current - baseline, bl);
  if (d > bl / 2) d -= bl;
  return d;
}

export function formatSignedSeconds(d: number): string {
  return `${d >= 0 ? '+' : '-'}${Math.abs(d).toFixed(3)} s`;
}
```

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest run tests/tempoMath.test.ts && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/src app/tests && git commit -m "feat: tempo type and beat/bar tempo math"
```

---

### Task 2: Synthetic audio helper, FFT and spectrum features

**Files:**
- Create: `app/tests/helpers/synth.ts`, `app/src/analysis/dsp/fft.ts`, `app/src/analysis/dsp/util.ts`, `app/src/analysis/dsp/spectrum.ts`
- Test: `app/tests/analysis/spectrum.test.ts`

**Interfaces:**
- Produces:
  - `synth.ts`: `mulberry32(seed)`, `interface Segment { bars; kick?; snare?; hat?; gain?; silent? }`, `songFromSegments({ bpm, offset, segments, sampleRate? }): Float32Array`, `drumPattern({ bpm, offset, seconds, kick?, snare?, hat?, gaps?, sampleRate? }): Float32Array` (default sample rate 22050; kick default on, snare and hat default off; kick on every beat with the beat-1 kick louder; snare on beats 2 and 4; hat on the off-eighths; `gaps` is a list of `[startSec, endSec]` ranges zeroed out)
  - `fft(re, im)` in place, radix-2, length a power of two
  - `util.ts`: `percentile(a, p)`, `clamp01(x)`, `lerpAt(a, x)` (linear interpolation; 0 outside)
  - `spectrum.ts`: `FRAME = 1024`, `HOP = 256`, `ONSET_DELAY_SAMPLES`, `BANDS`, `BandName`, `PerBand`, `Spectrum { sampleRate; frameRate; frames; flux; energy; rms; centroid }`, `onsetTime(spec, frame)`, `computeSpectrum(samples, sampleRate, onProgress?)`

- [ ] **Step 1: Write the synthetic audio helper**

`app/tests/helpers/synth.ts`:
```ts
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Segment { bars: number; kick?: boolean; snare?: boolean; hat?: boolean; gain?: number; silent?: boolean }
export interface SongOptions { bpm: number; offset: number; segments: Segment[]; sampleRate?: number }

export function songFromSegments(o: SongOptions): Float32Array {
  const sr = o.sampleRate ?? 22050;
  const beatLen = 60 / o.bpm;
  const totalBars = o.segments.reduce((s, g) => s + g.bars, 0);
  const out = new Float32Array(Math.ceil((o.offset + totalBars * 4 * beatLen + 0.4) * sr));
  const rnd = mulberry32(12345);

  const add = (t0: number, len: number, fn: (tt: number, n: number) => number) => {
    const i0 = Math.round(t0 * sr);
    const n = Math.round(len * sr);
    for (let n0 = 0; n0 < n && i0 + n0 < out.length; n0++) out[i0 + n0] += fn(n0 / sr, n0);
  };
  const kick = (t: number, amp: number) => {
    let ph = 0;
    add(t, 0.15, (tt) => { ph += (2 * Math.PI * (50 + 90 * Math.exp(-tt * 40))) / sr; return amp * Math.sin(ph) * Math.exp(-tt * 22); });
  };
  const snare = (t: number, amp: number) => {
    let y = 0;
    add(t, 0.18, (tt) => {
      y += 0.25 * ((rnd() * 2 - 1) - y);
      return amp * (0.9 * y + 0.35 * Math.sin(2 * Math.PI * 250 * tt) + 0.2 * Math.sin(2 * Math.PI * 400 * tt)) * Math.exp(-tt * 28);
    });
  };
  const hat = (t: number, amp: number) => {
    let y = 0;
    add(t, 0.05, (tt) => { const x = rnd() * 2 - 1; y += 0.5 * (x - y); return amp * (x - y) * Math.exp(-tt * 90); });
  };

  let bar0 = 0;
  for (const seg of o.segments) {
    if (!seg.silent) {
      const g = seg.gain ?? 1;
      for (let k = 0; k < seg.bars * 4; k++) {
        const t = o.offset + (bar0 * 4 + k) * beatLen;
        const inBar = k % 4;
        if (seg.kick ?? true) kick(t, g * (inBar === 0 ? 1 : 0.65));
        if ((seg.snare ?? false) && (inBar === 1 || inBar === 3)) snare(t, g * 0.8);
        if (seg.hat ?? false) hat(t + beatLen / 2, g * 0.6);
      }
    }
    bar0 += seg.bars;
  }
  return out;
}

export interface DrumOptions { bpm: number; offset: number; seconds: number; kick?: boolean; snare?: boolean; hat?: boolean; gaps?: [number, number][]; sampleRate?: number }

export function drumPattern(o: DrumOptions): Float32Array {
  const sr = o.sampleRate ?? 22050;
  const bars = Math.ceil((o.seconds * o.bpm) / 240);
  const full = songFromSegments({ bpm: o.bpm, offset: o.offset, sampleRate: sr, segments: [{ bars, kick: o.kick ?? true, snare: o.snare ?? false, hat: o.hat ?? false }] });
  const out = full.slice(0, Math.round(o.seconds * sr));
  for (const [a, b] of o.gaps ?? []) out.fill(0, Math.round(a * sr), Math.min(out.length, Math.round(b * sr)));
  return out;
}
```

- [ ] **Step 2: Write the failing tests**

`app/tests/analysis/spectrum.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { fft } from '../../src/analysis/dsp/fft';
import { computeSpectrum, onsetTime, HOP } from '../../src/analysis/dsp/spectrum';
import { percentile } from '../../src/analysis/dsp/util';
import { drumPattern } from '../helpers/synth';

describe('fft', () => {
  it('puts a pure tone in the right bin', () => {
    const n = 1024;
    const re = new Float32Array(n), im = new Float32Array(n);
    for (let i = 0; i < n; i++) re[i] = Math.sin((2 * Math.PI * 8 * i) / n);
    fft(re, im);
    const mag = (k: number) => Math.hypot(re[k], im[k]);
    expect(mag(8)).toBeCloseTo(n / 2, 0);
    expect(mag(9)).toBeLessThan(1);
    expect(mag(100)).toBeLessThan(1);
    expect(mag(n - 8)).toBeCloseTo(n / 2, 0);
  });
});

describe('computeSpectrum', () => {
  const sr = 22050;
  const bpm = 140, offset = 0.21;
  const audio = drumPattern({ bpm, offset, seconds: 20 });
  const spec = computeSpectrum(audio, sr);

  it('reports frame geometry', () => {
    expect(spec.frameRate).toBeCloseTo(sr / HOP, 6);
    expect(spec.frames).toBe(Math.floor((audio.length - 1024) / HOP) + 1);
    expect(spec.flux.low.length).toBe(spec.frames);
  });

  it('shows low-band flux peaks at the kicks', () => {
    const median = percentile(spec.flux.low, 0.5);
    const beat = 60 / bpm;
    let hit = 0, total = 0;
    for (let t = offset + beat; t < 18; t += beat) {
      total++;
      let best = 0;
      for (let i = 0; i < spec.frames; i++) {
        if (Math.abs(onsetTime(spec, i) - t) <= 0.06) best = Math.max(best, spec.flux.low[i]);
      }
      if (best > 3 * Math.max(median, 1e-6)) hit++;
    }
    expect(hit / total).toBeGreaterThan(0.95);
  });

  it('is flat for silence', () => {
    const s = computeSpectrum(new Float32Array(sr * 2), sr);
    expect(Math.max(...s.flux.mid)).toBe(0);
    expect(Math.max(...s.rms)).toBe(0);
  });

  it('calls the progress callback up to 1', () => {
    const seen: number[] = [];
    computeSpectrum(audio, sr, (f) => seen.push(f));
    expect(seen[seen.length - 1]).toBe(1);
    expect(seen.every((f, i) => i === 0 || f >= seen[i - 1])).toBe(true);
  });
});
```

- [ ] **Step 3: Run, confirm failure**

Run: `npx vitest run tests/analysis/spectrum.test.ts`
Expected: FAIL (modules missing).

- [ ] **Step 4: Implement FFT, util and spectrum**

`app/src/analysis/dsp/fft.ts`:
```ts
/** In-place iterative radix-2 FFT. `re.length` must be a power of two and equal `im.length`. */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const vr = re[b] * cr - im[b] * ci;
        const vi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - vr; im[b] = im[a] - vi;
        re[a] += vr; im[a] += vi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}
```

`app/src/analysis/dsp/util.ts`:
```ts
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function percentile(a: ArrayLike<number>, p: number): number {
  if (a.length === 0) return 0;
  const c = Float32Array.from(a as ArrayLike<number>).sort();
  return c[Math.min(c.length - 1, Math.max(0, Math.floor(p * (c.length - 1))))];
}

/** Linear interpolation of `a` at fractional index `x`; 0 outside the array. */
export function lerpAt(a: ArrayLike<number>, x: number): number {
  if (x < 0) return 0;
  const i = Math.floor(x);
  if (i + 1 >= a.length) return i < a.length ? a[i] : 0;
  const f = x - i;
  return a[i] * (1 - f) + a[i + 1] * f;
}
```

`app/src/analysis/dsp/spectrum.ts`:
```ts
import { fft } from './fft';

export const FRAME = 1024;
export const HOP = 256;
/**
 * Calibration knob: log-spectral flux peaks in the first frame whose window contains an onset, so the onset
 * is roughly at the END of that window. Adjust this single constant if the grid-offset tests show a constant bias.
 */
export const ONSET_DELAY_SAMPLES = FRAME - HOP / 2;
export const BANDS = { low: [30, 150], mid: [200, 3000], high: [6000, 11000] } as const;
const GAMMA = 20;

export type BandName = keyof typeof BANDS;
export type PerBand = Record<BandName, Float32Array>;

export interface Spectrum {
  sampleRate: number;
  frameRate: number; // frames per second = sampleRate / HOP
  frames: number;
  flux: PerBand;     // log-compressed positive spectral flux per band
  energy: PerBand;   // log10 mean power per band
  rms: Float32Array;
  centroid: Float32Array; // Hz
}

export const onsetTime = (spec: Spectrum, frame: number) => (frame * HOP + ONSET_DELAY_SAMPLES) / spec.sampleRate;

function binRange(f0: number, f1: number, sr: number): [number, number] {
  return [Math.max(1, Math.ceil((f0 * FRAME) / sr)), Math.min(FRAME / 2, Math.floor((f1 * FRAME) / sr))];
}

export function computeSpectrum(samples: Float32Array, sampleRate: number, onProgress?: (fraction: number) => void): Spectrum {
  const frames = Math.max(0, Math.floor((samples.length - FRAME) / HOP) + 1);
  const mk = () => new Float32Array(frames);
  const flux: PerBand = { low: mk(), mid: mk(), high: mk() };
  const energy: PerBand = { low: mk(), mid: mk(), high: mk() };
  const rms = mk(), centroid = mk();

  const win = new Float32Array(FRAME);
  for (let i = 0; i < FRAME; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1));
  const names = ['low', 'mid', 'high'] as const;
  const ranges = { low: binRange(...BANDS.low, sampleRate), mid: binRange(...BANDS.mid, sampleRate), high: binRange(...BANDS.high, sampleRate) };

  const bins = FRAME / 2 + 1;
  const re = new Float32Array(FRAME), im = new Float32Array(FRAME);
  const mag = new Float32Array(bins), logMag = new Float32Array(bins), prev = new Float32Array(bins);
  const binHz = sampleRate / FRAME;

  for (let f = 0; f < frames; f++) {
    const base = f * HOP;
    let sq = 0;
    for (let i = 0; i < FRAME; i++) {
      const s = samples[base + i];
      sq += s * s;
      re[i] = s * win[i];
      im[i] = 0;
    }
    fft(re, im);
    let magSum = 0, weighted = 0;
    for (let k = 0; k < bins; k++) {
      const m = Math.hypot(re[k], im[k]);
      mag[k] = m;
      logMag[k] = Math.log1p(m * GAMMA);
      magSum += m;
      weighted += m * k;
    }
    rms[f] = Math.sqrt(sq / FRAME);
    centroid[f] = magSum > 1e-9 ? (weighted / magSum) * binHz : 0;
    for (const name of names) {
      const [k0, k1] = ranges[name];
      const n = Math.max(1, k1 - k0 + 1);
      let fl = 0, en = 0;
      for (let k = k0; k <= k1; k++) {
        const d = logMag[k] - prev[k];
        if (d > 0) fl += d;
        en += mag[k] * mag[k];
      }
      flux[name][f] = f === 0 ? 0 : fl / n;
      energy[name][f] = Math.log10(1e-10 + en / n);
    }
    prev.set(logMag);
    if (onProgress && f % 512 === 0) onProgress(f / frames);
  }
  onProgress?.(1);
  return { sampleRate, frameRate: sampleRate / HOP, frames, flux, energy, rms, centroid };
}
```

- [ ] **Step 5: Run tests and typecheck**

Run: `npx vitest run tests/analysis/spectrum.test.ts && npx tsc --noEmit`
Expected: PASS. If the kick-flux test fails because the kick energy sits below the `GAMMA` log knee or the band edges, adjust `GAMMA` or the kick generator amplitude in `synth.ts` and report what you changed; do not loosen the test thresholds.

- [ ] **Step 6: Commit**

```bash
git add app/src app/tests && git commit -m "feat: synthetic drum generator, FFT and band spectrum features"
```

---

### Task 3: Tempo, grid offset and downbeat estimation

**Files:**
- Create: `app/src/analysis/dsp/tempo.ts`
- Test: `app/tests/analysis/tempo.test.ts`

**Interfaces:**
- Consumes: `Spectrum`, `ONSET_DELAY_SAMPLES` (spectrum.ts), `percentile`, `clamp01`, `lerpAt` (util.ts), `normalizeOffset` (tempoMath.ts)
- Produces: `interface TempoEstimate { bpm: number; offset: number; confidence: number; alternatives: { bpm: number; score: number }[] }`, `onsetFunction(spec): Float32Array`, `estimateTempo(spec: Spectrum): TempoEstimate`

Algorithm (all constants may be tuned to satisfy the tests): onset function = per-band 95th-percentile-normalised flux, weighted low 1.0 + mid 0.8 + high 0.4, minus a ±0.4 s moving mean, half-wave rectified. Autocorrelate for lags covering 55–215 BPM. Score each candidate BPM (scan 55–215 in 0.25 steps) as `(ac(L) + 0.5·ac(2L) + 0.25·ac(L/2)) × prior(bpm)` with `prior = exp(-0.5·(log2(bpm/130)/0.9)²)`. Take the best peak, refine BPM in ±1.5 at 0.05 steps by the best mean grid-fit score (mean of the onset function sampled at `phase + k·beatFrames`, searching the phase at 0.5-frame steps), round to 0.1, then recompute the phase at the rounded BPM. The downbeat is the beat position (0–3) with the highest mean low-band flux. `offset = normalizeOffset((phase + j·beatFrames)/frameRate + ONSET_DELAY_SAMPLES/sampleRate, bpm)`. Confidence = `0.5·(1 − runnerUp/best) + 0.5·clamp01((best/mean − 1)/3)` where `runnerUp` is the best peak that is not a half/double/third/triple/⅔/1½ relation of the best.

- [ ] **Step 1: Write the failing tests**

`app/tests/analysis/tempo.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { computeSpectrum } from '../../src/analysis/dsp/spectrum';
import { estimateTempo } from '../../src/analysis/dsp/tempo';
import { signedOffsetDelta } from '../../src/analysis/tempoMath';
import { drumPattern, mulberry32 } from '../helpers/synth';

const sr = 22050;
const estimate = (audio: Float32Array) => estimateTempo(computeSpectrum(audio, sr));

describe('estimateTempo on synthetic drum loops', () => {
  for (const bpm of [100, 128, 140, 148]) {
    for (const offset of [0.21, 0.37]) {
      it(`finds ${bpm} BPM with offset ${offset}`, () => {
        const e = estimate(drumPattern({ bpm, offset, seconds: 40, snare: true, hat: true }));
        expect(Math.abs(e.bpm - bpm)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(signedOffsetDelta(e.offset, offset, bpm))).toBeLessThanOrEqual(0.03);
        expect(e.confidence).toBeGreaterThanOrEqual(0.5);
        expect(e.confidence).toBeLessThanOrEqual(1);
      });
    }
  }

  it('also works with a kick-only loop', () => {
    const e = estimate(drumPattern({ bpm: 140, offset: 0.3, seconds: 40 }));
    expect(Math.abs(e.bpm - 140)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(signedOffsetDelta(e.offset, 0.3, 140))).toBeLessThanOrEqual(0.03);
  });

  it('keeps the grid locked across a stop in the middle', () => {
    const e = estimate(drumPattern({ bpm: 140, offset: 0.21, seconds: 48, snare: true, hat: true, gaps: [[16, 26]] }));
    expect(Math.abs(e.bpm - 140)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(signedOffsetDelta(e.offset, 0.21, 140))).toBeLessThanOrEqual(0.03);
  });

  it('reports low confidence for noise', () => {
    const rnd = mulberry32(7);
    const noise = Float32Array.from({ length: sr * 20 }, () => (rnd() * 2 - 1) * 0.3);
    expect(estimate(noise).confidence).toBeLessThanOrEqual(0.5);
  });

  it('lists alternative tempos below the best score', () => {
    const e = estimate(drumPattern({ bpm: 128, offset: 0.2, seconds: 40, snare: true, hat: true }));
    expect(e.alternatives.length).toBeGreaterThan(0);
    for (const a of e.alternatives) expect(a.score).toBeLessThanOrEqual(1);
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/analysis/tempo.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement**

`app/src/analysis/dsp/tempo.ts`:
```ts
import { normalizeOffset } from '../tempoMath';
import { ONSET_DELAY_SAMPLES, type Spectrum } from './spectrum';
import { clamp01, lerpAt, percentile } from './util';

export interface TempoEstimate {
  bpm: number;
  offset: number;
  confidence: number;
  alternatives: { bpm: number; score: number }[]; // score relative to the best (0..1)
}

const MIN_SCAN = 55;
const MAX_SCAN = 215;
const STEP = 0.25;

const prior = (bpm: number) => Math.exp(-0.5 * Math.pow(Math.log2(bpm / 130) / 0.9, 2));

function normalize(env: Float32Array): Float32Array {
  const p = percentile(env, 0.95) + 1e-9;
  const out = new Float32Array(env.length);
  for (let i = 0; i < env.length; i++) out[i] = env[i] / p;
  return out;
}

export function onsetFunction(spec: Spectrum): Float32Array {
  const lo = normalize(spec.flux.low), mid = normalize(spec.flux.mid), hi = normalize(spec.flux.high);
  const n = spec.frames;
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = 1.0 * lo[i] + 0.8 * mid[i] + 0.4 * hi[i];
  const w = Math.max(1, Math.round(0.4 * spec.frameRate));
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + raw[i];
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - w), b = Math.min(n - 1, i + w);
    const mean = (prefix[b + 1] - prefix[a]) / (b - a + 1);
    out[i] = Math.max(0, raw[i] - mean);
  }
  return out;
}

function autocorr(x: Float32Array, maxLag: number): Float32Array {
  const n = x.length;
  const ac = new Float32Array(maxLag + 1);
  for (let lag = 1; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += x[i] * x[i + lag];
    ac[lag] = n - lag > 0 ? s / (n - lag) : 0;
  }
  return ac;
}

function pickPeaks(bpms: number[], scores: number[], minSep = 4): { bpm: number; score: number }[] {
  const cand: { bpm: number; score: number }[] = [];
  for (let i = 1; i < scores.length - 1; i++) {
    if (scores[i] >= scores[i - 1] && scores[i] > scores[i + 1]) cand.push({ bpm: bpms[i], score: scores[i] });
  }
  cand.sort((a, b) => b.score - a.score);
  const kept: { bpm: number; score: number }[] = [];
  for (const c of cand) if (kept.every((k) => Math.abs(k.bpm - c.bpm) >= minSep)) kept.push(c);
  return kept;
}

const RELATED = [0.5, 2, 1 / 3, 3, 2 / 3, 1.5];
const related = (a: number, b: number) => RELATED.some((r) => Math.abs(a / b - r) / r < 0.04);

function gridFit(odf: Float32Array, frameRate: number, bpm: number): { score: number; phase: number } {
  const bf = (60 / bpm) * frameRate;
  let best = -1, bestPhase = 0;
  for (let p = 0; p < bf; p += 0.5) {
    let s = 0, c = 0;
    for (let pos = p; pos < odf.length - 1; pos += bf) { s += lerpAt(odf, pos); c++; }
    const m = c > 0 ? s / c : 0;
    if (m > best) { best = m; bestPhase = p; }
  }
  return { score: best, phase: bestPhase };
}

function peakNear(a: Float32Array, pos: number, r: number): number {
  const c = Math.round(pos);
  let m = 0;
  for (let i = Math.max(0, c - r); i <= Math.min(a.length - 1, c + r); i++) if (a[i] > m) m = a[i];
  return m;
}

export function estimateTempo(spec: Spectrum): TempoEstimate {
  const fr = spec.frameRate;
  const odf = onsetFunction(spec);
  const maxLag = 2 * Math.ceil((60 / MIN_SCAN) * fr) + 4;
  const ac = autocorr(odf, maxLag);

  const bpms: number[] = [], scores: number[] = [];
  for (let bpm = MIN_SCAN; bpm <= MAX_SCAN + 1e-9; bpm += STEP) {
    const L = (60 / bpm) * fr;
    bpms.push(bpm);
    scores.push((lerpAt(ac, L) + 0.5 * lerpAt(ac, 2 * L) + 0.25 * lerpAt(ac, L / 2)) * prior(bpm));
  }
  const peaks = pickPeaks(bpms, scores);
  if (peaks.length === 0 || peaks[0].score <= 0) {
    return { bpm: 120, offset: 0, confidence: 0, alternatives: [] };
  }
  const best = peaks[0];
  const mean = scores.reduce((s, v) => s + v, 0) / scores.length;
  const runnerUp = peaks.find((p) => !related(p.bpm, best.bpm))?.score ?? 0;
  const confidence = clamp01(0.5 * (1 - runnerUp / best.score) + 0.5 * clamp01((best.score / mean - 1) / 3));

  let bestBpm = best.bpm, bestScore = -1;
  for (let b = best.bpm - 1.5; b <= best.bpm + 1.5 + 1e-9; b += 0.05) {
    const fit = gridFit(odf, fr, b);
    if (fit.score > bestScore) { bestScore = fit.score; bestBpm = b; }
  }
  const bpm = Math.round(bestBpm * 10) / 10;
  const fit = gridFit(odf, fr, bpm);

  const bf = (60 / bpm) * fr;
  const sums = [0, 0, 0, 0], counts = [0, 0, 0, 0];
  for (let k = 0, pos = fit.phase; pos < spec.flux.low.length - 3; k++, pos += bf) {
    sums[k % 4] += peakNear(spec.flux.low, pos, 2);
    counts[k % 4]++;
  }
  let bestJ = 0, bestMean = -1;
  for (let j = 0; j < 4; j++) {
    const m = counts[j] > 0 ? sums[j] / counts[j] : 0;
    if (m > bestMean) { bestMean = m; bestJ = j; }
  }
  const offset = normalizeOffset((fit.phase + bestJ * bf) / fr + ONSET_DELAY_SAMPLES / spec.sampleRate, bpm);

  return {
    bpm, offset, confidence,
    alternatives: peaks.slice(1, 5).map((p) => ({ bpm: p.bpm, score: p.score / best.score })),
  };
}
```

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest run tests/analysis/tempo.test.ts && npx tsc --noEmit`
Expected: PASS. If offsets are consistently biased by a constant (for example all about 20–40 ms off), calibrate `ONSET_DELAY_SAMPLES` in `spectrum.ts` (the spectrum and later hit tests must still pass) and describe the measured bias and your change in the report. If confidence thresholds fail, tune the confidence formula constants, not the tests.

- [ ] **Step 5: Commit**

```bash
git add app/src app/tests && git commit -m "feat: tempo, grid offset and downbeat estimation"
```

---

### Task 4: Drum hit detection

**Files:**
- Create: `app/src/analysis/dsp/hits.ts`
- Test: `app/tests/analysis/hits.test.ts`

**Interfaces:**
- Consumes: `Spectrum`, `onsetTime` (spectrum.ts), `percentile`, `clamp01` (util.ts), `Hit`, `DrumLane` (analysis/types.ts)
- Produces: `pickHits(spec: Spectrum): Record<DrumLane, Hit[]>` — each list sorted by time, `strength` in 0..1

Algorithm (constants may be tuned to satisfy the tests): per band, peak-pick the flux envelope: a frame is a candidate if it is a local maximum, exceeds `localMean + k·localStd` over a ±0.5 s window (k = 1.0 low, 1.0 mid, 0.8 high), and exceeds 20% of the band's 95th percentile. Enforce a 40 ms minimum gap, keeping the stronger candidate. `strength = clamp01(value / p95)`. Lane mapping: low = kick, mid = snare, high = hat. A snare candidate within 25 ms of a kick is dropped unless its strength is at least the kick's strength.

- [ ] **Step 1: Write the failing tests**

`app/tests/analysis/hits.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { computeSpectrum } from '../../src/analysis/dsp/spectrum';
import { pickHits } from '../../src/analysis/dsp/hits';
import type { Hit } from '../../src/analysis/types';
import { drumPattern } from '../helpers/synth';

const sr = 22050;
const bpm = 140, offset = 0.21, beat = 60 / bpm;

function recall(hits: Hit[], times: number[], tol = 0.04) {
  return times.filter((t) => hits.some((h) => Math.abs(h.t - t) <= tol)).length / times.length;
}
const beats = (pred: (k: number) => boolean, shift = 0, end = 28) => {
  const out: number[] = [];
  for (let k = 1; offset + k * beat + shift < end; k++) if (pred(k)) out.push(offset + k * beat + shift);
  return out;
};

describe('pickHits', () => {
  const full = pickHits(computeSpectrum(drumPattern({ bpm, offset, seconds: 30, snare: true, hat: true }), sr));

  it('finds kicks on the beat', () => {
    expect(recall(full.kick, beats(() => true))).toBeGreaterThanOrEqual(0.9);
  });
  it('finds snares on beats 2 and 4', () => {
    expect(recall(full.snare, beats((k) => k % 4 === 1 || k % 4 === 3))).toBeGreaterThanOrEqual(0.8);
  });
  it('finds hats on the off-eighths', () => {
    expect(recall(full.hat, beats(() => true, beat / 2))).toBeGreaterThanOrEqual(0.7);
  });
  it('returns sorted hits with strengths in 0..1', () => {
    for (const lane of [full.kick, full.snare, full.hat]) {
      lane.forEach((h, i) => {
        expect(h.strength).toBeGreaterThanOrEqual(0);
        expect(h.strength).toBeLessThanOrEqual(1);
        if (i > 0) expect(h.t).toBeGreaterThan(lane[i - 1].t);
      });
    }
  });

  it('does not invent snares or many hats from a kick-only loop', () => {
    const k = pickHits(computeSpectrum(drumPattern({ bpm, offset, seconds: 30 }), sr));
    expect(k.kick.length).toBeGreaterThan(40);
    expect(k.snare.length).toBeLessThanOrEqual(0.15 * k.kick.length);
    expect(k.hat.length).toBeLessThanOrEqual(0.25 * k.kick.length);
  });

  it('finds nothing in silence', () => {
    const s = pickHits(computeSpectrum(new Float32Array(sr * 5), sr));
    expect(s.kick.length + s.snare.length + s.hat.length).toBe(0);
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/analysis/hits.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement**

`app/src/analysis/dsp/hits.ts`:
```ts
import type { DrumLane, Hit } from '../types';
import { onsetTime, type Spectrum } from './spectrum';
import { clamp01, percentile } from './util';

const MIN_GAP_SEC = 0.04;
const KICK_SNARE_GUARD_SEC = 0.025;

interface Peak { frame: number; strength: number }

function pickPeaks(env: Float32Array, frameRate: number, k: number, floorFrac = 0.2): Peak[] {
  const n = env.length;
  const p95 = percentile(env, 0.95);
  if (n < 3 || p95 <= 1e-9) return [];
  const w = Math.max(1, Math.round(0.5 * frameRate));
  const s1 = new Float64Array(n + 1), s2 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { s1[i + 1] = s1[i] + env[i]; s2[i + 1] = s2[i] + env[i] * env[i]; }

  const cand: Peak[] = [];
  for (let i = 1; i < n - 1; i++) {
    const v = env[i];
    if (v <= env[i - 1] || v < env[i + 1]) continue;
    const a = Math.max(0, i - w), b = Math.min(n - 1, i + w);
    const cnt = b - a + 1;
    const mean = (s1[b + 1] - s1[a]) / cnt;
    const variance = Math.max(0, (s2[b + 1] - s2[a]) / cnt - mean * mean);
    if (v > mean + k * Math.sqrt(variance) && v > floorFrac * p95) cand.push({ frame: i, strength: clamp01(v / p95) });
  }
  const minGap = Math.max(1, Math.round(MIN_GAP_SEC * frameRate));
  const kept: Peak[] = [];
  for (const c of cand) {
    const last = kept[kept.length - 1];
    if (last && c.frame - last.frame < minGap) { if (c.strength > last.strength) kept[kept.length - 1] = c; }
    else kept.push(c);
  }
  return kept;
}

export function pickHits(spec: Spectrum): Record<DrumLane, Hit[]> {
  const toHits = (peaks: Peak[]): Hit[] => peaks.map((p) => ({ t: onsetTime(spec, p.frame), strength: p.strength }));
  const kick = toHits(pickPeaks(spec.flux.low, spec.frameRate, 1.0));
  let snare = toHits(pickPeaks(spec.flux.mid, spec.frameRate, 1.0));
  const hat = toHits(pickPeaks(spec.flux.high, spec.frameRate, 0.8));

  snare = snare.filter((s) => {
    const near = kick.find((k) => Math.abs(k.t - s.t) <= KICK_SNARE_GUARD_SEC);
    return !near || s.strength >= near.strength;
  });
  return { kick, snare, hat };
}
```

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest run tests/analysis/hits.test.ts && npx tsc --noEmit`
Expected: PASS. Tune `k`, `floorFrac`, the guard window or the synth hit levels (and say what you changed) if recall or phantom-hit tests fail; do not change the test thresholds.

- [ ] **Step 5: Commit**

```bash
git add app/src app/tests && git commit -m "feat: kick, snare and hat detection"
```

---

### Task 5: Section detection

**Files:**
- Create: `app/src/analysis/dsp/sections.ts`
- Test: `app/tests/analysis/sections.test.ts`

**Interfaces:**
- Consumes: `Spectrum` (spectrum.ts), `percentile` (util.ts), `barLength` (tempoMath.ts), `Tempo` (model/types.ts), `SectionGuess`, `SectionLabel` (analysis/types.ts)
- Produces: `detectSections(spec: Spectrum, tempo: Tempo, duration: number): SectionGuess[]` — first start is 0, later starts are exactly `offset + k·barLength` for an integer `k`, strictly increasing

Algorithm (constants may be tuned): `nBars = floor((duration − offset)/barLength + 0.25)`; fewer than 4 bars returns a single `verse` at 0. Per bar (starting at `offset`): mean of low, mid and high log energy, loudness in dB (`20·log10(mean rms + 1e-6)`), log of mean centroid, mean mid flux; z-score each feature across bars. Silent bar: loudness `< max(−55, median − 18)` dB. Self-similarity matrix = cosine of feature vectors. Novelty at bar boundary `i` = checkerboard kernel of half-size `L = min(4, floor(nBars/3))` (sign `+` when both offsets have the same sign, `−` otherwise) summed over `S[i+a][i+b]`, divided by `(2L)²`. Novelty peaks: local maxima above `max(0.05, mean + 0.8·std)`, greedily kept with at least 4 bars between them. Each maximal run of silent bars adds boundaries at its first bar and at the bar after it (priority over novelty peaks); boundaries closer than 2 bars are merged keeping the higher priority, then the earlier. Per section: mean loudness, slope of loudness in dB per bar, mean low-energy z-score (`lowZ`), silent fraction. Labels, first matching rule: silent fraction ≥ 0.5 → `break`; first section → `intro`; last section with loudness ≤ the sections' median → `outro`; loudness ≥ 70th percentile of sections → `drop` if `lowZ ≥ 0` else `chorus`; slope ≥ 0.15 dB/bar and the next section is loud (≥ the 70th percentile) → `build`; loudness ≤ 35th percentile and `lowZ < 0` → `break`; else `verse`. Confidence is a heuristic in 0.3–0.9 (higher when the metrics are well past their thresholds).

- [ ] **Step 1: Write the failing tests**

`app/tests/analysis/sections.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { computeSpectrum } from '../../src/analysis/dsp/spectrum';
import { detectSections } from '../../src/analysis/dsp/sections';
import { barLength } from '../../src/analysis/tempoMath';
import { songFromSegments } from '../helpers/synth';

const sr = 22050, bpm = 140, offset = 0.1;
const bl = barLength(bpm);
const audio = songFromSegments({
  bpm, offset, sampleRate: sr,
  segments: [
    { bars: 8, kick: true, gain: 0.3 },                         // quiet intro
    { bars: 16, kick: true, snare: true, hat: true, gain: 1 },   // full
    { bars: 4, silent: true },                                   // stop
    { bars: 16, kick: true, snare: true, hat: true, gain: 1 },   // full again
    { bars: 8, kick: true, gain: 0.3 },                          // quiet end
  ],
});
const duration = audio.length / sr;
const sections = detectSections(computeSpectrum(audio, sr), { bpm, offset }, duration);

describe('detectSections', () => {
  it('starts at zero and keeps boundaries on bar lines', () => {
    expect(sections[0].start).toBe(0);
    sections.slice(1).forEach((s, i) => {
      const bars = (s.start - offset) / bl;
      expect(Math.abs(bars - Math.round(bars))).toBeLessThan(1e-6);
      expect(s.start).toBeGreaterThan(sections[i].start);
    });
  });

  it('finds the structural changes within one bar', () => {
    for (const bar of [8, 24, 28, 44]) {
      const t = offset + bar * bl;
      expect(sections.some((s) => Math.abs(s.start - t) <= bl + 1e-6)).toBe(true);
    }
    expect(sections.length).toBeLessThanOrEqual(8);
  });

  it('labels the stop as a break, the first section intro and the last outro', () => {
    const at = (t: number) => [...sections].reverse().find((s) => s.start <= t)!;
    expect(at(offset + 25.5 * bl).label).toBe('break');
    expect(sections[0].label).toBe('intro');
    expect(sections[sections.length - 1].label).toBe('outro');
  });

  it('gives every section a confidence in 0..1', () => {
    for (const s of sections) { expect(s.confidence).toBeGreaterThanOrEqual(0); expect(s.confidence).toBeLessThanOrEqual(1); }
  });

  it('returns a single section for very short material', () => {
    const short = songFromSegments({ bpm, offset, sampleRate: sr, segments: [{ bars: 2 }] });
    const s = detectSections(computeSpectrum(short, sr), { bpm, offset }, short.length / sr);
    expect(s).toHaveLength(1);
    expect(s[0].start).toBe(0);
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/analysis/sections.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement**

`app/src/analysis/dsp/sections.ts`:
```ts
import type { Tempo } from '../../model/types';
import type { SectionGuess, SectionLabel } from '../types';
import { barLength } from '../tempoMath';
import type { Spectrum } from './spectrum';
import { clamp01, percentile } from './util';

const mean = (a: ArrayLike<number>, i0 = 0, i1 = a.length) => {
  let s = 0;
  for (let i = i0; i < i1; i++) s += a[i];
  return i1 > i0 ? s / (i1 - i0) : 0;
};

export function detectSections(spec: Spectrum, tempo: Tempo, duration: number): SectionGuess[] {
  const bl = barLength(tempo.bpm);
  const fr = spec.frameRate;
  const nBars = Math.floor((duration - tempo.offset) / bl + 0.25);
  if (nBars < 4) return [{ start: 0, label: 'verse', confidence: 0.2 }];

  // 1. per-bar features
  const loud = new Float64Array(nBars);
  const raw: number[][] = [];
  for (let b = 0; b < nBars; b++) {
    const f0 = Math.min(spec.frames - 1, Math.max(0, Math.floor((tempo.offset + b * bl) * fr)));
    const f1 = Math.min(spec.frames, Math.max(f0 + 1, Math.floor((tempo.offset + (b + 1) * bl) * fr)));
    loud[b] = 20 * Math.log10(mean(spec.rms, f0, f1) + 1e-6);
    raw.push([
      mean(spec.energy.low, f0, f1), mean(spec.energy.mid, f0, f1), mean(spec.energy.high, f0, f1),
      loud[b], Math.log(mean(spec.centroid, f0, f1) + 1), mean(spec.flux.mid, f0, f1),
    ]);
  }
  const dims = raw[0].length;
  const z = raw.map((v) => v.slice());
  for (let d = 0; d < dims; d++) {
    const col = raw.map((v) => v[d]);
    const m = mean(col);
    const sd = Math.sqrt(mean(col.map((x) => (x - m) * (x - m)))) || 1;
    for (let b = 0; b < nBars; b++) z[b][d] = (raw[b][d] - m) / sd;
  }
  const lowZ = z.map((v) => v[0]);

  // 2. silent bars
  const silentCut = Math.max(-55, percentile(Array.from(loud), 0.5) - 18);
  const silent = Array.from(loud, (l) => l < silentCut);

  // 3. self-similarity and novelty
  const norm = z.map((v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0)));
  const sim = (i: number, j: number) => {
    if (norm[i] < 1e-9 || norm[j] < 1e-9) return 0;
    let s = 0;
    for (let d = 0; d < dims; d++) s += z[i][d] * z[j][d];
    return s / (norm[i] * norm[j]);
  };
  const L = Math.min(4, Math.floor(nBars / 3));
  const nov = new Float64Array(nBars + 1);
  for (let i = L; i <= nBars - L; i++) {
    let v = 0;
    for (let a = -L; a < L; a++) for (let b = -L; b < L; b++) v += ((a < 0) === (b < 0) ? 1 : -1) * sim(i + a, i + b);
    nov[i] = v / ((2 * L) * (2 * L));
  }
  const valid = Array.from(nov.slice(L, nBars - L + 1));
  const thr = Math.max(0.05, mean(valid) + 0.8 * Math.sqrt(mean(valid.map((x) => (x - mean(valid)) ** 2))));
  const peaks: number[] = [];
  for (let i = L; i <= nBars - L; i++) {
    if (nov[i] > thr && nov[i] >= (nov[i - 1] ?? -Infinity) && nov[i] >= (nov[i + 1] ?? -Infinity)) peaks.push(i);
  }
  peaks.sort((a, b) => nov[b] - nov[a]);
  const novBounds: number[] = [];
  for (const p of peaks) if (novBounds.every((q) => Math.abs(q - p) >= 4)) novBounds.push(p);

  // 4. boundaries (silence has priority)
  const marks = new Map<number, number>(); // bar index -> priority
  for (const p of novBounds) marks.set(p, 1);
  for (let b = 0; b < nBars; b++) {
    if (!silent[b]) continue;
    if (b === 0 || !silent[b - 1]) if (b > 0) marks.set(b, 2);
    if (b === nBars - 1 || !silent[b + 1]) if (b + 1 < nBars) marks.set(b + 1, 2);
  }
  const sorted = [...marks.keys()].sort((a, b) => a - b);
  const bounds: number[] = [];
  for (const b of sorted) {
    const last = bounds[bounds.length - 1];
    if (last !== undefined && b - last < 2) {
      if ((marks.get(b) ?? 0) > (marks.get(last) ?? 0)) bounds[bounds.length - 1] = b;
    } else bounds.push(b);
  }
  const startBars = [0, ...bounds];

  // 5. per-section stats and labels
  const stats = startBars.map((s, i) => {
    const e = i + 1 < startBars.length ? startBars[i + 1] : nBars;
    const idx = Array.from({ length: Math.max(1, e - s) }, (_, k) => s + k);
    const l = idx.map((b) => loud[b]);
    const meanL = mean(l);
    let slope = 0;
    if (idx.length > 1) {
      const xm = (idx.length - 1) / 2;
      let num = 0, den = 0;
      l.forEach((v, k) => { num += (k - xm) * (v - meanL); den += (k - xm) ** 2; });
      slope = den > 0 ? num / den : 0;
    }
    return {
      loud: meanL, slope, lowZ: mean(idx.map((b) => lowZ[b])),
      silentFrac: idx.filter((b) => silent[b]).length / idx.length,
    };
  });
  const loudVals = stats.map((s) => s.loud);
  const loudHi = percentile(loudVals, 0.7), loudLo = percentile(loudVals, 0.35), loudMid = percentile(loudVals, 0.5);

  const labelOf = (i: number): { label: SectionLabel; confidence: number } => {
    const s = stats[i];
    const last = i === stats.length - 1;
    if (s.silentFrac >= 0.5) return { label: 'break', confidence: 0.9 };
    if (i === 0) return { label: 'intro', confidence: 0.6 };
    if (last && s.loud <= loudMid) return { label: 'outro', confidence: 0.6 };
    if (s.loud >= loudHi) return { label: s.lowZ >= 0 ? 'drop' : 'chorus', confidence: clamp01(0.5 + Math.min(0.3, (s.loud - loudHi) / 20)) };
    if (s.slope >= 0.15 && !last && stats[i + 1].loud >= loudHi) return { label: 'build', confidence: 0.5 };
    if (s.loud <= loudLo && s.lowZ < 0) return { label: 'break', confidence: 0.4 };
    return { label: 'verse', confidence: 0.4 };
  };

  return startBars.map((b, i) => ({ start: i === 0 ? 0 : tempo.offset + b * bl, ...labelOf(i) }));
}
```

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest run tests/analysis/sections.test.ts && npx tsc --noEmit`
Expected: PASS. The stop in the test is bars 24–27; the silence boundaries are at bars 24 and 28. If a boundary or label test fails, tune the thresholds or the novelty kernel and report what you changed; do not weaken the tests.

- [ ] **Step 5: Commit**

```bash
git add app/src app/tests && git commit -m "feat: section detection with bar-aligned boundaries and heuristic labels"
```

---

### Task 6: analyze(), worker, client and the real-track check (gate)

**Files:**
- Create: `app/src/analysis/errors.ts`, `app/src/analysis/analyze.ts`, `app/src/analysis/protocol.ts`, `app/src/analysis/worker.ts`, `app/src/analysis/client.ts`
- Create: `app/scripts/analyze-samples.ts`, `app/scripts/sample-expectations.json`
- Modify: `app/package.json` (add the `analyze:samples` script)
- Test: `app/tests/analysis/analyze.test.ts`

**Interfaces:**
- Consumes: `computeSpectrum`, `estimateTempo`, `pickHits`, `detectSections`, `AnalysisResult`
- Produces:
  - `errors.ts`: `class AnalysisError extends Error { constructor(public code: 'too-short' | 'silent' | 'failed', message: string) }`
  - `analyze.ts`: `interface AnalysisProgress { stage: 'spectrum' | 'tempo' | 'hits' | 'sections'; fraction: number }`, `MIN_SECONDS = 8`, `analyze(samples: Float32Array, sampleRate: number, onProgress?: (p: AnalysisProgress) => void): AnalysisResult` (throws `AnalysisError('too-short' | 'silent')`)
  - `protocol.ts`: `WorkerRequest`, `WorkerResponse`
  - `client.ts`: `prepareMono(buffer: AudioBuffer, targetRate?: number): Promise<Float32Array>`, `interface AnalysisJob { promise: Promise<AnalysisResult>; cancel(): void }`, `startAnalysis(buffer, onProgress, timeoutMs?): AnalysisJob` (cancel rejects with `DOMException('Aborted', 'AbortError')`)

- [ ] **Step 1: Write the failing tests**

`app/tests/analysis/analyze.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { analyze, type AnalysisProgress } from '../../src/analysis/analyze';
import { AnalysisError } from '../../src/analysis/errors';
import { songFromSegments } from '../helpers/synth';

const sr = 22050;
const song = songFromSegments({
  bpm: 140, offset: 0.1, sampleRate: sr,
  segments: [
    { bars: 8, kick: true, gain: 0.3 },
    { bars: 16, kick: true, snare: true, hat: true },
    { bars: 4, silent: true },
    { bars: 16, kick: true, snare: true, hat: true },
    { bars: 8, kick: true, gain: 0.3 },
  ],
});

describe('analyze', () => {
  const progress: AnalysisProgress[] = [];
  const result = analyze(song, sr, (p) => progress.push(p));

  it('detects tempo, hits and sections', () => {
    expect(Math.abs(result.detected.bpm - 140)).toBeLessThanOrEqual(0.5);
    expect(result.hits.kick.length).toBeGreaterThan(50);
    expect(result.hits.snare.length).toBeGreaterThan(20);
    expect(result.hits.hat.length).toBeGreaterThan(20);
    expect(result.sections.length).toBeGreaterThanOrEqual(3);
    expect(result.durationSec).toBeCloseTo(song.length / sr, 6);
    expect(result.analysisMs).toBeGreaterThanOrEqual(0);
  });

  it('reports progress in stage order ending at 1', () => {
    const order = ['spectrum', 'tempo', 'hits', 'sections'];
    const idx = progress.map((p) => order.indexOf(p.stage));
    expect(idx.every((v) => v >= 0)).toBe(true);
    expect(idx.every((v, i) => i === 0 || v >= idx[i - 1])).toBe(true);
    expect(progress[progress.length - 1]).toEqual({ stage: 'sections', fraction: 1 });
  });

  it('rejects very short audio', () => {
    expect(() => analyze(new Float32Array(sr * 3), sr)).toThrowError(AnalysisError);
    try { analyze(new Float32Array(sr * 3), sr); } catch (e) { expect((e as AnalysisError).code).toBe('too-short'); }
  });

  it('rejects silence', () => {
    try { analyze(new Float32Array(sr * 12), sr); expect.unreachable(); } catch (e) { expect((e as AnalysisError).code).toBe('silent'); }
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/analysis/analyze.test.ts`
Expected: FAIL (modules missing).

- [ ] **Step 3: Implement the pure function, errors and protocol**

`app/src/analysis/errors.ts`:
```ts
export class AnalysisError extends Error {
  constructor(public code: 'too-short' | 'silent' | 'failed', message: string) {
    super(message);
    this.name = 'AnalysisError';
  }
}
```

`app/src/analysis/analyze.ts`:
```ts
import { detectSections } from './dsp/sections';
import { computeSpectrum } from './dsp/spectrum';
import { estimateTempo } from './dsp/tempo';
import { pickHits } from './dsp/hits';
import { AnalysisError } from './errors';
import type { AnalysisResult } from './types';

export interface AnalysisProgress { stage: 'spectrum' | 'tempo' | 'hits' | 'sections'; fraction: number }
export const MIN_SECONDS = 8;

export function analyze(samples: Float32Array, sampleRate: number, onProgress?: (p: AnalysisProgress) => void): AnalysisResult {
  const durationSec = samples.length / sampleRate;
  if (durationSec < MIN_SECONDS) throw new AnalysisError('too-short', 'Audio is too short to analyse.');
  let peak = 0;
  for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > peak) peak = a; }
  if (peak < 1e-4) throw new AnalysisError('silent', 'Audio is silent.');

  const t0 = performance.now();
  const spec = computeSpectrum(samples, sampleRate, (f) => onProgress?.({ stage: 'spectrum', fraction: f }));
  onProgress?.({ stage: 'tempo', fraction: 0 });
  const est = estimateTempo(spec);
  onProgress?.({ stage: 'tempo', fraction: 1 });
  onProgress?.({ stage: 'hits', fraction: 0 });
  const hits = pickHits(spec);
  onProgress?.({ stage: 'hits', fraction: 1 });
  onProgress?.({ stage: 'sections', fraction: 0 });
  const sections = detectSections(spec, { bpm: est.bpm, offset: est.offset }, durationSec);
  onProgress?.({ stage: 'sections', fraction: 1 });

  return {
    detected: { bpm: est.bpm, offset: est.offset, confidence: est.confidence, alternatives: est.alternatives },
    hits, sections, durationSec, analysisMs: performance.now() - t0,
  };
}
```

`app/src/analysis/protocol.ts`:
```ts
import type { AnalysisProgress } from './analyze';
import type { AnalysisResult } from './types';

export interface WorkerRequest { id: number; samples: Float32Array; sampleRate: number }
export type WorkerResponse =
  | { type: 'progress'; id: number; stage: AnalysisProgress['stage']; fraction: number }
  | { type: 'result'; id: number; result: AnalysisResult }
  | { type: 'error'; id: number; code: 'too-short' | 'silent' | 'failed'; message: string };
```

- [ ] **Step 4: Implement the worker and client**

`app/src/analysis/worker.ts`:
```ts
import { analyze } from './analyze';
import { AnalysisError } from './errors';
import type { WorkerRequest, WorkerResponse } from './protocol';

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(m: WorkerResponse): void;
};

ctx.onmessage = (e) => {
  const { id, samples, sampleRate } = e.data;
  try {
    const result = analyze(samples, sampleRate, (p) => ctx.postMessage({ type: 'progress', id, stage: p.stage, fraction: p.fraction }));
    ctx.postMessage({ type: 'result', id, result });
  } catch (err) {
    const code = err instanceof AnalysisError ? err.code : 'failed';
    ctx.postMessage({ type: 'error', id, code, message: err instanceof Error ? err.message : String(err) });
  }
};
```

`app/src/analysis/client.ts`:
```ts
import type { AnalysisProgress } from './analyze';
import { AnalysisError } from './errors';
import type { WorkerRequest, WorkerResponse } from './protocol';
import type { AnalysisResult } from './types';

const ANALYSIS_RATE = 22050;

export async function prepareMono(buffer: AudioBuffer, targetRate = ANALYSIS_RATE): Promise<Float32Array> {
  const length = Math.max(1, Math.ceil(buffer.duration * targetRate));
  const ctx = new OfflineAudioContext(1, length, targetRate);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.start();
  const rendered = await ctx.startRendering();
  return rendered.getChannelData(0).slice();
}

export interface AnalysisJob { promise: Promise<AnalysisResult>; cancel(): void }

let nextId = 1;

export function startAnalysis(buffer: AudioBuffer, onProgress: (p: AnalysisProgress) => void, timeoutMs = 180_000): AnalysisJob {
  const id = nextId++;
  let worker: Worker | null = null;
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rejectFn: (e: unknown) => void = () => undefined;

  const finish = () => { settled = true; clearTimeout(timer); worker?.terminate(); worker = null; };

  const promise = new Promise<AnalysisResult>((resolve, reject) => {
    rejectFn = reject;
    prepareMono(buffer)
      .then((samples) => {
        if (settled) return;
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
          const m = e.data;
          if (m.id !== id || settled) return;
          if (m.type === 'progress') onProgress({ stage: m.stage, fraction: m.fraction });
          else if (m.type === 'result') { finish(); resolve(m.result); }
          else { finish(); reject(new AnalysisError(m.code, m.message)); }
        };
        worker.onerror = (e) => { if (settled) return; finish(); reject(new AnalysisError('failed', e.message || 'Analysis worker failed.')); };
        timer = setTimeout(() => { if (settled) return; finish(); reject(new AnalysisError('failed', 'Analysis timed out.')); }, timeoutMs);
        const req: WorkerRequest = { id, samples, sampleRate: ANALYSIS_RATE };
        worker.postMessage(req, [samples.buffer]);
      })
      .catch((err) => {
        if (settled) return;
        finish();
        reject(new AnalysisError('failed', err instanceof Error ? err.message : String(err)));
      });
  });

  return {
    promise,
    cancel() {
      if (settled) return;
      finish();
      rejectFn(new DOMException('Aborted', 'AbortError'));
    },
  };
}
```

- [ ] **Step 5: Run unit tests and typecheck**

Run: `npx vitest run tests/analysis/analyze.test.ts && npx tsc --noEmit`
Expected: PASS. Also confirm the production build compiles the worker: `npx vite build` (then delete `app/dist`).

- [ ] **Step 6: Write the real-track check script**

`app/scripts/sample-expectations.json`:
```json
{
  "Untitled-441 - Get Weird": { "bpm": 140 },
  "Untitled-455 - Shut The Whole World Out": { "bpm": 148 }
}
```

`app/scripts/analyze-samples.ts` (run from `app/` with `npm run analyze:samples`; needs `ffmpeg` on the PATH; reads `../Docs/Sample Tracks` in place and never copies audio):
```ts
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
```

Add to `app/package.json` scripts: `"analyze:samples": "vite-node scripts/analyze-samples.ts"`. If `npx vite-node --version` is not found, run `npm install -D vite-node@^2` (matches Vitest 2).

- [ ] **Step 7: Run the real-track check**

Run (from `app/`): `npm run analyze:samples`
Expected: for each track the script prints BPM against the expected value (140 and 148, tolerance 0.5), analysis time, hit counts, kick-to-grid statistics and the section list. Copy the full output into the task report. Do NOT tune on these tracks inside this task beyond obvious defects; this run is the measurement.

- [ ] **Step 8: Commit**

```bash
git add app/src app/tests app/scripts app/package.json app/package-lock.json && git commit -m "feat: analyze() pipeline, worker, client and real-track check script"
```

**GATE (controller):** after this task, STOP. Present the script output to the user (BPM against 140 and 148, analysis time, kick-to-grid statistics, section lists). Do not start Task 7 until the user has said whether detection is good enough, needs tuning, or should fall back to Essentia.js (AGPL; the user must approve that choice). Record the measured results in a "Spike result" section at the end of `Docs/superpowers/specs/2026-10-04-phase-2-analysis-design.md` and commit it.

---

### Task 6b: Tune detection against the Drums stems (local ground truth)

Inserted after the Task 6 gate: the first real-track measurement showed Get Weird correct (140 BPM) but Shut The Whole World Out at 146.8 instead of 148, and a noisy kick lane (about 2.7 kick hits per beat, alignment to the grid no better than chance) because the low band also fires on bass notes. The user chose to tune using each track's Drums stem as ground truth.

**Files:**
- Create: `app/src/analysis/metrics.ts`, `app/tests/analysis/metrics.test.ts`
- Modify: `app/scripts/analyze-samples.ts`
- Modify as needed: `app/src/analysis/dsp/spectrum.ts`, `dsp/tempo.ts`, `dsp/hits.ts`
- Modify: `app/tests/helpers/synth.ts`, `app/tests/analysis/hits.test.ts`, `app/tests/analysis/tempo.test.ts`
- Modify: `Docs/superpowers/specs/2026-10-04-phase-2-analysis-design.md` (update the "Spike result" section with the after numbers)

**Interfaces:**
- Public API stays: `analyze`, `computeSpectrum`, `estimateTempo`, `pickHits`, `detectSections` keep their signatures and existing result fields. `Spectrum` may gain extra fields (for example a percussive-flux envelope) but existing fields stay.
- Produces: `metrics.ts`: `matchHits(detected: Hit[], reference: Hit[], toleranceSec: number): { precision: number; recall: number; matched: number }` — one-to-one matching (a reference hit is matched by at most one detected hit, nearest first within the tolerance). `precision = matched / detected.length` and `recall = matched / reference.length`, where an empty list on that side counts as 1 (so an empty detected list with a non-empty reference gives precision 1 and recall 0, and an empty reference with a non-empty detected list gives precision 0 and recall 1).

**What "ground truth" means here:** the same detector is run on the track's Drums stem (isolated drums, so band classification is clean). Its hits are the reference lists. This is a proxy, not hand-labelled truth, but it is objective and repeatable. The stems are used ONLY by the local dev script; the product analyses the mix only. Never copy, commit or upload anything from `Docs/Sample Tracks/`.

**Acceptance targets (measured by the script on both tracks, mix versus Drums-stem reference, tolerance 40 ms):**
1. BPM from the mix within 0.5 of the expected value (140 and 148).
2. Kick lane: precision ≥ 0.6 and recall ≥ 0.7. Snare lane: precision ≥ 0.4 and recall ≥ 0.5. Hat lane: precision ≥ 0.4 and recall ≥ 0.5.
3. All unit tests pass, including the new synthetic bass-line tests below, and `analyze()` stays under 10 s for a 4-minute track.
If all targets are not met after honest effort (about a dozen script iterations), do NOT weaken a target: stop and report BLOCKED with the full before/after table and what you tried.

- [ ] **Step 1: Metrics (test first)**

`app/tests/analysis/metrics.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { matchHits } from '../../src/analysis/metrics';

const h = (...ts: number[]) => ts.map((t) => ({ t, strength: 1 }));

describe('matchHits', () => {
  it('scores a perfect match as 1 and 1', () => {
    expect(matchHits(h(1, 2, 3), h(1, 2, 3), 0.04)).toEqual({ precision: 1, recall: 1, matched: 3 });
  });
  it('lowers precision for extra detections', () => {
    const r = matchHits(h(1, 2, 3, 4), h(1, 2, 3), 0.04);
    expect(r.matched).toBe(3);
    expect(r.precision).toBeCloseTo(0.75, 10);
    expect(r.recall).toBe(1);
  });
  it('lowers recall for missed reference hits', () => {
    const r = matchHits(h(1, 2), h(1, 2, 3, 4), 0.04);
    expect(r.precision).toBe(1);
    expect(r.recall).toBeCloseTo(0.5, 10);
  });
  it('respects the tolerance window', () => {
    expect(matchHits(h(1.03), h(1), 0.04).matched).toBe(1);
    expect(matchHits(h(1.05), h(1), 0.04).matched).toBe(0);
  });
  it('matches one-to-one: two detections near one reference count once', () => {
    const r = matchHits(h(1.0, 1.02), h(1.01), 0.04);
    expect(r.matched).toBe(1);
    expect(r.precision).toBeCloseTo(0.5, 10);
    expect(r.recall).toBe(1);
  });
  it('handles empty lists', () => {
    expect(matchHits([], [], 0.04)).toEqual({ precision: 1, recall: 1, matched: 0 });
    expect(matchHits([], h(1), 0.04)).toEqual({ precision: 1, recall: 0, matched: 0 });
    expect(matchHits(h(1), [], 0.04)).toEqual({ precision: 0, recall: 1, matched: 0 });
  });
});
```

`app/src/analysis/metrics.ts`:
```ts
import type { Hit } from './types';

export function matchHits(detected: Hit[], reference: Hit[], toleranceSec: number): { precision: number; recall: number; matched: number } {
  const d = [...detected].sort((a, b) => a.t - b.t);
  const r = [...reference].sort((a, b) => a.t - b.t);
  const usedRef = new Array<boolean>(r.length).fill(false);
  let matched = 0;
  let start = 0;
  for (const hit of d) {
    while (start < r.length && r[start].t < hit.t - toleranceSec) start++;
    let best = -1;
    let bestDist = Infinity;
    for (let j = start; j < r.length && r[j].t <= hit.t + toleranceSec; j++) {
      const dist = Math.abs(r[j].t - hit.t);
      if (!usedRef[j] && dist < bestDist) { best = j; bestDist = dist; }
    }
    if (best >= 0) { usedRef[best] = true; matched++; }
  }
  return {
    precision: d.length === 0 ? 1 : matched / d.length,
    recall: r.length === 0 ? 1 : matched / r.length,
    matched,
  };
}
```
Run `npx vitest run tests/analysis/metrics.test.ts` (red first, then green).

- [ ] **Step 2: Extend the real-track script with the stem reference**

In `app/scripts/analyze-samples.ts`: for each track folder, also find the Drums stem (an mp3 whose name matches `/drums/i`; skip the comparison with a note if there is none), decode it the same way, run `analyze()` on it, and print, per lane (kick, snare, hat): the stem's hit count, the mix's hit count, and `matchHits(mix.hits[lane], stem.hits[lane], 0.04)` precision and recall. Also print the BPM detected on the stem next to the BPM detected on the mix and the expected BPM. Keep the existing output. Finish with a summary table (track × lane × precision/recall) and a PASS or FAIL line for each acceptance target above.

- [ ] **Step 3: Baseline**

Run (from `app/`): `npm run analyze:samples` and copy the full output into the report as BASELINE.

- [ ] **Step 4: Reproduce the bass-line problem synthetically (tests first)**

Add to `tests/helpers/synth.ts`: an optional `bassline?: boolean` on `Segment` and on `DrumOptions` (passed through `drumPattern`). When on, add a sub-bass note on every 16th note (pitch alternating between 41 Hz and 55 Hz, 0.2 s long, 25 ms linear attack then exponential decay, gain 0.7 × segment gain) in addition to the kick pattern, so low-band energy changes at many off-beat positions. Then add to `tests/analysis/hits.test.ts` (written first; it should be red against the current detector), adapting the names to the helpers already in that file (`bpm`, `offset`, `beats`, `recall`, `sr`):
```ts
it('does not report bass notes as kicks', () => {
  const spec = computeSpectrum(drumPattern({ bpm, offset, seconds: 30, snare: true, hat: true, bassline: true }), sr);
  const k = pickHits(spec).kick;
  const trueKicks = beats(() => true);
  expect(k.length).toBeLessThanOrEqual(1.5 * trueKicks.length);
  expect(recall(k, trueKicks)).toBeGreaterThanOrEqual(0.8);
  const near = k.filter((x) => trueKicks.some((t) => Math.abs(x.t - t) <= 0.04)).length;
  expect(near / k.length).toBeGreaterThanOrEqual(0.6);
});
```
Also add to `tests/analysis/tempo.test.ts`: tempo and offset are still found with `bassline: true` (140 BPM, offset 0.21, snare and hat on, 40 s, same tolerances as the other cases). Record the red numbers.

- [ ] **Step 5: Tune**

Iterate with `npm run analyze:samples` and the unit tests until the acceptance targets are met. Ideas, in the order I would try them (you may use any approach that keeps the public API and the pure-DSP constraint):
1. **Separate percussive from sustained energy in the low band** ("harmonic/percussive separation", lite): bass notes are sustained ridges across time, kicks are short vertical clicks. For the low-band bins (and optionally the mid band), keep the log magnitudes per frame, estimate the sustained part with a median filter across time (about 15–31 frames), and compute the onset flux on the remainder (`max(0, value − median)`). Add this as an additional `Spectrum` field (for example `flux.lowPerc`) and use it for the kick lane and for the tempo onset function. Memory stays small (the low band is only about 5 bins).
2. A kick should be a broadband transient: require the kick candidate to coincide with a rise in the mid or high band (a click) or to have a sharp attack, and/or a minimum prominence relative to the local sustained level.
3. Raise the kick lane's threshold multiplier and minimum spacing (bass runs on 16th notes; kicks are rarely closer than an eighth note), or prefer hits near the tempo grid once the tempo is known (a soft prior, not a hard filter).
4. **BPM:** investigate why Shut The Whole World Out gives 146.8. Print the scan scores around 148 and the refined grid-fit scores for 146.8 and 148, and compare with the BPM detected on its Drums stem. If the stem gives 148, the onset function from the mix is being polluted (fix with item 1); also consider refining with a finer step, normalising `gridFit` so candidates with different beat counts compare fairly (it currently compares means over different counts), and fitting over the whole track versus only strong onsets.
Keep every existing unit test passing; never weaken a test or a target. Keep `analyze()` deterministic and under 10 s for a 4-minute track (the first measurement was 1.3–1.6 s).

- [ ] **Step 6: Final measurement and docs**

Run `npm run analyze:samples` and paste the full output (AFTER) into the report next to BASELINE in a before/after table (BPM, per-lane precision and recall for both tracks, analysis seconds). Update the "Spike result" section at the end of `Docs/superpowers/specs/2026-10-04-phase-2-analysis-design.md` with the after numbers, the approach used and any remaining weaknesses (for example snare and hat lanes still noisy).

- [ ] **Step 7: Commit**

Run `npx vitest run && npx tsc --noEmit`, then:
```bash
git add app/src app/tests app/scripts Docs/superpowers/specs/2026-10-04-phase-2-analysis-design.md && git commit -m "feat: tune tempo and drum detection against the Drums stems"
```
(Split into several commits if you prefer; each with the trailer.)

**GATE (controller):** after this task, show the user the before/after table and sample sections, and ask whether to continue to the UI tasks.

---

### Task 7: Project tempo, bar-snapped `clipWindow`, store additions

**Files:**
- Modify: `app/src/model/types.ts`, `app/src/model/clip.ts`, `app/src/engine/frameState.ts`, `app/src/ui/useTransportSync.ts`, `app/src/ui/preview/PreviewBar.tsx`, `app/src/ui/panels/ExportPanel.tsx`, `app/src/ui/panels/TextPanel.tsx`, `app/src/export/exportProject.ts`, `app/src/state/store.ts`, `app/src/dev/LayoutGallery.tsx`, `app/tests/fixtures.ts`
- Test: `app/tests/clipWindow.test.ts`, `app/tests/store.test.ts` (extend)

**Interfaces:**
- Consumes: `Tempo` (model/types.ts), `barLength`, `barsForLength`, `formatBpm` (analysis/tempoMath.ts), `AnalysisResult` (analysis/types.ts)
- Produces:
  - `Project.tempo: Tempo | null` (default `null`), `TextFields.tempoAuto: boolean` (default `true`)
  - `model/clip.ts`: `clipWindow(project: { clip: Project['clip']; tempo: Tempo | null }, trackDuration: number): { start: number; duration: number }`, `snapStartToBars(start, tempo, duration, trackDuration): number` (existing `clipDuration`, `availableLengths`, `snapClipStart` stay)
  - Store: `type AnalysisStatus = { state: 'idle' } | { state: 'running'; stage: 'spectrum' | 'tempo' | 'hits' | 'sections'; fraction: number } | { state: 'done' } | { state: 'failed'; message: string }`, `type GridMode = 'none' | 'bars' | 'beats'`, `type LaneName = 'kick' | 'snare' | 'hat'`, and in `useStore`: `analysis: AnalysisResult | null`, `setAnalysis(a)`, `analysisStatus: AnalysisStatus`, `setAnalysisStatus(s)`, `tempoUserEdited: boolean`, `setTempoUserEdited(v)`, `setTempo(tempo: Tempo | null, userEdited?: boolean)`, `beginNewTrack()`, `grid: GridMode` (default `'bars'`), `setGrid(g)`, `mutedLanes: Record<LaneName, boolean>`, `toggleLane(lane)`

`clipWindow` rules: `'full'` → `{ start: 0, duration: trackDuration }`. Without a tempo, Phase 1 behavior (whole seconds: `duration = min(length, track)`, `start = min(clip.start, max(0, track − duration))`). With a tempo and a numeric length: `duration = barsForLength(length, bpm) × barLength`; if that exceeds the track, shrink to `max(1, floor(track / barLength))` bars, and if the track is shorter than one bar use the whole track; `start = snapStartToBars(clip.start, tempo, duration, track)`. `snapStartToBars` picks the bar line (`offset + k·barLength`) nearest `start`, moves it forward by whole bars if it is negative, and caps it at the last bar line ≤ `track − duration` (if no bar line fits, return `max(0, track − duration)`).

`setTempo(tempo, userEdited = false)`: sets `project.tempo`; if audio is loaded and `clip.length !== 'full'`, rewrites `project.clip.start` to the snapped start from `clipWindow`; if `tempo` is not null and `project.text.tempoAuto`, sets `project.text.tempo` to `` `${formatBpm(bpm)} BPM` ``; sets `tempoUserEdited` to true when `userEdited` is true (never back to false here). `beginNewTrack()` resets `analysis` to null, `analysisStatus` to idle, `tempoUserEdited` to false, `project.tempo` to null and `project.text.tempoAuto` to true.

- [ ] **Step 1: Write the failing tests**

`app/tests/clipWindow.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { clipWindow, snapStartToBars } from '../src/model/clip';
import { frameState } from '../src/engine/frameState';
import { barLength } from '../src/analysis/tempoMath';
import { defaultProject, type Tempo } from '../src/model/types';

const win = (start: number, length: 15 | 30 | 60 | 'full', tempo: Tempo | null, track: number) =>
  clipWindow({ clip: { start, length }, tempo }, track);

describe('clipWindow without a tempo (Phase 1 behavior)', () => {
  it('uses whole seconds', () => {
    expect(win(12, 30, null, 200)).toEqual({ start: 12, duration: 30 });
    expect(win(190, 30, null, 200)).toEqual({ start: 170, duration: 30 });
    expect(win(5, 60, null, 45)).toEqual({ start: 0, duration: 45 });
    expect(win(7, 'full', null, 120)).toEqual({ start: 0, duration: 120 });
  });
});

describe('clipWindow with a tempo', () => {
  const t: Tempo = { bpm: 140, offset: 0 };
  const bl = barLength(140);

  it('turns 30 s at 140 BPM into 18 bars on a bar line', () => {
    const w = win(5, 30, t, 200);
    expect(w.duration).toBeCloseTo(18 * bl, 10);
    expect(w.start).toBeCloseTo(3 * bl, 10);
  });
  it('honors the grid offset', () => {
    const w = win(5, 30, { bpm: 140, offset: 0.3 }, 200);
    expect(w.start).toBeCloseTo(0.3 + 3 * bl, 10);
  });
  it('never lets the clip run past the end of the track', () => {
    const w = win(50, 30, t, 60);
    expect(w.start + w.duration).toBeLessThanOrEqual(60 + 1e-9);
    expect(w.start).toBeCloseTo(17 * bl, 10);
  });
  it('shrinks to whole bars that fit a short track', () => {
    const w = win(0, 30, t, 20);
    expect(w.duration).toBeCloseTo(11 * bl, 10);
    expect(w.start).toBe(0);
  });
  it('uses the whole track when it is shorter than one bar', () => {
    expect(win(0, 15, t, 1)).toEqual({ start: 0, duration: 1 });
  });
  it('ignores the tempo for the full song', () => {
    expect(win(9, 'full', t, 100)).toEqual({ start: 0, duration: 100 });
  });
});

describe('snapStartToBars', () => {
  it('moves a negative start forward onto the first bar line', () => {
    expect(snapStartToBars(-3, { bpm: 140, offset: 0.3 }, 10, 100)).toBeCloseTo(0.3, 10);
  });
});

describe('frameState with a tempo', () => {
  it('uses the bar-snapped window', () => {
    const p = { ...defaultProject, tempo: { bpm: 140, offset: 0 }, clip: { start: 5, length: 30 as const } };
    const fs = frameState(10, p, '9:16', 200);
    expect(fs.clipDur).toBeCloseTo(18 * barLength(140), 10);
    expect(fs.clipStart).toBeCloseTo(3 * barLength(140), 10);
  });
});
```

Extend `app/tests/store.test.ts`: in its `beforeEach` also reset `audio: null, analysis: null, analysisStatus: { state: 'idle' }, tempoUserEdited: false, grid: 'bars', mutedLanes: { kick: false, snare: false, hat: false }`, then add (import `barLength` from `../src/analysis/tempoMath`):
```ts
describe('tempo in the store', () => {
  it('setTempo re-snaps the clip start and updates the auto tempo text', () => {
    useStore.setState({ audio: { duration: 200 } as never });
    useStore.getState().updateProject((p) => ({ ...p, clip: { start: 5, length: 30 } }));
    useStore.getState().setTempo({ bpm: 140, offset: 0 });
    const p = useStore.getState().project;
    expect(p.tempo).toEqual({ bpm: 140, offset: 0 });
    expect(p.clip.start).toBeCloseTo(3 * barLength(140), 10);
    expect(p.text.tempo).toBe('140 BPM');
    expect(useStore.getState().tempoUserEdited).toBe(false);
  });
  it('leaves the tempo text alone once the user has typed in it', () => {
    useStore.getState().updateProject((p) => ({ ...p, text: { ...p.text, tempo: 'custom', tempoAuto: false } }));
    useStore.getState().setTempo({ bpm: 128.5, offset: 0.1 }, true);
    expect(useStore.getState().project.text.tempo).toBe('custom');
    expect(useStore.getState().tempoUserEdited).toBe(true);
  });
  it('formats fractional BPM in the auto text', () => {
    useStore.getState().setTempo({ bpm: 128.5, offset: 0 });
    expect(useStore.getState().project.text.tempo).toBe('128.5 BPM');
  });
  it('beginNewTrack clears tempo, analysis and the edit flag', () => {
    useStore.getState().setTempo({ bpm: 140, offset: 0 }, true);
    useStore.getState().beginNewTrack();
    const s = useStore.getState();
    expect(s.project.tempo).toBeNull();
    expect(s.project.text.tempoAuto).toBe(true);
    expect(s.tempoUserEdited).toBe(false);
    expect(s.analysis).toBeNull();
    expect(s.analysisStatus).toEqual({ state: 'idle' });
  });
  it('toggles lane mutes and the grid mode', () => {
    useStore.getState().toggleLane('kick');
    expect(useStore.getState().mutedLanes).toEqual({ kick: true, snare: false, hat: false });
    useStore.getState().toggleLane('kick');
    expect(useStore.getState().mutedLanes.kick).toBe(false);
    useStore.getState().setGrid('beats');
    expect(useStore.getState().grid).toBe('beats');
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/clipWindow.test.ts tests/store.test.ts`
Expected: FAIL (`clipWindow` and the new store members do not exist).

- [ ] **Step 3: Model changes**

`app/src/model/types.ts`: add `tempoAuto: boolean` to `TextFields`; add `tempo: Tempo | null` to `Project`; in `defaultProject` set `tempoAuto: true` inside `text` and add `tempo: null`.

Fix the other `TextFields` literals so `tsc` stays green: run `grep -rn "showTempo:" app/src app/tests` and add `tempoAuto: true` next to each literal (`app/tests/fixtures.ts`, `app/src/dev/LayoutGallery.tsx`).

`app/src/model/clip.ts` (add imports and the two functions; keep the existing exports):
```ts
import { barLength, barsForLength } from '../analysis/tempoMath';
import type { ClipLength, Project, Tempo } from './types';

export function snapStartToBars(start: number, tempo: Tempo, duration: number, trackDuration: number): number {
  const bl = barLength(tempo.bpm);
  const maxStart = Math.max(0, trackDuration - duration);
  let s = tempo.offset + Math.round((start - tempo.offset) / bl) * bl;
  if (s < 0) s += bl * Math.ceil(-s / bl);
  const kMax = Math.floor((maxStart - tempo.offset) / bl + 1e-9);
  const sMax = tempo.offset + kMax * bl;
  if (sMax < 0) return maxStart;
  return Math.min(s, sMax);
}

export function clipWindow(project: { clip: Project['clip']; tempo: Tempo | null }, trackDuration: number): { start: number; duration: number } {
  const { clip, tempo } = project;
  if (clip.length === 'full') return { start: 0, duration: trackDuration };
  if (!tempo) {
    const duration = Math.min(clip.length, trackDuration);
    return { start: Math.min(clip.start, Math.max(0, trackDuration - duration)), duration };
  }
  const bl = barLength(tempo.bpm);
  let duration = barsForLength(clip.length, tempo.bpm) * bl;
  if (duration > trackDuration) duration = Math.max(1, Math.floor(trackDuration / bl)) * bl;
  if (duration > trackDuration) duration = trackDuration;
  return { start: snapStartToBars(clip.start, tempo, duration, trackDuration), duration };
}
```
(Keep `ClipLength` imported for `clipDuration`/`availableLengths`; merge the import lines so nothing is unused.)

- [ ] **Step 4: Use `clipWindow` everywhere the clip is computed**

- `app/src/engine/frameState.ts`: replace the first two lines of the body with `const w = clipWindow(project, trackDuration); const clipDur = w.duration; const clipStart = w.start;` (import `clipWindow` instead of `clipDuration`); the rest is unchanged.
- `app/src/ui/useTransportSync.ts`: select `clip` and `tempo` from the store (`useStore((s) => s.project.clip)`, `useStore((s) => s.project.tempo)`), compute `const w = clipWindow({ clip, tempo }, audio.duration); transport.setRange(w.start, w.start + w.duration);` with `[clip, tempo, audio]` as deps.
- `app/src/export/exportProject.ts`: replace the `dur`/`clipStart` lines with `const w = clipWindow(project, audio.duration); const dur = w.duration; const clipStart = w.start;` and update the import.
- `app/src/ui/panels/ExportPanel.tsx`: `const dur = clipWindow(project, audio.duration).duration;` and, when `project.tempo` and the length is not `'full'`, append ` · ${Math.round(dur / barLength(project.tempo.bpm))} bars` to the clip summary line (import `barLength`).
- `app/src/ui/preview/PreviewBar.tsx`: read `project` (`useStore((s) => s.project)`), compute `const w = audio ? clipWindow(project, audio.duration) : { start: 0, duration: 0 }`; show `CLIP {formatTime(w.start)} → {formatTime(w.start + w.duration)}` plus, with a tempo and a numeric length, ` · {bars} bars`; `setLength` becomes `updateProject((p) => ({ ...p, clip: { length, start: clipWindow({ clip: { length, start: p.clip.start }, tempo: p.tempo }, audio.duration).start } }))`.
- `app/src/ui/panels/TextPanel.tsx`: type `FIELDS` keys as `keyof Omit<TextFields, 'showTempo' | 'tempoAuto'>` and in the input's `onChange` set `tempoAuto: false` when the edited field is `tempo` (`text: { ...p.text, [f.key]: v, ...(f.key === 'tempo' ? { tempoAuto: false } : {}) }`).
- `app/src/ui/timeline/Timeline.tsx` is rewritten in Task 10; leave it unchanged now (it keeps compiling because `clipDuration` still exists).

- [ ] **Step 5: Store changes**

In `app/src/state/store.ts` add the imports (`AnalysisResult` from `../analysis/types`, `formatBpm` from `../analysis/tempoMath`, `clipWindow` from `../model/clip`, `Tempo` from `../model/types`), export the types `AnalysisStatus`, `GridMode`, `LaneName` exactly as listed in the Interfaces block, add the new members to the `AppState` interface, and add to the store body (change `create<AppState>((set) =>` to `create<AppState>((set, get) =>` only if you need `get`; the code below does not):
```ts
  analysis: null, setAnalysis: (analysis) => set({ analysis }),
  analysisStatus: { state: 'idle' }, setAnalysisStatus: (analysisStatus) => set({ analysisStatus }),
  tempoUserEdited: false, setTempoUserEdited: (tempoUserEdited) => set({ tempoUserEdited }),
  setTempo: (tempo, userEdited = false) => set((s) => {
    let project: Project = { ...s.project, tempo };
    if (s.audio && project.clip.length !== 'full') {
      project = { ...project, clip: { ...project.clip, start: clipWindow(project, s.audio.duration).start } };
    }
    if (tempo && project.text.tempoAuto) project = { ...project, text: { ...project.text, tempo: `${formatBpm(tempo.bpm)} BPM` } };
    return { project, tempoUserEdited: userEdited || s.tempoUserEdited };
  }),
  beginNewTrack: () => set((s) => ({
    analysis: null, analysisStatus: { state: 'idle' }, tempoUserEdited: false,
    project: { ...s.project, tempo: null, text: { ...s.project.text, tempoAuto: true } },
  })),
  grid: 'bars', setGrid: (grid) => set({ grid }),
  mutedLanes: { kick: false, snare: false, hat: false },
  toggleLane: (lane) => set((s) => ({ mutedLanes: { ...s.mutedLanes, [lane]: !s.mutedLanes[lane] } })),
```

- [ ] **Step 6: Verify and commit**

Run: `npx vitest run && npx tsc --noEmit`
Expected: PASS (all earlier tests plus the new ones; layout snapshots are unchanged because `tempoAuto` is not rendered).

```bash
git add app/src app/tests && git commit -m "feat: project tempo, bar-snapped clipWindow and store state for analysis"
```

---

### Task 8: Analysis controller and wiring into audio loading

**Files:**
- Create: `app/src/analysis/controller.ts`
- Modify: `app/src/ui/panels/AudioPanel.tsx`
- Test: `app/tests/analysisController.test.ts`

**Interfaces:**
- Consumes: `startAnalysis`, `AnalysisJob` (analysis/client.ts), `AnalysisError`, the store
- Produces: `runAnalysis(audio: AudioState, opts?: { replaceTempo?: boolean }): void`, `cancelAnalysis(): void`

Behavior: `runAnalysis` cancels any running job, sets `analysisStatus` to running (`stage: 'spectrum'`, fraction 0), starts a job and updates the status from progress events. On success (and only if this job is still current): `setAnalysis(result)`, status `done`, and if `opts.replaceTempo` or the user has not edited the tempo, `setTempo({ bpm, offset })` from the detection; with `replaceTempo` also `setTempoUserEdited(false)`. On failure that is not an `AbortError` (and still current): status `failed` with a message and a warning notice (`"Couldn't detect tempo. Type a BPM."`, or `"This track is too short to detect a tempo. Type a BPM."` for code `too-short`, or `"This track is silent. Type a BPM."` for `silent`). `AbortError` is ignored.

- [ ] **Step 1: Write the failing tests**

`app/tests/analysisController.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AnalysisError } from '../src/analysis/errors';
import type { AnalysisResult } from '../src/analysis/types';

type Job = { promise: Promise<AnalysisResult>; cancel: () => void; resolve: (r: AnalysisResult) => void; reject: (e: unknown) => void; onProgress: (p: { stage: 'spectrum' | 'tempo' | 'hits' | 'sections'; fraction: number }) => void; cancelled: boolean };
const jobs: Job[] = [];

vi.mock('../src/analysis/client', () => ({
  startAnalysis: (_buffer: unknown, onProgress: Job['onProgress']) => {
    let resolve!: Job['resolve'], reject!: Job['reject'];
    const promise = new Promise<AnalysisResult>((res, rej) => { resolve = res; reject = rej; });
    const job: Job = { promise, resolve, reject, onProgress, cancelled: false, cancel: () => { job.cancelled = true; reject(new DOMException('Aborted', 'AbortError')); } };
    jobs.push(job);
    return job;
  },
}));

import { runAnalysis, cancelAnalysis } from '../src/analysis/controller';
import { useStore } from '../src/state/store';
import { defaultProject } from '../src/model/types';

const result = (bpm: number): AnalysisResult => ({
  detected: { bpm, offset: 0.2, confidence: 0.9, alternatives: [] },
  hits: { kick: [], snare: [], hat: [] }, sections: [], durationSec: 100, analysisMs: 5,
});
const audio = { fileName: 'a.wav', duration: 100, sampleRate: 44100, peaks: { data: new Float32Array(0), perSecond: 100 }, buffer: {} as AudioBuffer };
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  jobs.length = 0;
  cancelAnalysis();
  useStore.setState({ project: defaultProject, audio: null, analysis: null, analysisStatus: { state: 'idle' }, tempoUserEdited: false, notice: null });
});

describe('runAnalysis', () => {
  it('shows progress then stores the result and the detected tempo', async () => {
    runAnalysis(audio);
    expect(useStore.getState().analysisStatus).toEqual({ state: 'running', stage: 'spectrum', fraction: 0 });
    jobs[0].onProgress({ stage: 'tempo', fraction: 0.5 });
    expect(useStore.getState().analysisStatus).toEqual({ state: 'running', stage: 'tempo', fraction: 0.5 });
    jobs[0].resolve(result(140));
    await tick();
    const s = useStore.getState();
    expect(s.analysisStatus).toEqual({ state: 'done' });
    expect(s.analysis?.detected.bpm).toBe(140);
    expect(s.project.tempo).toEqual({ bpm: 140, offset: 0.2 });
  });

  it('keeps a tempo the user already set', async () => {
    useStore.getState().setTempo({ bpm: 128, offset: 0 }, true);
    runAnalysis(audio);
    jobs[0].resolve(result(140));
    await tick();
    expect(useStore.getState().project.tempo).toEqual({ bpm: 128, offset: 0 });
    expect(useStore.getState().analysis?.detected.bpm).toBe(140);
  });

  it('replaces the user tempo on request', async () => {
    useStore.getState().setTempo({ bpm: 128, offset: 0 }, true);
    runAnalysis(audio, { replaceTempo: true });
    jobs[0].resolve(result(140));
    await tick();
    expect(useStore.getState().project.tempo?.bpm).toBe(140);
    expect(useStore.getState().tempoUserEdited).toBe(false);
  });

  it('cancels the previous job when a new one starts and ignores its result', async () => {
    runAnalysis(audio);
    runAnalysis(audio);
    expect(jobs[0].cancelled).toBe(true);
    jobs[0].resolve(result(90));
    jobs[1].resolve(result(148));
    await tick();
    expect(useStore.getState().analysis?.detected.bpm).toBe(148);
  });

  it('reports a failure with a warning notice and keeps the app usable', async () => {
    runAnalysis(audio);
    jobs[0].reject(new AnalysisError('failed', 'boom'));
    await tick();
    const s = useStore.getState();
    expect(s.analysisStatus).toEqual({ state: 'failed', message: 'boom' });
    expect(s.notice).toBe("Couldn't detect tempo. Type a BPM.");
    expect(s.noticeKind).toBe('warning');
    expect(s.project.tempo).toBeNull();
  });

  it('uses specific messages for short and silent audio', async () => {
    runAnalysis(audio);
    jobs[0].reject(new AnalysisError('too-short', 'short'));
    await tick();
    expect(useStore.getState().notice).toBe('This track is too short to detect a tempo. Type a BPM.');
    runAnalysis(audio);
    jobs[1].reject(new AnalysisError('silent', 'silent'));
    await tick();
    expect(useStore.getState().notice).toBe('This track is silent. Type a BPM.');
  });

  it('cancelAnalysis does not report an error', async () => {
    runAnalysis(audio);
    cancelAnalysis();
    await tick();
    expect(useStore.getState().notice).toBeNull();
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/analysisController.test.ts`
Expected: FAIL (controller missing).

- [ ] **Step 3: Implement the controller**

`app/src/analysis/controller.ts`:
```ts
import { useStore, type AudioState } from '../state/store';
import { startAnalysis, type AnalysisJob } from './client';
import { AnalysisError } from './errors';

let current: AnalysisJob | null = null;

export function cancelAnalysis(): void {
  const job = current;
  current = null;
  job?.cancel();
}

function failureMessage(err: unknown): { status: string; notice: string } {
  const code = err instanceof AnalysisError ? err.code : 'failed';
  const status = err instanceof Error ? err.message : String(err);
  if (code === 'too-short') return { status, notice: 'This track is too short to detect a tempo. Type a BPM.' };
  if (code === 'silent') return { status, notice: 'This track is silent. Type a BPM.' };
  return { status, notice: "Couldn't detect tempo. Type a BPM." };
}

export function runAnalysis(audio: AudioState, opts: { replaceTempo?: boolean } = {}): void {
  cancelAnalysis();
  useStore.getState().setAnalysisStatus({ state: 'running', stage: 'spectrum', fraction: 0 });
  const job = startAnalysis(audio.buffer, (p) => {
    if (current === job) useStore.getState().setAnalysisStatus({ state: 'running', stage: p.stage, fraction: p.fraction });
  });
  current = job;
  job.promise.then(
    (result) => {
      if (current !== job) return;
      current = null;
      const s = useStore.getState();
      s.setAnalysis(result);
      s.setAnalysisStatus({ state: 'done' });
      if (opts.replaceTempo || !s.tempoUserEdited) {
        s.setTempo({ bpm: result.detected.bpm, offset: result.detected.offset });
        if (opts.replaceTempo) s.setTempoUserEdited(false);
      }
    },
    (err) => {
      if (current !== job) return;
      current = null;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const m = failureMessage(err);
      const s = useStore.getState();
      s.setAnalysisStatus({ state: 'failed', message: m.status });
      s.setNotice(m.notice, 'warning');
    },
  );
}
```

- [ ] **Step 4: Wire into audio loading**

In `app/src/ui/panels/AudioPanel.tsx` `load()`: after `transport.load(buffer)`, build `const state: AudioState = { fileName: file.name, duration: buffer.duration, sampleRate: buffer.sampleRate, peaks, buffer };`, then call (in this order) `cancelAnalysis(); useStore.getState().beginNewTrack(); setAudio(state);`, keep the existing `updateProject` clip validation unchanged, and after it call `runAnalysis(state);` (still before `setNotice(null)`). Import `runAnalysis`, `cancelAnalysis` from `../../analysis/controller`, `beginNewTrack` via `useStore.getState()`, and `type AudioState` from the store.

- [ ] **Step 5: Run tests and typecheck**

Run: `npx vitest run && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add app/src app/tests && git commit -m "feat: analysis controller wired into audio loading"
```

---

### Task 9: Tempo panel (Audio tab)

**Files:**
- Create: `app/src/ui/panels/tempoView.ts`, `app/src/ui/panels/TempoPanel.tsx`
- Modify: `app/src/ui/panels/AudioPanel.tsx` (render `<TempoPanel />` first), `app/src/ui/panels/panels.css`
- Test: `app/tests/tempoView.test.ts`

**Interfaces:**
- Produces (`tempoView.ts`): `LOW_CONFIDENCE = 0.6`, `confidenceState(conf: number | null, userSet: boolean): 'user' | 'ok' | 'low' | 'none'`, `stageLabel(stage): string`, `overallProgress(stage, fraction): number` (weights: spectrum 0.7, tempo 0.1, hits 0.1, sections 0.1)

- [ ] **Step 1: Write the failing tests**

`app/tests/tempoView.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { confidenceState, stageLabel, overallProgress, LOW_CONFIDENCE } from '../src/ui/panels/tempoView';

describe('confidenceState', () => {
  it('maps confidence and user edits to a status', () => {
    expect(confidenceState(null, false)).toBe('none');
    expect(confidenceState(0.9, false)).toBe('ok');
    expect(confidenceState(LOW_CONFIDENCE - 0.01, false)).toBe('low');
    expect(confidenceState(0.2, true)).toBe('user');
    expect(confidenceState(null, true)).toBe('user');
  });
});

describe('progress helpers', () => {
  it('labels stages', () => {
    expect(stageLabel('spectrum')).toBe('Reading audio');
    expect(stageLabel('tempo')).toBe('Finding tempo');
    expect(stageLabel('hits')).toBe('Finding drum hits');
    expect(stageLabel('sections')).toBe('Finding sections');
  });
  it('combines stage progress into 0..1', () => {
    expect(overallProgress('spectrum', 0)).toBe(0);
    expect(overallProgress('spectrum', 1)).toBeCloseTo(0.7, 10);
    expect(overallProgress('tempo', 0.5)).toBeCloseTo(0.75, 10);
    expect(overallProgress('sections', 1)).toBeCloseTo(1, 10);
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/tempoView.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement the helpers**

`app/src/ui/panels/tempoView.ts`:
```ts
export const LOW_CONFIDENCE = 0.6;
type Stage = 'spectrum' | 'tempo' | 'hits' | 'sections';

export function confidenceState(conf: number | null, userSet: boolean): 'user' | 'ok' | 'low' | 'none' {
  if (userSet) return 'user';
  if (conf === null) return 'none';
  return conf < LOW_CONFIDENCE ? 'low' : 'ok';
}

const LABELS: Record<Stage, string> = { spectrum: 'Reading audio', tempo: 'Finding tempo', hits: 'Finding drum hits', sections: 'Finding sections' };
export const stageLabel = (s: Stage) => LABELS[s];

const WEIGHTS: Record<Stage, [number, number]> = { spectrum: [0, 0.7], tempo: [0.7, 0.1], hits: [0.8, 0.1], sections: [0.9, 0.1] };
export function overallProgress(stage: Stage, fraction: number): number {
  const [base, weight] = WEIGHTS[stage];
  return base + weight * Math.max(0, Math.min(1, fraction));
}
```

- [ ] **Step 4: Implement the panel and styles**

`app/src/ui/panels/TempoPanel.tsx`:
```tsx
import { useState } from 'react';
import './panels.css';
import { runAnalysis } from '../../analysis/controller';
import { doubleTempo, formatBpm, formatSignedSeconds, halveTempo, nudgeOffset, parseBpm, setBpm, signedOffsetDelta } from '../../analysis/tempoMath';
import { useStore } from '../../state/store';
import { SegBar } from '../controls/SegBar';
import { confidenceState, overallProgress, stageLabel } from './tempoView';

export function TempoPanel() {
  const audio = useStore((s) => s.audio);
  const tempo = useStore((s) => s.project.tempo);
  const analysis = useStore((s) => s.analysis);
  const status = useStore((s) => s.analysisStatus);
  const userEdited = useStore((s) => s.tempoUserEdited);
  const setTempo = useStore((s) => s.setTempo);
  const [bpmText, setBpmText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [confirming, setConfirming] = useState(false);
  if (!audio) return null;

  const conf = analysis?.detected.confidence ?? null;
  const cs = confidenceState(conf, userEdited);
  const half = tempo ? halveTempo(tempo) : null;
  const dbl = tempo ? doubleTempo(tempo) : null;
  const delta = tempo && analysis ? signedOffsetDelta(tempo.offset, analysis.detected.offset, tempo.bpm) : 0;
  const running = status.state === 'running';

  const nudge = (e: React.MouseEvent, dir: 1 | -1) => {
    if (tempo) setTempo(nudgeOffset(tempo, dir * (e.shiftKey ? 0.001 : 0.01)), true);
  };
  const apply = () => {
    const v = parseBpm(bpmText);
    if (v === null) { setInvalid(true); return; }
    setInvalid(false);
    setTempo(setBpm(tempo, v), true);
    setBpmText('');
  };
  const reanalyze = () => {
    if (userEdited && !confirming) { setConfirming(true); return; }
    setConfirming(false);
    runAnalysis(audio, { replaceTempo: true });
  };

  return (
    <div>
      <div className="group">
        <h4>Tempo</h4>
        <div><span className="tempo-big">{tempo ? formatBpm(tempo.bpm) : '—'}</span><span className="tempo-unit">BPM</span></div>
        <p className="kv">
          <i className={`tstatus ${cs}`} />
          {cs === 'user' ? 'SET BY YOU' : cs === 'none' ? (running ? 'ANALYZING' : 'NO DETECTION') : `CONFIDENCE ${Math.round((conf ?? 0) * 100)}%`}
          {cs === 'low' && ' · CHECK THE TEMPO'}
        </p>
        {conf !== null && <SegBar value={conf} label="Detection confidence" />}
        <div className="chips" style={{ marginTop: 'var(--space-3)' }}>
          <button className="btn ghost" disabled={!half} onClick={() => half && setTempo(half, true)}>{half ? `Half (${formatBpm(half.bpm)})` : 'Half'}</button>
          <button className="btn ghost" disabled={!dbl} onClick={() => dbl && setTempo(dbl, true)}>{dbl ? `Double (${formatBpm(dbl.bpm)})` : 'Double'}</button>
        </div>
      </div>
      <div className="group">
        <h4>Set BPM</h4>
        <div className="chips">
          <input
            type="text" inputMode="decimal" className={invalid ? 'invalid' : ''} aria-invalid={invalid} aria-label="BPM"
            style={{ width: 96 }} value={bpmText} placeholder={tempo ? formatBpm(tempo.bpm) : '120'}
            onChange={(e) => { setBpmText(e.target.value); setInvalid(false); }}
            onKeyDown={(e) => { if (e.key === 'Enter') apply(); }}
          />
          <button className="btn" onClick={apply}>Apply</button>
        </div>
        <p className="kv">{invalid ? 'Enter a number from 40 to 300.' : 'Overrides detection. The grid updates instantly.'}</p>
      </div>
      <div className="group">
        <h4>Grid offset</h4>
        <div className="chips" style={{ alignItems: 'center' }}>
          <button className="btn ghost" disabled={!tempo} onClick={(e) => nudge(e, -1)}>Earlier</button>
          <span className="readout" style={{ minWidth: 96, textAlign: 'center' }}>{formatSignedSeconds(delta)}</span>
          <button className="btn ghost" disabled={!tempo} onClick={(e) => nudge(e, 1)}>Later</button>
        </div>
        <p className="kv">Steps of 10 ms. Hold Shift for 1 ms.</p>
      </div>
      <div className="group">
        <h4>Analysis</h4>
        {status.state === 'running' && (
          <>
            <p className="kv" style={{ margin: '0 0 var(--space-2)' }}>{stageLabel(status.stage)} {Math.round(overallProgress(status.stage, status.fraction) * 100)}%</p>
            <SegBar value={overallProgress(status.stage, status.fraction)} label="Analysis progress" />
          </>
        )}
        {status.state === 'failed' && <p className="kv">Detection failed: {status.message}</p>}
        {status.state === 'done' && analysis && <p className="kv">Done in {(analysis.analysisMs / 1000).toFixed(1)} s.</p>}
        {confirming ? (
          <div className="chips" style={{ marginTop: 'var(--space-3)' }}>
            <span className="kv" style={{ margin: 0 }}>Replace your tempo with a fresh detection?</span>
            <button className="btn" onClick={reanalyze}>Replace</button>
            <button className="btn ghost" onClick={() => setConfirming(false)}>Keep</button>
          </div>
        ) : (
          <div className="chips" style={{ marginTop: 'var(--space-3)' }}>
            <button className="btn ghost" disabled={running} onClick={reanalyze}>Re-analyze</button>
          </div>
        )}
      </div>
    </div>
  );
}
```

Append to `app/src/ui/panels/panels.css`:
```css
.tempo-big { font: 700 var(--text-display-xl) var(--font-display); line-height: 1; letter-spacing: 0.01em; }
.tempo-unit { font: 400 var(--text-label) var(--font-mono); color: var(--color-grey-400); margin-left: var(--space-2); }
.tstatus { display: inline-block; width: 8px; height: 8px; margin-right: var(--space-2); background: var(--color-grey-400); }
.tstatus.ok { background: var(--color-success); }
.tstatus.low { background: var(--color-gold); }
.tstatus.user { background: var(--color-blue); }
input.invalid { border-color: var(--color-red); }
```

In `app/src/ui/panels/AudioPanel.tsx` render `<TempoPanel />` as the first child of the returned `<div>` (above the "Final mix" group).

- [ ] **Step 5: Verify**

Run: `npx vitest run && npx tsc --noEmit`. Then with browser tools (if available): open `http://127.0.0.1:5173/`, build a 45 s test WAV with a 120 BPM kick pattern in the page (`javascript_tool`: kick every 0.5 s, assign to `input[type=file][accept="audio/*"]` through a `DataTransfer`, dispatch `change`), and confirm the Tempo group shows a BPM near 120, a confidence meter, the Half and Double buttons with their results, and that typing `128` + Apply, Earlier/Later and Re-analyze behave (Re-analyze after an edit shows the Replace / Keep row). If the page goes blank after edits, reload with a new query string (stale dev cache).
Expected: tests PASS; the panel renders and works.

- [ ] **Step 6: Commit**

```bash
git add app/src app/tests && git commit -m "feat: Tempo panel with half/double, set BPM, grid offset and analysis status"
```

---

### Task 10: Timeline grid, section and drum lanes, bar-aware clip grip

**Files:**
- Create: `app/src/ui/timeline/lanes.ts`, `app/src/ui/timeline/LaneCanvas.tsx`
- Modify (rewrite): `app/src/ui/timeline/Timeline.tsx`; modify `app/src/ui/timeline/timeline.css`, `app/src/ui/shell.css`
- Test: `app/tests/lanes.test.ts`

**Interfaces:**
- Consumes: `Tempo`, `Hit`, `SectionGuess`, `SectionLabel`, `Viewport`/`timeToX`, tempoMath functions, `clipWindow`, `snapStartToBars`, store state (`analysis`, `grid`, `mutedLanes`, `project.tempo`)
- Produces (`lanes.ts`): `interface GridLine { x: number; bar: boolean }`, `gridLines(tempo, vp, width, mode: GridMode): GridLine[]`, `visibleTicks(hits, vp, width): { x: number; strength: number }[]`, `interface SectionRect { x; w; label; start; end }`, `sectionRects(sections, tempo: Tempo | null, duration, vp, width): SectionRect[]`, `sectionColorVar(label): string`

- [ ] **Step 1: Write the failing tests**

`app/tests/lanes.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { gridLines, visibleTicks, sectionRects, sectionColorVar } from '../src/ui/timeline/lanes';

const tempo = { bpm: 120, offset: 0 }; // beat 0.5 s, bar 2 s
const vp = { start: 0, span: 20 };      // 20 s over 1000 px => 50 px/s

describe('gridLines', () => {
  it('draws nothing for none', () => { expect(gridLines(tempo, vp, 1000, 'none')).toEqual([]); });
  it('draws bar lines for bars', () => {
    const g = gridLines(tempo, vp, 1000, 'bars');
    expect(g.length).toBe(11);               // 0,2,...,20
    expect(g.every((l) => l.bar)).toBe(true);
    expect(g[1].x).toBeCloseTo(100, 6);
  });
  it('marks bar lines among beat lines for beats', () => {
    const g = gridLines(tempo, vp, 1000, 'beats');
    expect(g.length).toBe(41);
    expect(g.filter((l) => l.bar).length).toBe(11);
    expect(g[4].bar).toBe(true);
    expect(g[1].bar).toBe(false);
  });
  it('falls back to bars when beats would be too dense, and to nothing when bars are too dense', () => {
    const dense = { start: 0, span: 600 }; // 1.67 px/s => 0.83 px/beat, 3.3 px/bar
    expect(gridLines(tempo, dense, 1000, 'beats')).toEqual([]);
    const mid = { start: 0, span: 200 };   // 5 px/s => 2.5 px/beat, 10 px/bar
    const g = gridLines(tempo, mid, 1000, 'beats');
    expect(g.every((l) => l.bar)).toBe(true);
    expect(g.length).toBeGreaterThan(0);
  });
});

describe('visibleTicks', () => {
  it('returns only hits inside the view with their pixel positions', () => {
    const hits = [{ t: 1, strength: 0.5 }, { t: 5, strength: 1 }, { t: 25, strength: 0.2 }];
    const out = visibleTicks(hits, { start: 2, span: 10 }, 500);
    expect(out).toEqual([{ x: 150, strength: 1 }]);
  });
});

describe('sectionRects', () => {
  const sections = [
    { start: 0, label: 'intro' as const, confidence: 0.6 },
    { start: 8.1, label: 'drop' as const, confidence: 0.7 },   // re-snaps to the bar line at 8
    { start: 24, label: 'outro' as const, confidence: 0.6 },
  ];
  it('snaps boundaries to bar lines and fills to the track end', () => {
    const r = sectionRects(sections, tempo, 40, { start: 0, span: 40 }, 800);
    expect(r.map((s) => [s.label, s.start, s.end])).toEqual([['intro', 0, 8], ['drop', 8, 24], ['outro', 24, 40]]);
    expect(r[1].x).toBeCloseTo(160, 6);
    expect(r[1].w).toBeCloseTo(320, 6);
  });
  it('clips to the view and drops sections outside it', () => {
    const r = sectionRects(sections, tempo, 40, { start: 10, span: 10 }, 1000);
    expect(r).toHaveLength(1);
    expect(r[0].label).toBe('drop');
    expect(r[0].x).toBe(0);
    expect(r[0].w).toBe(1000);
  });
  it('keeps raw starts when there is no tempo', () => {
    const r = sectionRects(sections, null, 40, { start: 0, span: 40 }, 800);
    expect(r[1].start).toBe(8.1);
  });
});

describe('sectionColorVar', () => {
  it('maps every label to a data-viz token', () => {
    for (const l of ['intro', 'verse', 'build', 'chorus', 'drop', 'break', 'outro'] as const) {
      expect(sectionColorVar(l)).toMatch(/^--(viz|color)-/);
    }
    expect(sectionColorVar('drop')).toBe('--viz-section-drop');
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/lanes.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement the pure geometry**

`app/src/ui/timeline/lanes.ts`:
```ts
import type { Hit, SectionGuess, SectionLabel } from '../../analysis/types';
import { barLength, barTimes, beatLength, beatTimes, nearestBar } from '../../analysis/tempoMath';
import type { Tempo } from '../../model/types';
import type { GridMode } from '../../state/store';
import { timeToX, type Viewport } from './viewport';

export interface GridLine { x: number; bar: boolean }

export function gridLines(tempo: Tempo, vp: Viewport, width: number, mode: GridMode): GridLine[] {
  if (mode === 'none') return [];
  const pxPerBar = (barLength(tempo.bpm) / vp.span) * width;
  const pxPerBeat = pxPerBar / 4;
  const to = vp.start + vp.span;
  const out: GridLine[] = [];
  if (mode === 'beats' && pxPerBeat >= 6) {
    const bl = beatLength(tempo.bpm);
    for (const t of beatTimes(tempo, vp.start, to)) {
      const k = Math.round((t - tempo.offset) / bl);
      out.push({ x: timeToX(t, vp, width), bar: ((k % 4) + 4) % 4 === 0 });
    }
    return out;
  }
  if (pxPerBar >= 6) for (const t of barTimes(tempo, vp.start, to)) out.push({ x: timeToX(t, vp, width), bar: true });
  return out;
}

export function visibleTicks(hits: Hit[], vp: Viewport, width: number): { x: number; strength: number }[] {
  const to = vp.start + vp.span;
  const out: { x: number; strength: number }[] = [];
  for (const h of hits) {
    if (h.t < vp.start) continue;
    if (h.t > to) break;
    out.push({ x: timeToX(h.t, vp, width), strength: h.strength });
  }
  return out;
}

export interface SectionRect { x: number; w: number; label: SectionLabel; start: number; end: number }

export function sectionRects(sections: SectionGuess[], tempo: Tempo | null, duration: number, vp: Viewport, width: number): SectionRect[] {
  const starts = sections.map((s, i) => (i === 0 ? 0 : tempo ? Math.max(0, nearestBar(tempo, s.start)) : s.start));
  const to = vp.start + vp.span;
  const out: SectionRect[] = [];
  sections.forEach((s, i) => {
    const a = starts[i];
    const b = i + 1 < sections.length ? starts[i + 1] : duration;
    if (b <= vp.start || a >= to || b <= a) return;
    const x0 = Math.max(0, timeToX(Math.max(a, vp.start), vp, width));
    const x1 = Math.min(width, timeToX(Math.min(b, to), vp, width));
    out.push({ x: x0, w: x1 - x0, label: s.label, start: a, end: b });
  });
  return out;
}

const COLORS: Record<SectionLabel, string> = {
  intro: '--viz-section-intro', verse: '--viz-section-intro', outro: '--viz-section-intro',
  build: '--viz-section-build', break: '--viz-section-build',
  drop: '--viz-section-drop', chorus: '--viz-section-drop',
};
export const sectionColorVar = (label: SectionLabel) => COLORS[label];
```

- [ ] **Step 4: Run the geometry tests**

Run: `npx vitest run tests/lanes.test.ts && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Lane canvas component**

`app/src/ui/timeline/LaneCanvas.tsx`:
```tsx
import { useEffect, useRef } from 'react';

interface Props {
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  deps: unknown[]; // values `draw` depends on; the canvas redraws when any change
}

export function LaneCanvas({ width, height, draw, deps }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = width * dpr;
    c.height = height * dpr;
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);
    draw(ctx, width, height);
  }, [width, height, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className="tl-lane-canvas" style={{ width, height }} />;
}
```

- [ ] **Step 6: Rewrite the Timeline**

Replace `app/src/ui/timeline/Timeline.tsx` with the version below. It keeps every Phase 1 behavior (scrub, wheel zoom and pan, minimap, keyboard, auto-follow that does not fight manual pans, blurred zoom buttons, the `exporting` guard) and adds: grid lines on the waveform, the SECTIONS and KICK/SNARE/HATS lanes with Mute, a GRID toggle, a tempo summary, an overlay that draws the clip window and playhead across all rows, and a bar-aware clip grip.

```tsx
import { useEffect, useRef, useState } from 'react';
import './timeline.css';
import { transport } from '../../audio/transport';
import { clipPeaks } from '../../audio/peaks';
import { barIndexAt, barLength } from '../../analysis/tempoMath';
import type { DrumLane } from '../../analysis/types';
import { clipWindow, snapClipStart, snapStartToBars } from '../../model/clip';
import { formatTime } from '../../model/format';
import { useStore, type GridMode } from '../../state/store';
import { LaneCanvas } from './LaneCanvas';
import { gridLines, sectionColorVar, sectionRects, visibleTicks } from './lanes';
import { centerOn, fitViewport, niceStep, panViewport, timeToX, xToTime, zoomViewport, type Viewport } from './viewport';

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const RULER_H = 22;
const LANE_H = 34;
const LANES: { name: DrumLane; label: string; color: string }[] = [
  { name: 'kick', label: 'KICK', color: '--viz-lane-kick' },
  { name: 'snare', label: 'SNARE', color: '--viz-lane-snare' },
  { name: 'hat', label: 'HATS', color: '--viz-lane-hat' },
];

export function Timeline() {
  const audio = useStore((s) => s.audio);
  const setTab = useStore((s) => s.setTab);
  const clip = useStore((s) => s.project.clip);
  const tempo = useStore((s) => s.project.tempo);
  const analysis = useStore((s) => s.analysis);
  const grid = useStore((s) => s.grid);
  const setGrid = useStore((s) => s.setGrid);
  const muted = useStore((s) => s.mutedLanes);
  const toggleLane = useStore((s) => s.toggleLane);
  const updateProject = useStore((s) => s.updateProject);
  const area = useRef<HTMLDivElement>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  const mini = useRef<HTMLDivElement>(null);
  const miniCanvas = useRef<HTMLCanvasElement>(null);
  const clipEl = useRef<HTMLDivElement>(null);
  const headEl = useRef<HTMLDivElement>(null);
  const viewEl = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [height, setHeight] = useState(96);
  const [vp, setVp] = useState<Viewport>({ start: 0, span: 30 });
  const total = audio?.duration ?? 0;
  const zoomed = total > 0 && vp.span < total - 0.01;

  useEffect(() => { if (audio) setVp(fitViewport(audio.duration)); }, [audio]);

  useEffect(() => {
    if (!area.current) return;
    const ro = new ResizeObserver(([e]) => { setWidth(Math.max(100, Math.floor(e.contentRect.width))); setHeight(Math.max(60, Math.floor(e.contentRect.height))); });
    ro.observe(area.current);
    return () => ro.disconnect();
  }, [audio]);

  // waveform, ruler and grid lines
  useEffect(() => {
    const canvas = wave.current;
    if (!canvas || !audio) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr; canvas.height = height * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);
    const cols = clipPeaks(audio.peaks, vp.start, vp.span, width);
    const w = clipWindow({ clip, tempo }, audio.duration);
    const on = cssVar('--viz-wave'), off = cssVar('--viz-wave-dim');
    const mid = RULER_H + (height - RULER_H) / 2, maxH = height - RULER_H - 4;
    for (let x = 0; x < width; x++) {
      const t = xToTime(x, vp, width);
      ctx.fillStyle = t >= w.start && t <= w.start + w.duration ? on : off;
      const h = Math.max(1, cols[x] * maxH);
      ctx.fillRect(x, mid - h / 2, 1, h);
    }
    if (tempo) {
      for (const g of gridLines(tempo, vp, width, grid)) {
        ctx.strokeStyle = cssVar(g.bar ? '--viz-grid-bar' : '--viz-grid-beat');
        ctx.beginPath(); ctx.moveTo(Math.round(g.x) + 0.5, RULER_H); ctx.lineTo(Math.round(g.x) + 0.5, height); ctx.stroke();
      }
    }
    const step = niceStep(vp.span, width);
    ctx.fillStyle = cssVar('--color-grey-400');
    ctx.strokeStyle = cssVar('--viz-grid-bar');
    ctx.font = `14px ${cssVar('--font-mono')}`;
    ctx.textBaseline = 'top';
    for (let t = Math.ceil(vp.start / step) * step; t <= vp.start + vp.span; t += step) {
      const x = Math.round(timeToX(t, vp, width)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, RULER_H); ctx.stroke();
      ctx.fillText(formatTime(t), x + 4, 2);
    }
  }, [audio, vp, width, height, clip, tempo, grid]);

  // minimap waveform
  useEffect(() => {
    const canvas = miniCanvas.current;
    if (!canvas || !audio || !zoomed) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w; canvas.height = h;
    const cols = clipPeaks(audio.peaks, 0, audio.duration, w);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = cssVar('--viz-wave');
    for (let x = 0; x < w; x++) { const bh = Math.max(1, cols[x] * (h - 4)); ctx.fillRect(x, (h - bh) / 2, 1, bh); }
  }, [audio, zoomed, width]);

  // overlays follow the transport without re-rendering React
  useEffect(() => {
    if (!audio) return;
    let raf = 0;
    // Follow the playhead only when it leaves the view because time advanced. This effect
    // re-runs when vp changes, so wasInside is re-initialised after a manual pan/zoom and a
    // pan that puts the playhead out of view does not snap back.
    const isInside = (t: number) => t >= vp.start && t <= vp.start + vp.span;
    let wasInside = isInside(transport.time());
    const loop = () => {
      const t = transport.time();
      const inside = isInside(t);
      const { project } = useStore.getState();
      const w = clipWindow(project, audio.duration);
      if (headEl.current) headEl.current.style.left = `${timeToX(t, vp, width)}px`;
      if (clipEl.current) {
        const x0 = timeToX(w.start, vp, width), x1 = timeToX(w.start + w.duration, vp, width);
        clipEl.current.style.left = `${x0}px`; clipEl.current.style.width = `${Math.max(0, x1 - x0)}px`;
      }
      if (viewEl.current && mini.current) {
        const mw = mini.current.clientWidth;
        viewEl.current.style.left = `${(vp.start / total) * mw}px`; viewEl.current.style.width = `${(vp.span / total) * mw}px`;
      }
      if (transport.isPlaying && zoomed && wasInside && !inside) setVp((v) => centerOn(v, t, total));
      wasInside = inside;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [audio, vp, width, total, zoomed]);

  // wheel: ctrl/cmd zooms at the pointer, plain wheel pans
  useEffect(() => {
    const el = area.current;
    if (!el || !audio) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) setVp((v) => zoomViewport(v, e.deltaY > 0 ? 1.25 : 0.8, xToTime(e.clientX - r.left, v, width), total));
      else setVp((v) => panViewport(v, ((e.deltaX || e.deltaY) / width) * v.span, total));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [audio, width, total]);

  // keyboard: Space play/pause, Left/Right nudge
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, select, textarea, button, [role="slider"]')) return;
      if (useStore.getState().exporting) return;
      if (e.code === 'Space') { e.preventDefault(); if (transport.isPlaying) transport.pause(); else void transport.play(); }
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        e.preventDefault();
        const step = (e.shiftKey ? 5 : 0.5) * (e.code === 'ArrowLeft' ? -1 : 1);
        transport.seek(Math.min(total, Math.max(0, transport.time() + step)));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total]);

  const scrub = (e: React.PointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    transport.seek(Math.min(total, Math.max(0, xToTime(e.clientX - r.left, vp, width))));
  };

  const gripDrag = useRef<{ x: number; start: number } | null>(null);
  const win = audio ? clipWindow({ clip, tempo }, audio.duration) : { start: 0, duration: 0 };

  if (!audio) {
    return (
      <div className="tl-empty">
        <div className="empty">
          <h3>No audio loaded</h3>
          <p>Load your final mix to see the waveform and choose a clip.</p>
          <button className="btn" onClick={() => setTab('audio')}>Load audio</button>
        </div>
      </div>
    );
  }

  const gripLabel = tempo && clip.length !== 'full'
    ? `CLIP bar ${barIndexAt(tempo, win.start)} → ${barIndexAt(tempo, win.start) + Math.round(win.duration / barLength(tempo.bpm))}`
    : `CLIP ${formatTime(win.start)}`;
  const totalBars = tempo ? Math.max(0, Math.floor((total - tempo.offset) / barLength(tempo.bpm))) : 0;

  const drawSections = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    if (!analysis) return;
    for (const r of sectionRects(analysis.sections, tempo, audio.duration, vp, w)) {
      ctx.fillStyle = cssVar(sectionColorVar(r.label));
      ctx.fillRect(r.x, 0, r.w, h);
      ctx.fillStyle = cssVar('--color-black');
      ctx.fillRect(Math.max(0, Math.min(w - 2, r.x + r.w - 2)), 0, 2, h);
      if (r.w > 44) {
        ctx.save();
        ctx.beginPath(); ctx.rect(r.x, 0, r.w - 2, h); ctx.clip();
        ctx.font = `700 14px ${cssVar('--font-display')}`;
        ctx.textBaseline = 'middle';
        ctx.fillText(r.label.toUpperCase(), r.x + 6, h / 2);
        ctx.restore();
      }
    }
  };
  const drawTicks = (lane: DrumLane, color: string) => (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    if (!analysis || muted[lane]) return;
    ctx.fillStyle = cssVar(color);
    for (const tick of visibleTicks(analysis.hits[lane], vp, w)) {
      ctx.globalAlpha = 0.4 + 0.6 * tick.strength;
      ctx.fillRect(tick.x - 1, 6, 2, h - 12);
    }
    ctx.globalAlpha = 1;
  };
  const GRID_MODES: { id: GridMode; label: string }[] = [{ id: 'none', label: 'None' }, { id: 'bars', label: 'Bars' }, { id: 'beats', label: 'Beats' }];

  return (
    <div className="tl">
      <div className="tl-head">
        <span>MIX</span>
        {tempo && (
          <>
            <span>GRID</span>
            <div className="seg" role="group" aria-label="Grid">
              {GRID_MODES.map((m) => <button key={m.id} aria-pressed={grid === m.id} onClick={() => setGrid(m.id)}>{m.label}</button>)}
            </div>
            <span>{tempo.bpm} BPM · 4/4 · {totalBars} bars</span>
          </>
        )}
        <span className="hint">Click or drag to scrub · Ctrl + wheel to zoom · Space to play</span>
        <button className="btn ghost grow" onClick={(e) => { setVp((v) => zoomViewport(v, 0.5, v.start + v.span / 2, total)); e.currentTarget.blur(); }}>Zoom in</button>
        <button className="btn ghost" onClick={(e) => { setVp((v) => zoomViewport(v, 2, v.start + v.span / 2, total)); e.currentTarget.blur(); }}>Zoom out</button>
        <button className="btn ghost" onClick={(e) => { setVp(fitViewport(total)); e.currentTarget.blur(); }}>Fit</button>
      </div>
      <div className="tl-body">
        <div className="tl-rows">
          <div className="tl-lab">MIX</div>
          <div
            ref={area} className="tl-area"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e); }}
            onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId) && !gripDrag.current) scrub(e); }}
          >
            <canvas ref={wave} />
          </div>

          <div className="tl-lab">SECTIONS</div>
          <div className="tl-lane"><LaneCanvas width={width} height={LANE_H} draw={drawSections} deps={[analysis, tempo, vp, audio]} /></div>

          {LANES.map((l) => (
            <div className="tl-lane-row" key={l.name} style={{ display: 'contents' }}>
              <div className="tl-lab">
                <span>{l.label}</span>
                <button className="chip" aria-pressed={muted[l.name]} onClick={(e) => { toggleLane(l.name); e.currentTarget.blur(); }}>Mute</button>
              </div>
              <div className="tl-lane"><LaneCanvas width={width} height={LANE_H} draw={drawTicks(l.name, l.color)} deps={[analysis, muted[l.name], vp]} /></div>
            </div>
          ))}

          <div className="tl-over">
            <div ref={clipEl} className="tl-clip">
              {clip.length !== 'full' && (
                <div
                  className="grip"
                  onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); gripDrag.current = { x: e.clientX, start: win.start }; }}
                  onPointerMove={(e) => {
                    const g = gripDrag.current; if (!g) return;
                    const raw = g.start + ((e.clientX - g.x) / width) * vp.span;
                    const start = tempo ? snapStartToBars(raw, tempo, win.duration, total) : snapClipStart(raw, win.duration, total);
                    updateProject((p) => ({ ...p, clip: { ...p.clip, start } }));
                  }}
                  onPointerUp={() => { gripDrag.current = null; }}
                >{gripLabel}</div>
              )}
            </div>
            <div ref={headEl} className="tl-head-line" />
          </div>
        </div>
      </div>
      {zoomed ? (
        <div
          ref={mini} className="tl-mini"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const r = e.currentTarget.getBoundingClientRect(); setVp((v) => centerOn(v, ((e.clientX - r.left) / r.width) * total, total)); }}
          onPointerMove={(e) => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const r = e.currentTarget.getBoundingClientRect(); setVp((v) => centerOn(v, ((e.clientX - r.left) / r.width) * total, total)); }}
        >
          <canvas ref={miniCanvas} />
          <div ref={viewEl} className="view" />
        </div>
      ) : <div />}
    </div>
  );
}
```

Update `app/src/ui/timeline/timeline.css`: keep the existing `.tl-head`, `.tl-clip`, `.grip`, `.tl-head-line`, `.tl-mini`, `.tl-empty` rules, remove the old `.tl-area` rule and add (tokens only):
```css
.tl { overflow: hidden; }
.tl-head { flex-wrap: wrap; }
.tl-head .hint { margin-left: auto; }
.tl-head .grow { margin-left: 0; }
.tl-body { min-height: 0; overflow-y: auto; }
.tl-rows { position: relative; display: grid; grid-template-columns: 96px minmax(0, 1fr); row-gap: var(--space-2); }
.tl-lab { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); padding-right: var(--space-2); font: 400 var(--text-label) var(--font-mono); color: var(--color-grey-400); }
.tl-area { position: relative; height: 96px; border: var(--border-default); background: var(--surface-sunken); cursor: text; touch-action: none; overflow: hidden; }
.tl-area canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.tl-lane { position: relative; height: 34px; border: var(--border-default); background: var(--surface-sunken); overflow: hidden; }
.tl-lane-canvas { display: block; }
.tl-over { grid-column: 2; grid-row: 1 / span 5; position: relative; pointer-events: none; }
.tl-mini { margin-left: 96px; }
```
(The `.tl-clip` and `.tl-head-line` rules already position absolutely with `top: 0; bottom: 0`; they now live inside `.tl-over`, so they span every row.)

In `app/src/ui/shell.css` change the shell grid's last row from `minmax(220px, 30vh)` to `minmax(300px, 40vh)`.

- [ ] **Step 7: Verify**

Run: `npx vitest run && npx tsc --noEmit`.
Then with browser tools (if available): load a generated 45 s WAV (120 BPM kick pattern) as in Task 9 and confirm: the timeline shows the MIX row, SECTIONS lane (bands with labels once analysis finishes) and KICK/SNARE/HATS lanes with Mute buttons; the GRID toggle (None/Bars/Beats) changes the lines on the waveform; kick ticks sit on the bar/beat lines; the clip window (highlight + grip reading "CLIP bar N → M") spans all rows and the grip drag snaps to bar lines; the red playhead spans all rows; scrubbing, zoom, minimap and Space still work; Mute hides a lane's ticks; no console errors.
Expected: tests PASS; behavior as listed. If the page goes blank after edits, reload with a new query string (stale dev cache) before suspecting the code.

- [ ] **Step 8: Commit**

```bash
git add app/src app/tests && git commit -m "feat: timeline grid, section and drum lanes, bar-aware clip grip"
```

---

### Task 11: Acceptance pass, docs, manual checklist

**Files:**
- Modify: `Docs/manual-test-checklist.md` (append a Phase 2 section), `app/README.md`, `Docs/superpowers/specs/2026-10-04-phase-2-analysis-design.md` (append "Deviations and follow-ups")

- [ ] **Step 1: Full automated check**

Run from `app/`: `npx tsc --noEmit && npx vitest run && npx vite build`, then check that `dist/` contains the worker bundle (`ls dist/assets | grep -i worker`) and no external URLs (`grep -rEo "https?://[^\"') ]+" dist --include=*.js --include=*.css --include=*.html | sort -u` should show only library namespace/comment strings). Delete `app/dist` afterwards.
Expected: all pass; a worker file is present.

- [ ] **Step 2: Append the Phase 2 manual checklist**

Append to `Docs/manual-test-checklist.md`:
```markdown

## Phase 2 (analysis)

Run on the target machine (Chrome or Edge on Windows) with the sample tracks.

- [ ] Load "Untitled-441 - Get Weird" (full mix): Tempo shows 140 BPM within 0.5 and a green confidence square; the analysis progress bar runs and the UI stays responsive.
- [ ] Load "Untitled-455 - Shut The Whole World Out" (full mix): Tempo shows 148 BPM within 0.5.
- [ ] If a tempo is wrong: Half, Double, Set BPM (type a value, Apply) and Grid offset (Earlier / Later, Shift for 1 ms) fix it, and the grid updates instantly.
- [ ] With GRID on Bars and then Beats, the kick ticks sit on the grid lines on both tracks; after at most one nudge the bar lines land on the downbeat.
- [ ] SECTIONS lane shows bands with guessed labels on both tracks, including the stops in Get Weird (labelled Break).
- [ ] KICK / SNARE / HATS lanes show ticks; Mute hides a lane's ticks and un-muting brings them back.
- [ ] Re-analyze after editing the tempo asks "Replace your tempo with a fresh detection?"; Keep leaves the tempo, Replace restores the detected one.
- [ ] The Text panel's Tempo field follows the BPM until you type in it; after typing it no longer changes.
- [ ] The 30s clip chip becomes a whole number of bars (for example 18 bars at 140 BPM); the grip reads "CLIP bar N → M" and snaps to bar lines while dragging; the clip info above the preview shows the bar count.
- [ ] Export the 30s clip: the file starts on a bar line, audio and video are in sync, and the file length matches the bar count (about 30.9 s at 140 BPM).
- [ ] Changing BPM or the offset re-snaps the clip start to the nearest bar.
- [ ] Load a very short file (under 8 s) or silence: a gold notice says to type a BPM, the grid stays hidden until you set one, clips use whole seconds, and everything else still works.
- [ ] Loading a second track while the first is still analysing does not show the first track's results.
```

- [ ] **Step 3: README and deviations**

Add to `app/README.md` a short section: "Analysis: tempo, beats, drum hits and sections are detected in a Web Worker from the mix. `npm run analyze:samples` runs the detector on the tracks in `Docs/Sample Tracks` (needs `ffmpeg` on the PATH) and prints BPM, hits and sections; the audio is read in place and is never committed."

Append a "Deviations and follow-ups" section to the end of the Phase 2 spec recording anything that differs from the design (at minimum: the final detection constants after tuning, the measured analysis time and accuracy from the Task 6 gate, and any known gaps such as downbeat mistakes that need a nudge).

- [ ] **Step 4: Commit**

```bash
git add Docs app && git commit -m "docs: Phase 2 manual checklist, README and recorded deviations"
```
