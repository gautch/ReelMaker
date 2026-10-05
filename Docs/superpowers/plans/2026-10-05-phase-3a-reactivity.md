# Phase 3a: Reactivity Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let audio signals (kick/snare/hat envelopes, band energy, beat/bar phase) drive visual dials (overlay darkness, flash, zoom punch, text scale, waveform gain, text swap) through user-editable mappings with ready-made presets, identical in preview and export.

**Architecture:** Every dial value is a pure function of `(project, analysis, t)`. A new `app/src/reaction/` module holds signals, mapping evaluation (stateless attack/release smoothing) and edit helpers. `frameState` gains an optional `analysis` argument and returns the modulated values; `renderFrame` and `scene` consume the new fields. The Direct tab becomes preset bar + dial cards.

**Tech Stack:** Vite 5, React, TypeScript (strict, noUnusedLocals), zustand, vitest 2. Spec: `Docs/superpowers/specs/2026-10-05-phase-3a-reactivity-design.md`.

## Global Constraints

- Work in `D:\ClaudeCoWork\MusicVideoTool 2\app`. Windows + Git Bash; source files use CRLF line endings (match the file you edit).
- Node is v20.10: do not upgrade Vite, Vitest, TypeScript or the React plugin.
- Preview and export must be frame-identical: no state carried between frames, no `Date.now()`/`Math.random()` in anything `frameState` calls.
- With no analysis (or all mappings Off), output must be exactly what it was before this phase; the existing 395 tests and layout snapshots must stay green and unchanged.
- Source files are ASCII only. In JSX text and strings use `\u` escapes (for example `'\u00b7'`); the Write tool can convert typed escapes into raw characters, so verify with a byte scan (`grep -nP '[^\x00-\x7F]'`) before committing.
- Never copy, commit or upload anything from `Docs/Sample Tracks/`.
- Commit messages end with the trailer line `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` (exactly this; check the system prompt if told otherwise).
- UI controls reuse `app/src/ui/controls/` (RailSlider, SegBar, RotaryDial) and existing CSS tokens; no new colours.
- Muted timeline lanes are view-only and must not affect signals.

## File Structure

| File | Responsibility |
| --- | --- |
| `app/src/model/types.ts` (modify) | Reaction types; `Project.reaction`, `Project.textAlternates`; defaults |
| `app/src/model/reactionPresets.ts` (create) | Off/Subtle/Punchy/Heavy mapping sets, `newMappingId` |
| `app/src/reaction/edit.ts` (create) | Pure edit helpers used by the UI (`setPreset`, `editMapping`, ...) |
| `app/src/analysis/energy.ts` (create) | `buildEnergy(spec)` -> normalised, smoothed band-energy curves |
| `app/src/analysis/types.ts`, `analyze.ts` (modify) | `AnalysisResult.energy` |
| `app/src/reaction/signals.ts` (create) | Pure signal functions of `t` |
| `app/src/reaction/mapping.ts` (create) | `shape`, `mappingValue` (stateless smoothing) |
| `app/src/reaction/evaluate.ts` (create) | `reactionAt(...)` -> per-dial deltas + text swap index |
| `app/src/engine/frameState.ts` (modify) | Apply modulation |
| `app/src/renderer/renderFrame.ts`, `scene.ts` (modify) | Zoom, flash, wave gain, text swap |
| `app/src/ui/preview/Preview.tsx`, `TransportBar.tsx`, `export/exportProject.ts` (modify) | Pass analysis into `frameState` |
| `app/src/ui/panels/DirectPanel.tsx` + `ui/panels/direct/*` (create/modify) | Preset bar, dial cards |
| `app/src/ui/panels/TextPanel.tsx` (modify) | Alternate text lines |

---

### Task 1: Reaction model, presets and edit helpers

**Files:**
- Modify: `app/src/model/types.ts`
- Create: `app/src/model/reactionPresets.ts`, `app/src/reaction/edit.ts`
- Test: `app/tests/reactionModel.test.ts`

**Interfaces:**
- Produces (in `model/types.ts`):
```ts
export type SignalSource = 'kick' | 'snare' | 'hat' | 'low' | 'mid' | 'high' | 'beatPhase' | 'barPhase';
export type DialId = 'darken' | 'flash' | 'zoom' | 'textScale' | 'waveGain';
export type Curve = 'linear' | 'ease' | 'exp';
export type ReactionPreset = 'off' | 'subtle' | 'punchy' | 'heavy' | 'custom';
export type TextSwapMode = 'off' | 'bar' | '2bars' | 'kick';
export interface Mapping { id: string; dial: DialId; source: SignalSource; amount: number; curve: Curve; attack: number; release: number; threshold: number; invert: boolean }
export interface Reaction { preset: ReactionPreset; mappings: Mapping[]; textSwap: TextSwapMode }
// Project gains: reaction: Reaction; textAlternates: string[]   (two slots, may be empty strings)
```
- Produces (`reactionPresets.ts`): `presetReaction(p: Exclude<ReactionPreset,'custom'>): Reaction` (fresh ids each call), `newMappingId(): string`.
- Produces (`reaction/edit.ts`): `setPreset(r, p)`, `editMapping(r, id, patch)` (sets preset `'custom'`), `addMapping(r, dial, source?)` (preset `'custom'`), `removeMapping(r, id)` (preset `'custom'`), `setTextSwap(r, mode)` (preset `'custom'`), `usableAlternates(p: Project): string[]` (non-empty trimmed lines).

- [ ] **Step 1: Write the failing test** `app/tests/reactionModel.test.ts`
```ts
import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import { presetReaction } from '../src/model/reactionPresets';
import { addMapping, editMapping, removeMapping, setPreset, setTextSwap, usableAlternates } from '../src/reaction/edit';

describe('reaction presets', () => {
  it('off has no mappings, others have some', () => {
    expect(presetReaction('off').mappings).toHaveLength(0);
    for (const p of ['subtle', 'punchy', 'heavy'] as const) expect(presetReaction(p).mappings.length).toBeGreaterThan(0);
  });
  it('mapping ids are unique within a preset and across calls', () => {
    const a = presetReaction('heavy'), b = presetReaction('heavy');
    const ids = [...a.mappings, ...b.mappings].map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('all values are in range', () => {
    for (const p of ['subtle', 'punchy', 'heavy'] as const) for (const m of presetReaction(p).mappings) {
      expect(m.amount).toBeGreaterThanOrEqual(0); expect(m.amount).toBeLessThanOrEqual(1);
      expect(m.threshold).toBeGreaterThanOrEqual(0); expect(m.threshold).toBeLessThan(1);
      expect(m.attack).toBeGreaterThanOrEqual(0); expect(m.release).toBeGreaterThanOrEqual(0);
    }
  });
  it('new projects start on subtle', () => {
    expect(defaultProject.reaction.preset).toBe('subtle');
    expect(defaultProject.reaction.mappings.length).toBeGreaterThan(0);
    expect(defaultProject.textAlternates).toEqual(['', '']);
  });
});

describe('reaction edit helpers', () => {
  const base = presetReaction('punchy');
  it('editing a mapping marks the reaction custom and leaves others alone', () => {
    const id = base.mappings[0].id;
    const r = editMapping(base, id, { amount: 0.1 });
    expect(r.preset).toBe('custom');
    expect(r.mappings[0].amount).toBe(0.1);
    expect(r.mappings[1]).toEqual(base.mappings[1]);
  });
  it('add and remove', () => {
    const added = addMapping(base, 'flash', 'hat');
    expect(added.preset).toBe('custom');
    expect(added.mappings).toHaveLength(base.mappings.length + 1);
    const m = added.mappings[added.mappings.length - 1];
    expect(m).toMatchObject({ dial: 'flash', source: 'hat', invert: false, curve: 'linear' });
    expect(removeMapping(added, m.id).mappings).toHaveLength(base.mappings.length);
  });
  it('setPreset replaces mappings and textSwap', () => {
    const r = setPreset(setTextSwap(base, 'bar'), 'off');
    expect(r.preset).toBe('off'); expect(r.mappings).toHaveLength(0); expect(r.textSwap).toBe('off');
  });
  it('usableAlternates drops blank lines', () => {
    expect(usableAlternates({ ...defaultProject, textAlternates: ['  ', 'ARTIST'] })).toEqual(['ARTIST']);
  });
});
```

- [ ] **Step 2: Run it, expect FAIL** — `npx vitest run tests/reactionModel.test.ts` (modules missing).

- [ ] **Step 3: Implement.**

`app/src/model/reactionPresets.ts` (imports types with `import type` only, so there is no runtime cycle with `types.ts`):
```ts
import type { DialId, Mapping, Reaction, SignalSource } from './types';

let counter = 0;
export const newMappingId = () => `m${++counter}`;

const m = (dial: DialId, source: SignalSource, amount: number, release: number, extra: Partial<Mapping> = {}): Mapping => ({
  id: newMappingId(), dial, source, amount, curve: 'linear', attack: 0, release, threshold: 0, invert: false, ...extra,
});

export function presetReaction(p: 'off' | 'subtle' | 'punchy' | 'heavy'): Reaction {
  switch (p) {
    case 'off':
      return { preset: 'off', mappings: [], textSwap: 'off' };
    case 'subtle':
      return { preset: 'subtle', textSwap: 'off', mappings: [
        m('darken', 'low', 0.5, 0.25), m('zoom', 'kick', 0.5, 0.15), m('flash', 'snare', 0.25, 0.12),
      ] };
    case 'punchy':
      return { preset: 'punchy', textSwap: 'off', mappings: [
        m('zoom', 'kick', 1, 0.18), m('flash', 'kick', 0.6, 0.1), m('darken', 'low', 0.7, 0.25),
        m('textScale', 'snare', 0.6, 0.15), m('waveGain', 'hat', 0.6, 0.08),
      ] };
    case 'heavy':
      return { preset: 'heavy', textSwap: 'off', mappings: [
        m('zoom', 'kick', 1, 0.2), m('flash', 'kick', 1, 0.12), m('darken', 'low', 1, 0.3),
        m('textScale', 'snare', 1, 0.18), m('waveGain', 'hat', 1, 0.1),
        m('darken', 'barPhase', 0.4, 0.05, { curve: 'exp' }),
      ] };
  }
}
```

`model/types.ts`: add the types above after `RatioOverride`; add `reaction: Reaction; textAlternates: string[];` to `Project`; add `import { presetReaction } from './reactionPresets';` at the top; in `defaultProject` add `reaction: presetReaction('subtle'), textAlternates: ['', ''],`. (`reactionPresets.ts` only does `import type` from `types.ts`, so the cycle is type-only.)

`app/src/reaction/edit.ts`:
```ts
import { newMappingId, presetReaction } from '../model/reactionPresets';
import type { DialId, Mapping, Project, Reaction, ReactionPreset, SignalSource, TextSwapMode } from '../model/types';

export const setPreset = (_r: Reaction, p: Exclude<ReactionPreset, 'custom'>): Reaction => presetReaction(p);

export const editMapping = (r: Reaction, id: string, patch: Partial<Omit<Mapping, 'id'>>): Reaction => ({
  ...r, preset: 'custom', mappings: r.mappings.map((m) => (m.id === id ? { ...m, ...patch } : m)),
});

export const addMapping = (r: Reaction, dial: DialId, source: SignalSource = 'kick'): Reaction => ({
  ...r, preset: 'custom',
  mappings: [...r.mappings, { id: newMappingId(), dial, source, amount: 0.6, curve: 'linear', attack: 0, release: 0.15, threshold: 0, invert: false }],
});

export const removeMapping = (r: Reaction, id: string): Reaction => ({ ...r, preset: 'custom', mappings: r.mappings.filter((m) => m.id !== id) });

export const setTextSwap = (r: Reaction, textSwap: TextSwapMode): Reaction => ({ ...r, preset: 'custom', textSwap });

export const usableAlternates = (p: Project): string[] => p.textAlternates.map((s) => s.trim()).filter(Boolean);
```

- [ ] **Step 4: Run `npx vitest run tests/reactionModel.test.ts` and `npx tsc --noEmit`**; fix any test or fixture that builds a `Project` literal without `reaction`/`textAlternates` (prefer spreading `defaultProject`). Run the full suite: all existing tests still pass.

- [ ] **Step 5: Commit** `feat: reaction model, presets and edit helpers`.

---

### Task 2: Band-energy curves in analysis

**Files:**
- Create: `app/src/analysis/energy.ts`
- Modify: `app/src/analysis/types.ts`, `app/src/analysis/analyze.ts`
- Test: `app/tests/analysis/energy.test.ts`; fix any fixtures that build an `AnalysisResult` literal.

**Interfaces:**
- Produces (`analysis/types.ts`): 
```ts
export interface EnergyCurves { rate: number; t0: number; low: Float32Array; mid: Float32Array; high: Float32Array } // rate = values per second, t0 = time of value 0, each value 0..1
// AnalysisResult gains: energy: EnergyCurves
```
- Produces (`energy.ts`): `buildEnergy(spec: Spectrum): EnergyCurves`.
- Consumes: `Spectrum` (`spec.energy[band]` = log10 mean power per frame, `spec.frameRate`, `spec.sampleRate`), `FRAME` from `analysis/dsp/spectrum.ts`.

Algorithm per band: take `spec.energy[band]`; find the 10th and 95th percentile (`lo`, `hi`); if `hi - lo < 1e-6` output all zeros; else `v = clamp01((x - lo) / (hi - lo))`; smooth with a centred moving average of `max(1, round(0.08 * rate))` frames. `t0 = (FRAME / 2) / sampleRate`.

- [ ] **Step 1: Write the failing test** `app/tests/analysis/energy.test.ts`. Use the helpers in `tests/helpers/synth.ts` (`drumPattern`; read the file for its exact options and sample rate, as other analysis tests do):
```ts
import { describe, it, expect } from 'vitest';
import { computeSpectrum } from '../../src/analysis/dsp/spectrum';
import { buildEnergy } from '../../src/analysis/energy';
import { drumPattern } from '../helpers/synth';

const sr = 22050;
const spec = computeSpectrum(drumPattern({ bpm: 120, offset: 0, seconds: 20, snare: true, hat: true }), sr);

describe('buildEnergy', () => {
  const e = buildEnergy(spec);
  it('has one value per spectrum frame, rate and t0 set', () => {
    expect(e.low.length).toBe(spec.frames); expect(e.mid.length).toBe(spec.frames); expect(e.high.length).toBe(spec.frames);
    expect(e.rate).toBeCloseTo(spec.frameRate, 6);
    expect(e.t0).toBeCloseTo(512 / sr, 6);
  });
  it('is normalised to 0..1 and uses most of the range', () => {
    for (const band of [e.low, e.mid, e.high]) {
      let min = 1, max = 0;
      for (const v of band) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); min = Math.min(min, v); max = Math.max(max, v); }
      expect(max).toBeGreaterThan(0.7);
    }
  });
  it('low energy is higher right after a kick than just before the next one', () => {
    // 120 BPM kicks every 0.5 s starting at t = 0; compare value just after the kick at 2.0 s with value just before 2.5 s
    const at = (t: number) => e.low[Math.round((t - e.t0) * e.rate)];
    expect(at(2.03)).toBeGreaterThan(at(2.47));
  });
  it('a constant signal gives zeros', () => {
    const flat = buildEnergy(computeSpectrum(new Float32Array(sr * 3).fill(0.2), sr));
    expect(Math.max(...flat.low)).toBe(0);
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `buildEnergy`, add `energy: EnergyCurves` to `AnalysisResult`, call `buildEnergy(spec)` in `analyze()` and include it in the result.** The worker already structured-clones the result, so Float32Arrays pass through; check `analysis/worker.ts` and `controller.ts` for any code that rebuilds the result field by field and include `energy` there.
- [ ] **Step 4: Run the energy test, `npx tsc --noEmit` (fix fixtures), and the full suite; confirm `npm run analyze:samples` is unaffected if the sample folder is present (skip if not).**
- [ ] **Step 5: Commit** `feat: band energy curves in analysis`.

---

### Task 3: Signals

**Files:**
- Create: `app/src/reaction/signals.ts`
- Test: `app/tests/reactionSignals.test.ts`

**Interfaces:**
- Consumes: `AnalysisResult` (`hits`, `energy`), `Tempo`, `SignalSource`, `barLength(bpm)` from `analysis/tempoMath`.
- Produces:
```ts
export const HIT_DECAY: Record<'kick' | 'snare' | 'hat', number>; // seconds: kick 0.18, snare 0.14, hat 0.06
export function hitEnvelope(hits: Hit[], t: number, decay: number): number;
export function curveAt(values: Float32Array, rate: number, t0: number, t: number): number; // linear interpolation, clamped to the ends
export function phase(tempo: Tempo, t: number, unit: 'beat' | 'bar'): number;
export function signalFn(source: SignalSource, analysis: AnalysisResult, tempo: Tempo | null): ((t: number) => number) | null; // null when the source cannot exist (phase without tempo)
```

- [ ] **Step 1: Write the failing test**
```ts
import { describe, it, expect } from 'vitest';
import { curveAt, hitEnvelope, phase, signalFn } from '../src/reaction/signals';
import type { AnalysisResult } from '../src/analysis/types';

const hits = [{ t: 1, strength: 1 }, { t: 2, strength: 0.5 }];

describe('hitEnvelope', () => {
  it('is 0 before the first hit', () => expect(hitEnvelope(hits, 0.5, 0.2)).toBe(0));
  it('jumps to the strength at the hit and decays', () => {
    expect(hitEnvelope(hits, 1, 0.2)).toBeCloseTo(1, 10);
    expect(hitEnvelope(hits, 1.2, 0.2)).toBeCloseTo(Math.exp(-1), 10);
    expect(hitEnvelope(hits, 2, 0.2)).toBeCloseTo(0.5, 10);
  });
  it('is 0 for an empty list', () => expect(hitEnvelope([], 3, 0.2)).toBe(0));
});

describe('curveAt', () => {
  const v = Float32Array.from([0, 1, 0]);
  it('interpolates and clamps', () => {
    expect(curveAt(v, 10, 0, 0.05)).toBeCloseTo(0.5, 6);
    expect(curveAt(v, 10, 0, -5)).toBe(0);
    expect(curveAt(v, 10, 0, 99)).toBe(0);
    expect(curveAt(v, 10, 0, 0.1)).toBeCloseTo(1, 6);
  });
});

describe('phase', () => {
  const tempo = { bpm: 120, offset: 0.1 }; // beat 0.5 s, bar 2 s
  it('is a 0..1 sawtooth across beats and bars', () => {
    expect(phase(tempo, 0.1, 'beat')).toBeCloseTo(0, 10);
    expect(phase(tempo, 0.35, 'beat')).toBeCloseTo(0.5, 10);
    expect(phase(tempo, 1.1, 'bar')).toBeCloseTo(0.5, 10);
    expect(phase(tempo, 0, 'bar')).toBeCloseTo(0.95, 10); // before the offset wraps backwards
  });
});

describe('signalFn', () => {
  const analysis = {
    hits: { kick: hits, snare: [], hat: [] },
    energy: { rate: 10, t0: 0, low: Float32Array.from([0, 1]), mid: new Float32Array(2), high: new Float32Array(2) },
  } as unknown as AnalysisResult;
  it('maps sources to functions', () => {
    expect(signalFn('kick', analysis, null)!(1)).toBeCloseTo(1, 10);
    expect(signalFn('low', analysis, null)!(0.1)).toBeCloseTo(1, 6);
  });
  it('phases need a tempo', () => {
    expect(signalFn('barPhase', analysis, null)).toBeNull();
    expect(signalFn('beatPhase', analysis, { bpm: 120, offset: 0 })!(0.25)).toBeCloseTo(0.5, 10);
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
```ts
import { barLength } from '../analysis/tempoMath';
import type { AnalysisResult, Hit } from '../analysis/types';
import type { SignalSource, Tempo } from '../model/types';

export const HIT_DECAY = { kick: 0.18, snare: 0.14, hat: 0.06 } as const;

export function hitEnvelope(hits: Hit[], t: number, decay: number): number {
  let lo = 0, hi = hits.length - 1, idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (hits[mid].t <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (idx < 0) return 0;
  return hits[idx].strength * Math.exp(-(t - hits[idx].t) / decay);
}

export function curveAt(values: Float32Array, rate: number, t0: number, t: number): number {
  if (values.length === 0) return 0;
  const x = Math.min(values.length - 1, Math.max(0, (t - t0) * rate));
  const i = Math.floor(x);
  const j = Math.min(values.length - 1, i + 1);
  return values[i] + (values[j] - values[i]) * (x - i);
}

export function phase(tempo: Tempo, t: number, unit: 'beat' | 'bar'): number {
  const len = unit === 'beat' ? 60 / tempo.bpm : barLength(tempo.bpm);
  const x = (t - tempo.offset) / len;
  return x - Math.floor(x);
}

export function signalFn(source: SignalSource, a: AnalysisResult, tempo: Tempo | null): ((t: number) => number) | null {
  switch (source) {
    case 'kick': case 'snare': case 'hat': return (t) => hitEnvelope(a.hits[source], t, HIT_DECAY[source]);
    case 'low': case 'mid': case 'high': return (t) => curveAt(a.energy[source], a.energy.rate, a.energy.t0, t);
    case 'beatPhase': return tempo ? (t) => phase(tempo, t, 'beat') : null;
    case 'barPhase': return tempo ? (t) => phase(tempo, t, 'bar') : null;
  }
}
```
- [ ] **Step 4: Run tests + tsc.** Check `barLength` exists with that signature in `analysis/tempoMath.ts` (the Timeline already calls `barLength(tempo.bpm)`).
- [ ] **Step 5: Commit** `feat: reaction signals`.

---

### Task 4: Mapping evaluation and the reaction evaluator

**Files:**
- Create: `app/src/reaction/mapping.ts`, `app/src/reaction/evaluate.ts`
- Test: `app/tests/reactionEvaluate.test.ts`

**Interfaces:**
- Consumes: `Mapping`, `Reaction`, `DialId`, `Tempo`, `AnalysisResult`, `signalFn` (Task 3), `barLength`.
- Produces (`mapping.ts`): `shape(m: Mapping, raw: number): number` (invert, threshold, curve, amount; result >= 0), `mappingValue(m: Mapping, sample: (t: number) => number, t: number): number` (stateless attack/release smoothing).
- Produces (`evaluate.ts`):
```ts
export const DIAL_SCALE: Record<DialId, number>;      // darken 0.5, flash 0.6, zoom 0.08, textScale 0.5, waveGain 1
export const DIAL_LIMIT: Record<DialId, number>;      // max total delta: darken 1, flash 0.8, zoom 0.12, textScale 1.5, waveGain 1
export interface Modulation { deltas: Record<DialId, number>; textSwapIndex: number }
export const ZERO_MODULATION: Modulation;
export function reactionAt(reaction: Reaction, analysis: AnalysisResult | null, tempo: Tempo | null, alternateCount: number, t: number): Modulation;
```
`deltas[dial] = min(DIAL_LIMIT[dial], sum over mappings of dial: mappingValue * DIAL_SCALE[dial])`. Without analysis, or for a source `signalFn` returns null for, contributions are 0 and `ZERO_MODULATION` is returned when analysis is null. `textSwapIndex`: with `n = alternateCount`, 0 when `reaction.textSwap === 'off'` or `n === 0` or a needed tempo is missing; otherwise `count % (n + 1)` where `count` is: `'bar'` = `max(0, floor((t - offset) / barLength))`; `'2bars'` = `floor(bars / 2)`; `'kick'` = number of kick hits at or before `t`, counting greedily with a 0.4 s minimum gap between counted hits.

Smoothing (exact, so tests are deterministic): `DT = 1/60`; if `max(attack, release) <= 0` return `shape(m, sample(t))`; else `n = ceil(min(1.5, 5 * tau) / DT)` with `tau = max(attack, release)`; start `y = shape(m, sample(t - n*DT))`, then for `k = n-1 down to 0`: `x = shape(m, sample(t - k*DT))`, `tc = x > y ? attack : release`, `y = tc <= 0 ? x : y + (x - y) * (1 - exp(-DT / tc))`; return `y`. The sample grid is anchored at `t`, so the result is a pure function of `t`.

`shape`: `v = clamp01(raw)`; invert -> `1 - v`; `th = min(threshold, 0.99)`; `v = max(0, (v - th) / (1 - th))`; curve: linear `v`, ease `v*v*(3-2v)`, exp `v*v`; return `curve(v) * amount`.

- [ ] **Step 1: Write the failing test**
```ts
import { describe, it, expect } from 'vitest';
import { mappingValue, shape } from '../src/reaction/mapping';
import { DIAL_LIMIT, DIAL_SCALE, ZERO_MODULATION, reactionAt } from '../src/reaction/evaluate';
import { presetReaction } from '../src/model/reactionPresets';
import type { Mapping, Reaction } from '../src/model/types';
import type { AnalysisResult } from '../src/analysis/types';

const base: Mapping = { id: 'a', dial: 'zoom', source: 'kick', amount: 1, curve: 'linear', attack: 0, release: 0, threshold: 0, invert: false };
const analysis = {
  hits: { kick: [{ t: 1, strength: 1 }, { t: 2, strength: 1 }, { t: 2.1, strength: 1 }, { t: 3, strength: 1 }], snare: [], hat: [] },
  energy: { rate: 10, t0: 0, low: new Float32Array(100).fill(0.5), mid: new Float32Array(100), high: new Float32Array(100) },
} as unknown as AnalysisResult;
const tempo = { bpm: 120, offset: 0 }; // bar = 2 s

describe('shape', () => {
  it('applies amount, invert, threshold and curves', () => {
    expect(shape({ ...base, amount: 0.5 }, 1)).toBeCloseTo(0.5, 10);
    expect(shape({ ...base, invert: true }, 0.25)).toBeCloseTo(0.75, 10);
    expect(shape({ ...base, threshold: 0.5 }, 0.5)).toBe(0);
    expect(shape({ ...base, threshold: 0.5 }, 1)).toBeCloseTo(1, 10);
    expect(shape({ ...base, curve: 'exp' }, 0.5)).toBeCloseTo(0.25, 10);
    expect(shape({ ...base, curve: 'ease' }, 0.5)).toBeCloseTo(0.5, 10);
  });
  it('clamps raw input to 0..1', () => {
    expect(shape(base, 5)).toBe(1); expect(shape(base, -2)).toBe(0);
  });
});

describe('mappingValue', () => {
  it('without smoothing equals shape of the sample', () => {
    expect(mappingValue(base, () => 0.4, 3)).toBeCloseTo(0.4, 10);
  });
  it('release smooths a falling signal and is order independent', () => {
    const step = (t: number) => (t < 1 ? 1 : 0);
    const m = { ...base, release: 0.2 };
    const a = mappingValue(m, step, 1.1);
    expect(a).toBeGreaterThan(0.1); expect(a).toBeLessThan(0.9);
    mappingValue(m, step, 5); mappingValue(m, step, 0.3); // evaluating other times first changes nothing
    expect(mappingValue(m, step, 1.1)).toBe(a);
  });
  it('attack slows a rising signal', () => {
    const step = (t: number) => (t < 1 ? 0 : 1);
    const slow = mappingValue({ ...base, attack: 0.3 }, step, 1.05);
    expect(slow).toBeGreaterThan(0); expect(slow).toBeLessThan(0.5);
  });
});

describe('reactionAt', () => {
  const r: Reaction = { preset: 'custom', textSwap: 'off', mappings: [{ ...base, dial: 'zoom', source: 'kick' }] };
  it('is zero without analysis', () => expect(reactionAt(r, null, tempo, 0, 1)).toEqual(ZERO_MODULATION));
  it('scales by the dial scale and follows the signal', () => {
    expect(reactionAt(r, analysis, tempo, 0, 1).deltas.zoom).toBeCloseTo(DIAL_SCALE.zoom, 10);
    expect(reactionAt(r, analysis, tempo, 0, 1.5).deltas.zoom).toBeLessThan(DIAL_SCALE.zoom * 0.1);
  });
  it('stacked mappings add and are limited', () => {
    const many: Reaction = { ...r, mappings: Array.from({ length: 10 }, (_, i) => ({ ...base, id: `s${i}` })) };
    expect(reactionAt(many, analysis, tempo, 0, 1).deltas.zoom).toBeCloseTo(DIAL_LIMIT.zoom, 10);
  });
  it('phase sources need a tempo', () => {
    const p: Reaction = { ...r, mappings: [{ ...base, source: 'barPhase', dial: 'darken' }] };
    expect(reactionAt(p, analysis, null, 0, 1).deltas.darken).toBe(0);
    expect(reactionAt(p, analysis, tempo, 0, 1).deltas.darken).toBeCloseTo(0.5 * DIAL_SCALE.darken, 10);
  });
  it('text swap counts bars, 2 bars and kicks (0.4 s gap) and cycles', () => {
    const at = (mode: Reaction['textSwap'], t: number, n = 2) => reactionAt({ ...r, textSwap: mode }, analysis, tempo, n, t).textSwapIndex;
    expect(at('off', 9)).toBe(0);
    expect(at('bar', 0.5)).toBe(0); expect(at('bar', 2.5)).toBe(1); expect(at('bar', 4.5)).toBe(2); expect(at('bar', 6.5)).toBe(0);
    expect(at('2bars', 4.5)).toBe(1);
    expect(at('kick', 3.5)).toBe(0); // 3 counted kicks (1, 2, 3; 2.1 is inside the gap) -> 3 % 3
    expect(at('kick', 2.5)).toBe(2);
    expect(at('bar', 4.5, 0)).toBe(0); // no alternates
  });
  it('is deterministic for any evaluation order', () => {
    const p = presetReaction('heavy');
    const times = [3.3, 0.1, 2.05, 1.01, 2.05];
    const first = times.map((t) => reactionAt(p, analysis, tempo, 1, t));
    const again = [...times].reverse().map((t) => reactionAt(p, analysis, tempo, 1, t)).reverse();
    expect(again).toEqual(first);
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `mapping.ts` and `evaluate.ts`** exactly as specified above. In `reactionAt`, build `signalFn` once per mapping per call (cheap); skip mappings whose function is null.
- [ ] **Step 4: Run tests + tsc.** If the text-swap kick expectations disagree with the greedy rule above, fix the implementation, not the rule (kicks at 1, 2, 3 count; 2.1 is within 0.4 s of 2).
- [ ] **Step 5: Commit** `feat: mapping evaluation and reaction evaluator`.

---

### Task 5: Apply modulation in frameState, renderer and scene; wire analysis through

**Files:**
- Modify: `app/src/engine/frameState.ts`, `app/src/renderer/renderFrame.ts`, `app/src/renderer/scene.ts`, `app/src/ui/preview/Preview.tsx`, `app/src/ui/preview/TransportBar.tsx`, `app/src/export/exportProject.ts` (and `exportPanel`/callers only if the analysis must be passed in; prefer reading `useStore.getState().analysis` at the same place the export reads fresh state)
- Test: `app/tests/reactionFrame.test.ts`; existing `frameState.test.ts` must pass unchanged.

**Interfaces:**
- Consumes: `reactionAt`, `Modulation`, `usableAlternates`.
- Produces: `frameState(t, project, ratio, trackDuration, analysis: AnalysisResult | null = null)`; `FrameState` gains `flash: number; zoom: number; waveGain: number; textSwapIndex: number`. `darken = clamp(base + deltas.darken, 0, 1)`; `textScale = clamp(base + deltas.textScale, 0.5, 2)`; `flash = deltas.flash`; `zoom = deltas.zoom`; `waveGain = clamp(1 + deltas.waveGain, 0.5, 2)`.

- [ ] **Step 1: Write the failing test** `app/tests/reactionFrame.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { frameState } from '../src/engine/frameState';
import { defaultProject } from '../src/model/types';
import { renderFrame } from '../src/renderer/renderFrame';
import { buildLayoutCommands } from '../src/renderer/scene';
import type { AnalysisResult } from '../src/analysis/types';

const analysis = {
  hits: { kick: [{ t: 10, strength: 1 }], snare: [], hat: [] },
  energy: { rate: 10, t0: 0, low: new Float32Array(2000), mid: new Float32Array(2000), high: new Float32Array(2000) },
} as unknown as AnalysisResult;
const project = { ...defaultProject, tempo: { bpm: 120, offset: 0 }, clip: { start: 0, length: 'full' as const } };

describe('frameState with reactions', () => {
  it('equals the static values when no analysis is given', () => {
    const fs = frameState(10, project, '9:16', 100);
    expect(fs.flash).toBe(0); expect(fs.zoom).toBe(0); expect(fs.waveGain).toBe(1); expect(fs.textSwapIndex).toBe(0);
    expect(fs.darken).toBe(project.dials.darken);
  });
  it('a kick makes zoom and flash positive that frame and not long after', () => {
    const p = { ...project, reaction: { preset: 'punchy' as const, textSwap: 'off' as const, mappings: defaultProject.reaction.mappings } };
    const on = frameState(10, p, '9:16', 100, analysis);
    const off = frameState(12, p, '9:16', 100, analysis);
    expect(on.zoom).toBeGreaterThan(off.zoom);
  });
  it('is deterministic', () => {
    expect(frameState(10.02, project, '9:16', 100, analysis)).toEqual(frameState(10.02, project, '9:16', 100, analysis));
  });
});

describe('scene', () => {
  it('swaps the title for an alternate line and scales waveform columns', () => {
    const p = { ...project, textAlternates: ['SECOND LINE', ''] };
    const fs = { ...frameState(0, p, '9:16', 100), textSwapIndex: 1, waveGain: 2 };
    const cols = new Float32Array(120).fill(0.3);
    const withSwap = JSON.stringify(buildLayoutCommands(p, '9:16', 540, 960, fs, cols));
    const plain = JSON.stringify(buildLayoutCommands(p, '9:16', 540, 960, { ...fs, textSwapIndex: 0, waveGain: 1 }, cols));
    expect(withSwap).not.toBe(plain);
    expect(withSwap).toContain('SECOND LINE');
  });
});

describe('renderFrame', () => {
  function recorder() {
    const calls: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => { calls.push(`${k}:${a.join(',')}`); }),
      set: (t, k: string, v) => { t[k] = v; if (k === 'fillStyle' || k === 'globalAlpha') calls.push(`${k}=${v}`); return true; },
    });
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
  }
  const layer = { source: {} as CanvasImageSource, width: 100, height: 100, alpha: 1 };
  it('zoom scales the destination rect of the background about the centre', () => {
    const { ctx, calls } = recorder();
    const fs = { ...frameState(0, project, '9:16', 100), zoom: 0.1 };
    renderFrame(ctx, 200, 400, fs, [layer], []);
    const draw = calls.find((c) => c.startsWith('drawImage'))!.split(':')[1].split(',').map(Number);
    expect(draw[5]).toBeCloseTo(-10, 6); expect(draw[7]).toBeCloseTo(220, 6); // dx, dw
  });
  it('flash draws a white rect only when flash > 0', () => {
    const a = recorder(); renderFrame(a.ctx, 200, 400, { ...frameState(0, project, '9:16', 100), flash: 0 }, [], []);
    const b = recorder(); renderFrame(b.ctx, 200, 400, { ...frameState(0, project, '9:16', 100), flash: 0.5 }, [], []);
    expect(a.calls.filter((c) => c === 'fillStyle=#ffffff')).toHaveLength(0);
    expect(b.calls.filter((c) => c === 'fillStyle=#ffffff').length).toBeGreaterThan(0);
  });
});
```
(If the layout draws white text so that `fillStyle=#ffffff` is also produced in the no-flash case, `renderFrame` is called with an empty command list in these tests, so only the flash can produce it.)

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
  - `frameState`: add the fifth parameter; compute `const mod = reactionAt(project.reaction, analysis, project.tempo, usableAlternates(project).length, t)`; add the fields as defined above. Keep the existing return fields.
  - `renderFrame`: for each layer compute `dw = width * (1 + fs.zoom)`, `dh = height * (1 + fs.zoom)`, `dx = -(dw - width) / 2`, `dy = -(dh - height) / 2`; `drawImage(l.source, r.sx, r.sy, r.sw, r.sh, dx, dy, dw, dh)`. After the layers, if `fs.flash > 0` draw `fillRect` with `fillStyle = '#ffffff'` and `globalAlpha = min(1, fs.flash)`; then the existing darken overlay; then the layout commands. Update the draw-order comment.
  - `scene.ts`: `const alts = usableAlternates(project)`; `const text = fs.textSwapIndex > 0 && alts[fs.textSwapIndex - 1] ? { ...project.text, title: alts[fs.textSwapIndex - 1] } : project.text`; `const cols = fs.waveGain === 1 ? columns : columns.map((c) => Math.min(1, c * fs.waveGain))`; use both in the layout input.
  - `Preview.tsx`: `analysis` from `useStore.getState()` in the loop; pass as 5th arg. `TransportBar.tsx` (line ~24): same. `exportProject.ts`: read `analysis` from the same fresh store state the export already reads (`useStore.getState()`), capture it once before the frame loop (so the whole export uses one analysis), and pass it as the 5th arg.
- [ ] **Step 4: Run the new tests, full suite, `npx tsc --noEmit`, `npm run build`.** Layout snapshots must not change.
- [ ] **Step 5: Commit** `feat: apply reactions in frame state, renderer and scene`.

---

### Task 6: Direct tab UI and alternate text lines

**Files:**
- Modify: `app/src/ui/panels/DirectPanel.tsx`, `app/src/ui/panels/TextPanel.tsx`, `app/src/ui/panels/panels.css`
- Create: `app/src/ui/panels/direct/DialCard.tsx`, `app/src/ui/panels/direct/labels.ts`
- Test: `app/tests/directLabels.test.ts` (pure parts only); behaviour verified in the browser by the controller.

**Interfaces:**
- Consumes: `useStore` (`project`, `analysis`, `updateProject`), edit helpers (Task 1), `reactionAt`, `DIAL_SCALE`, `transport.time()`, `RailSlider`, `SegBar`, `formatTime` etc. Read `ui/controls/SegBar.tsx`, `ui/panels/TempoPanel.tsx` (how Re-analyze confirms) and `ui/panels/LayoutPanel.tsx` before writing, and match their markup/CSS classes.
- Produces (`labels.ts`): `DIALS: { id: DialId; label: string }[]` in order Overlay darkness, Flash, Zoom punch, Text scale, Waveform response; `SOURCES: { id: SignalSource; label: string }[]` (Kick, Snare, Hat, Low energy, Mid energy, High energy, Beat phase, Bar phase); `PRESETS` (Off, Subtle, Punchy, Heavy); `CURVES` (Linear, Ease, Exponential); `TEXT_SWAP_MODES` (Off, Every bar, Every 2 bars, Each kick).

Behaviour (from the spec):
1. Top of the tab: preset segmented bar (Off, Subtle, Punchy, Heavy). When `reaction.preset === 'custom'` no segment is pressed and a small "Custom" label shows. Picking a preset while `preset === 'custom'` asks for confirmation first (same mechanism as Re-analyze in TempoPanel), then `updateProject(p => ({...p, reaction: setPreset(p.reaction, id)}))`.
2. One card per dial in `DIALS`. Each card has a live meter; one row per mapping on that dial; a card with no mappings shows one row whose source is Off.
3. A row: source `<select>` (first option Off; choosing Off on an existing row removes it; choosing a source on the empty row calls `addMapping(reaction, dial, source)`), Amount RailSlider 0..1 step 0.05, Release RailSlider 0..1 step 0.01 (format as seconds), an Advanced fold-out (Curve select, Attack RailSlider 0..1 step 0.01, Threshold RailSlider 0..0.95 step 0.05, Invert chip), and a remove button on rows beyond the first or when it has a mapping. `+ Add source` appends `addMapping(reaction, dial)` and is shown when the card has at least one mapping.
4. The Overlay darkness card header shows `base {darken}` (the static value from the Style/Background tab: `project.dials.darken` formatted to 2 decimals) next to the meter.
5. Meters: one `requestAnimationFrame` loop in `DirectPanel` calls `reactionAt(project.reaction, analysis, project.tempo, usableAlternates(project).length, transport.time())` once per frame and sets each meter fill width via refs to `min(1, delta / DIAL_SCALE[dial])` as a percentage. No React state per frame.
6. Text swap card (after the dial cards): `SegBar` over `TEXT_SWAP_MODES`, written with `setTextSwap`. Shown only when `usableAlternates(project).length >= 1`; otherwise a one-line hint: "Add an alternate line in the Text tab to use Text swap."
7. When `analysis` is null: the whole tab content is rendered disabled (wrap in a `<fieldset disabled>` styled like the other panels, or use `aria-disabled` plus `pointer-events: none` and reduced opacity if a fieldset conflicts with existing CSS) with the note "Load a track and run analysis to enable reactions."
8. `TextPanel.tsx`: below the existing fields add a group "Alternate lines" with two text inputs ("Alternate line 1", "Alternate line 2") writing `textAlternates` as a 2-element array, and a short helper "Used by Text swap on the Direct tab."

- [ ] **Step 1: Write the failing test** `app/tests/directLabels.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { CURVES, DIALS, PRESETS, SOURCES, TEXT_SWAP_MODES } from '../src/ui/panels/direct/labels';
import { presetReaction } from '../src/model/reactionPresets';

describe('direct labels', () => {
  it('cover every dial, source, preset, curve and swap mode', () => {
    expect(DIALS.map((d) => d.id)).toEqual(['darken', 'flash', 'zoom', 'textScale', 'waveGain']);
    expect(SOURCES.map((s) => s.id)).toEqual(['kick', 'snare', 'hat', 'low', 'mid', 'high', 'beatPhase', 'barPhase']);
    expect(PRESETS.map((p) => p.id)).toEqual(['off', 'subtle', 'punchy', 'heavy']);
    expect(CURVES.map((c) => c.id)).toEqual(['linear', 'ease', 'exp']);
    expect(TEXT_SWAP_MODES.map((m) => m.id)).toEqual(['off', 'bar', '2bars', 'kick']);
  });
  it('every preset mapping uses a known dial and source', () => {
    const dials = new Set(DIALS.map((d) => d.id)), sources = new Set(SOURCES.map((s) => s.id));
    for (const p of ['subtle', 'punchy', 'heavy'] as const) for (const m of presetReaction(p).mappings) {
      expect(dials.has(m.dial)).toBe(true); expect(sources.has(m.source)).toBe(true);
    }
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `labels.ts`, `DialCard.tsx`, `DirectPanel.tsx`, `TextPanel.tsx` changes and CSS** per the behaviour list. Keep `DialCard` props small: `{ dial, label, base?: string, rows: Mapping[], onAdd, onEdit, onRemove, meterRef }`.
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, `npm run build`, the ASCII byte scan.** Then open `http://127.0.0.1:5173/` (start with `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` if not running; clear `node_modules/.vite` first if the page is blank) and check: with no audio the Direct tab shows the disabled note; after loading any audio and analysis finishing the cards are enabled and Subtle is selected; changing a slider flips the preset bar to Custom; picking a preset over Custom asks to confirm; the meters move during playback. Use a synthetic WAV if no track is at hand (generate with JS and set it on the file input via `DataTransfer`).
- [ ] **Step 5: Commit** `feat: Direct tab with reaction presets and dial cards`.

---

### Task 7: Docs, checklist and final verification

**Files:**
- Modify: `Docs/superpowers/specs/2026-10-05-phase-3a-reactivity-design.md`, `Docs/manual-test-checklist.md`

- [ ] **Step 1: Update the spec** with a "Deviations and follow-ups" section at the end recording: Waveform response scales gain only (thickness deferred); Text scale does not nudge position (layouts use three fixed positions; nudge deferred); band energy is stored at the analysis frame rate (about 86 values per second) with an explicit `t0`, not 100 Hz; mappings need analysis, only the phase sources need a tempo (hits and energy work without one); Text swap replaces the track title with the alternate lines; the draw order is background -> flash -> darken -> layout. Add anything else the implementers actually changed.
- [ ] **Step 2: Add a Phase 3a section to `Docs/manual-test-checklist.md`:** on both reference tracks with Punchy: zoom punch lands on kick ticks; Off removes all motion; Subtle is gentle, Heavy is strong but does not strobe; editing a card shows Custom and keeps the edit; Text swap with two alternate lines steps every bar; the exported MP4 matches the preview (watch a punchy section both ways); record export time for a 60 s clip with Heavy at 30 and 60 fps against the earlier 0.21x / 0.45x numbers.
- [ ] **Step 3: Run `npx tsc --noEmit`, `npx vitest run`, `npm run build`, the ASCII scan; commit** `docs: phase 3a deviations and manual checklist`.
