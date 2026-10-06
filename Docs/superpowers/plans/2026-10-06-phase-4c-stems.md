# Phase 4c: Stems Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Load any subset of Drums, Bass, Vocals and Other stems; detect tempo, beat grid and drum hits on the drums stem when present; add per-stem level curves as reaction sources; show a waveform lane per stem on the timeline; let the video waveform follow a chosen stem; save and reopen stems as file references.

**Architecture:** Pure helpers first (`model/stems.ts`, `analysis/level.ts`, new signal sources, loader fields), then the analysis path (`analyze` gains optional stems; worker protocol, client and controller pass them), then the store and Audio-tab group, then timeline/Style/Direct UI, then save/open/relink. Stems feed analysis, reactions and the waveform only; the exported audio always comes from the mix. Spec: `Docs/superpowers/specs/2026-10-06-phase-4c-stems-design.md`.

**Tech Stack:** Vite 5, React, TypeScript (strict, noUnusedLocals), zustand, vitest 2 (test environment is `node`: no DOM, no AudioContext; use fakes and synthetic Float32Arrays).

## Global Constraints

- Work in `D:\ClaudeCoWork\MusicVideoTool 2\app`. Windows + Git Bash; source files use CRLF line endings (match the file you edit; new files CRLF).
- Node is v20.10: do not upgrade Vite, Vitest, TypeScript or the React plugin. No new dependencies.
- The exported video's audio always comes from the final mix. Stems must never reach `encodeClip`'s audio path.
- With no stems loaded the app behaves exactly as before; the existing 679 tests and layout snapshots stay green (fixtures that build an `AnalysisResult` or `Project` literal are updated by spreading defaults, not by weakening assertions).
- Project files are untrusted input: every new field is validated, capped and defaulted by the loader (`sanitizeProject`, `fileRefs`); the compile-time exhaustiveness guards in `project/enums.ts` must be extended and keep passing.
- All browser storage / picker / decode failures are non-fatal: a stem that cannot be decoded gives a notice and is not loaded.
- Source files are ASCII only (use `\u` escapes in JSX text). Verify with a python byte scan; `grep -P` does not work in this shell. Do not run `tsc -b`; use `npx tsc --noEmit`.
- Never copy, commit or upload anything from `Docs/Sample Tracks/` (the real Drums/Bass stems there may be used by the local dev script only, never committed).
- Commit messages end with the trailer line exactly: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Commit your own work; do not leave anything staged.
- UI reuses `app/src/ui/controls/`, `.seg`, `.chips`/`.chip`, `.btn`, `.kv`, `.field` and existing CSS tokens; no new colours.

## File Structure

| File | Responsibility |
| --- | --- |
| `app/src/model/stems.ts` (create) | `StemId`, `STEM_IDS`, `stemLengthStatus`, labels |
| `app/src/model/types.ts` (modify) | new `SignalSource` members, `Project.waveformSource` |
| `app/src/analysis/level.ts` (create) | `LevelCurve`, `buildLevel` |
| `app/src/analysis/types.ts` (modify) | `tempoSource`, `stemLevels`, `stemNotes` on `AnalysisResult` |
| `app/src/analysis/analyze.ts`, `protocol.ts`, `worker.ts`, `client.ts`, `controller.ts` (modify) | stems through the analysis path |
| `app/src/reaction/signals.ts` (modify) | stem level sources |
| `app/src/project/enums.ts`, `load.ts`, `schema.ts`, `session.ts`, `files.ts`, `refs.ts` (modify) | save/open/relink of stems, `waveformSource` |
| `app/src/state/store.ts` (modify) | `stems`, `setStem`, `clearStems`, dirty baseline |
| `app/src/project/ingest.ts` (modify) | `ingestStem` |
| `app/src/audio/waveSource.ts` (create) | `peaksForWaveform` |
| `app/src/ui/panels/AudioPanel.tsx`, `StylePanel.tsx`, `TempoPanel.tsx`, `direct/*`, `ui/timeline/Timeline.tsx`, `ui/RelinkPanel.tsx`, `ui/relinkModel.ts` (modify) | UI |

---

### Task 1: Stem model, level curves, new sources and loader fields (pure)

**Files:**
- Create: `app/src/model/stems.ts`, `app/src/analysis/level.ts`
- Modify: `app/src/model/types.ts`, `app/src/analysis/types.ts`, `app/src/reaction/signals.ts`, `app/src/project/enums.ts`, `app/src/project/load.ts`
- Test: `app/tests/stems.test.ts`

**Interfaces:**
- Produces (`model/stems.ts`):
```ts
export type StemId = 'drums' | 'bass' | 'vocals' | 'other';
export const STEM_IDS: readonly StemId[] = ['drums', 'bass', 'vocals', 'other'];
export const STEM_LABELS: Record<StemId, string>; // Drums, Bass, Vocals, Other
export type StemLength = { kind: 'match' } | { kind: 'shorter' | 'longer'; diffSec: number };
export function stemLengthStatus(mixDuration: number, stemDuration: number): StemLength; // |diff| <= 0.1 s is a match
export function stemLengthWarning(id: StemId, mixDuration: number, stemDuration: number): string | null; // e.g. "Bass is 3:12 but the mix is 3:14." null on match (use model/format formatTime)
```
- Produces (`analysis/level.ts`): `export interface LevelCurve { rate: number; t0: number; values: Float32Array }`; `export function buildLevel(samples: Float32Array, sampleRate: number): LevelCurve` - hop = round(sampleRate * 0.02) (about 50 values per second), window = round(sampleRate * 0.05); per hop i the RMS of `samples[i*hop .. i*hop+window)`; convert to dB (`20*log10(rms + 1e-6)`); `lo`/`hi` = 10th/95th percentile of the dB values; if `hi - lo < 3` dB return all zeros (silent or constant stem); else normalise to 0..1 and apply a centred moving average of about 80 ms (at least 1 frame); `rate = sampleRate / hop`, `t0 = (window / 2) / sampleRate`; input shorter than one window returns `{ rate, t0, values: new Float32Array(0) }`; deterministic.
- `SignalSource` gains `'drumsLevel' | 'bassLevel' | 'vocalsLevel' | 'otherLevel'`; `Project` gains `waveformSource: 'mix' | StemId` (default `'mix'` in `defaultProject`). `types.ts` imports `StemId` as a type from `./stems`.
- `AnalysisResult` (analysis/types.ts) gains `tempoSource: 'mix' | 'drums'`, `stemLevels: Partial<Record<StemId, LevelCurve>>`, `stemNotes: string[]`; update fixtures that build an `AnalysisResult` literal (tests/analysisController.test.ts and others reported by tsc) by adding `tempoSource: 'mix', stemLevels: {}, stemNotes: []`; `analyze()` fills them in Task 2 (until then set `tempoSource: 'mix', stemLevels: {}, stemNotes: []` in its return so the project compiles).
- `signalFn` (reaction/signals.ts): for the four level sources return `(t) => curveAt(curve.values, curve.rate, curve.t0, t)` when `a.stemLevels[stem]` exists and has values, otherwise `null`; export `STEM_OF_SOURCE: Record<'drumsLevel' | 'bassLevel' | 'vocalsLevel' | 'otherLevel', StemId>`.
- `project/enums.ts`: add the four ids to the signal-source list, a `STEM_ID_LIST` and `WAVEFORM_SOURCES` (`'mix'` plus the stem ids), all covered by the existing exhaustiveness guards; `load.ts` `sanitizeProject` validates `waveformSource` (default `'mix'`).

- [ ] **Step 1: Write the failing test** `app/tests/stems.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { STEM_IDS, stemLengthStatus, stemLengthWarning } from '../src/model/stems';
import { buildLevel } from '../src/analysis/level';
import { signalFn, STEM_OF_SOURCE } from '../src/reaction/signals';
import { defaultProject } from '../src/model/types';
import { sanitizeProject } from '../src/project/load';
import type { AnalysisResult } from '../src/analysis/types';

describe('stem length', () => {
  it('within 0.1 s is a match, otherwise shorter or longer with the difference', () => {
    expect(stemLengthStatus(180, 180.05)).toEqual({ kind: 'match' });
    expect(stemLengthStatus(180, 179.95)).toEqual({ kind: 'match' });
    expect(stemLengthStatus(180, 170)).toMatchObject({ kind: 'shorter' });
    expect((stemLengthStatus(180, 170) as { diffSec: number }).diffSec).toBeCloseTo(10, 6);
    expect(stemLengthStatus(180, 190)).toMatchObject({ kind: 'longer' });
  });
  it('warning names the stem and both lengths, null on a match', () => {
    expect(stemLengthWarning('bass', 194, 192)).toMatch(/Bass is 3:12 but the mix is 3:14/);
    expect(stemLengthWarning('bass', 194, 194)).toBeNull();
  });
  it('stem ids', () => expect([...STEM_IDS]).toEqual(['drums', 'bass', 'vocals', 'other']));
});

describe('buildLevel', () => {
  const sr = 22050;
  const tone = (seconds: number, amp: (t: number) => number) => {
    const out = new Float32Array(Math.floor(seconds * sr));
    for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * 220 * i) / sr) * amp(i / sr);
    return out;
  };
  it('is high where the stem is loud and low where it is quiet', () => {
    const lv = buildLevel(tone(20, (t) => (t < 10 ? 0.05 : 0.8)), sr);
    const at = (t: number) => lv.values[Math.round((t - lv.t0) * lv.rate)];
    expect(at(15)).toBeGreaterThan(0.8);
    expect(at(5)).toBeLessThan(0.2);
    for (const v of lv.values) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
  it('silence and constant tone give zeros', () => {
    expect(Math.max(...buildLevel(new Float32Array(sr * 5), sr).values)).toBe(0);
    expect(Math.max(...buildLevel(tone(5, () => 0.3), sr).values)).toBe(0);
  });
  it('rate and t0 follow the hop and window; very short input has no values and does not throw', () => {
    const lv = buildLevel(tone(2, () => 0.5), sr);
    expect(lv.rate).toBeCloseTo(sr / Math.round(sr * 0.02), 6);
    expect(lv.t0).toBeCloseTo(Math.round(sr * 0.05) / 2 / sr, 9);
    expect(buildLevel(new Float32Array(100), sr).values.length).toBe(0);
  });
  it('is deterministic', () => {
    const x = tone(8, (t) => 0.1 + 0.5 * Math.abs(Math.sin(t)));
    expect(buildLevel(x, sr)).toEqual(buildLevel(x, sr));
  });
});

describe('stem sources', () => {
  const analysis = (stemLevels: AnalysisResult['stemLevels']) => ({ hits: { kick: [], snare: [], hat: [] }, energy: { rate: 10, t0: 0, low: new Float32Array(1), mid: new Float32Array(1), high: new Float32Array(1) }, stemLevels }) as unknown as AnalysisResult;
  it('maps each level source to its stem', () => {
    expect(STEM_OF_SOURCE).toEqual({ drumsLevel: 'drums', bassLevel: 'bass', vocalsLevel: 'vocals', otherLevel: 'other' });
  });
  it('reads the curve when present and is null otherwise', () => {
    const a = analysis({ bass: { rate: 10, t0: 0, values: Float32Array.from([0, 1]) } });
    expect(signalFn('bassLevel', a, null)!(0.1)).toBeCloseTo(1, 6);
    expect(signalFn('vocalsLevel', a, null)).toBeNull();
    expect(signalFn('drumsLevel', analysis({ drums: { rate: 10, t0: 0, values: new Float32Array(0) } }), null)).toBeNull();
  });
});

describe('waveformSource in the loader', () => {
  it('defaults to mix and validates', () => {
    expect(defaultProject.waveformSource).toBe('mix');
    expect(sanitizeProject({ waveformSource: 'bass' }, new Set()).waveformSource).toBe('bass');
    expect(sanitizeProject({ waveformSource: 'guitar' }, new Set()).waveformSource).toBe('mix');
    expect(sanitizeProject({ waveformSource: 7 }, new Set()).waveformSource).toBe('mix');
  });
  it('accepts the new reaction sources', () => {
    const m = { id: 'm1', dial: 'zoom', source: 'bassLevel', amount: 0.5, curve: 'linear', attack: 0, release: 0.2, threshold: 0, invert: false };
    const p = sanitizeProject({ reaction: { preset: 'custom', textSwap: 'off', mappings: [m] } }, new Set());
    expect(p.reaction.mappings[0].source).toBe('bassLevel');
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the files above. `formatTime` (model/format) pads minutes ("03:12"); the warning text must read "3:12" (unpadded m:ss: write a tiny local helper). Keep `buildLevel` allocation-light (one pass computing RMS with a running sum is fine).
- [ ] **Step 4: Run the new test, `npx tsc --noEmit` (fix fixtures), the full suite and `npm run build`.**
- [ ] **Step 5: Commit** `feat: stem model, level curves, stem reaction sources and waveform source field`.

---

### Task 2: Analysis with stems

**Files:**
- Modify: `app/src/analysis/analyze.ts`, `protocol.ts`, `worker.ts`, `client.ts`, `controller.ts`, `app/src/state/store.ts` (only the `AnalysisStatus` stage union)
- Test: `app/tests/analysisStems.test.ts` (extend `tests/analysisController.test.ts` for the controller change)

**Interfaces:**
- Produces:
```ts
export interface StemInput { id: StemId; samples: Float32Array; sampleRate: number }
export function analyze(samples: Float32Array, sampleRate: number, onProgress?: (p: AnalysisProgress) => void, stems?: StemInput[]): AnalysisResult;
// AnalysisProgress['stage'] gains 'stems'. WorkerRequest gains `stems?: StemInput[]`.
export function startAnalysis(buffer: AudioBuffer, onProgress: (p: AnalysisProgress) => void, timeoutMs?: number, stems?: Partial<Record<StemId, AudioBuffer>>): AnalysisJob;
```
Behaviour of `analyze` with stems:
1. The mix spectrum is always computed (energy and sections use the mix).
2. A drums stem is *usable* when its duration >= `MIN_SECONDS`, its peak >= 1e-4 and `estimateTempo` on its spectrum gives a result (`confidence > 0 || alternatives.length > 0`). When usable: `est` = the drums-stem estimate, `hits = pickHits(drumsSpectrum)`, `tempoSource = 'drums'`. Otherwise: tempo and hits from the mix as today, `tempoSource = 'mix'`, and if a drums stem WAS supplied push a note to `stemNotes` (for example `'The drums stem could not be used (silent or too short); using the mix.'`).
3. `detectSections(mixSpectrum, { bpm, offset } from the chosen estimate, mixDuration)`.
4. For every supplied stem (including drums) `stemLevels[id] = buildLevel(stem.samples, stem.sampleRate)`; a throw for one stem skips it with a note.
5. `onProgress` emits `{ stage: 'stems', fraction }` while reading stems (before the tempo stage), fractions 0..1 across the stems.
6. Without `stems` the result is identical to today plus `tempoSource: 'mix', stemLevels: {}, stemNotes: []`.
- `client.startAnalysis`: `prepareMono` each supplied stem buffer to the same `ANALYSIS_RATE` and send them as `stems` (transfer their `ArrayBuffer`s with the mix's); the timeout stays 180 s.
- `controller.runAnalysis(audio, opts)`: reads `useStore.getState().stems` (a `Partial<Record<StemId, { buffer: AudioBuffer }>>` that Task 3 adds to the store; until then pass `undefined`) and passes the buffers; on success, if `result.stemNotes.length` set a warning notice with the first note; the tempo rules (`replaceTempo || !tempoUserEdited`) stay unchanged. For this task add the store field `stems: {}` as an empty placeholder typed `Partial<Record<StemId, { buffer: AudioBuffer }>>` only if needed to compile; Task 3 owns the real state.

- [ ] **Step 1: Write the failing test** `app/tests/analysisStems.test.ts` using `tests/helpers/synth.ts` (read it for the real option names; `drumPattern` produces a drum track; `bassline` option exists): 
  - `analyze(mix, sr)` with no stems: `tempoSource 'mix'`, `stemLevels` equals `{}`, `stemNotes` equals `[]`.
  - Mix = drums + bassline at 140 BPM offset 0.21; drums stem = the same drums without bass: `analyze(mix, sr, undefined, [{ id: 'drums', samples: drums, sampleRate: sr }])` gives `tempoSource 'drums'`, `detected.bpm` within 0.5 of 140, offset within 0.03 s of 0.21 (mod bar), kick recall >= 0.9 against the true kick times, and `stemLevels.drums` defined with 0..1 values.
  - A silent drums stem: `tempoSource 'mix'`, `stemNotes` has one entry mentioning the drums stem, and `stemLevels.drums` is present or absent without throwing (assert only no throw and the note).
  - A bass stem alone: `tempoSource 'mix'` and `stemLevels.bass` defined, `stemLevels.drums` undefined.
  - Progress: the callbacks include a `'stems'` stage when stems are supplied and none otherwise.
  Also extend `tests/analysisController.test.ts` for the controller passing stem buffers to `startAnalysis` (follow that file's mocking style) and a notice when `stemNotes` is non-empty.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** Keep the public `analyze` signature backwards compatible (the 4th parameter is optional). No new dependencies. Update the worker to pass `stems` through and to `postMessage` the result as before (`Float32Array`s inside the result are structured-cloned).
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, the full suite, `npm run build`. If the local sample stems exist you may run `npm run analyze:samples` to see the mix-vs-drums-stem tempo (do not commit anything from `Docs/Sample Tracks/`), and report the numbers.**
- [ ] **Step 5: Commit** `feat: analyse with stems (drums stem tempo and hits, stem level curves)`.

---

### Task 3: Store, loading stems in the Audio tab, re-analysis

**Files:**
- Modify: `app/src/state/store.ts`, `app/src/project/ingest.ts`, `app/src/ui/panels/AudioPanel.tsx`, `app/src/ui/panels/TempoPanel.tsx`, `app/src/ui/panels/panels.css`
- Test: `app/tests/store.test.ts` (extend), `app/tests/projectIngest.test.ts` (extend for pure parts)

**Interfaces:**
- Store gains: `StemState = { id: StemId; fileName: string; duration: number; sampleRate: number; buffer: AudioBuffer; peaks: Peaks; file: File; handle?: FileSystemFileHandle }`, `stems: Partial<Record<StemId, StemState>>`, `setStem(id, s: StemState | null)`, `clearStems()`, `showStemLanes: boolean` + `setShowStemLanes(v)` (default true, not saved). `applyLoaded` gains an optional `stems` argument (default `{}`) and sets the stems baseline; dirty is `project !== cleanProject || projectName !== cleanName || media !== cleanMedia || stems !== cleanStems` (add `cleanStems`, set in `applyLoaded` and `markClean`; `setStem`/`clearStems` always create a new `stems` object). Replacing the mix does NOT clear stems (they stay with a length warning); `applyLoaded` replaces them.
- `ingest.ts`: `ingestStem(id: StemId, file: File, handle?: FileSystemFileHandle): Promise<StemState | null>` - decode with the same helper as the track (`decodeAudioFile(file, transport.ctx)`), build the state, `setStem`, show `stemLengthWarning(...)` as a warning notice when there is a mix and the length does not match, then re-run analysis with `runAnalysis(audio)` (no `replaceTempo`; a user-edited tempo is kept); a decode failure shows `Couldn't read "<name>" as the <Stem> stem.` and returns `null`. `removeStem(id)` = `setStem(id, null)` + re-run analysis when a track is loaded. When no track is loaded stems can still be loaded (analysis runs when the track arrives: `ingestTrack`'s normal analysis call already reads `stems` from the store through the controller).
- AudioPanel: a **Stems** group under the final-mix group: four rows (Drums, Bass, Vocals, Other). Each row: label, status line (file name, length, `matches the mix` or the warning text in the same style as other warnings, or `not loaded`), **Choose** (use `pickAudio()` with the hidden-input fallback exactly like the mix; also accept a drop onto the row via `fileFromDrop`), and **Remove** when loaded; a **Clear stems** ghost button when any is loaded. Controls disabled while exporting.
- TempoPanel: show the source next to the confidence: `analysis.tempoSource === 'drums' ? 'from drums stem' : 'from the mix'` (small `.kv` text). 

- [ ] **Step 1: Read** `store.ts`, `ingest.ts`, `AudioPanel.tsx`, `TempoPanel.tsx`, `projectIngest.test.ts`, `store.test.ts` before editing.
- [ ] **Step 2: Write failing tests:** store: `setStem` stores and replaces, `clearStems`, `stems` identity changes make `dirty` true and `markClean` / `applyLoaded` reset it, `applyLoaded` replaces stems (default `{}`), replacing the mix via `beginNewTrack` keeps stems; ingest: the pure decision pieces you factor out (for example `stemStatusText(id, mixDuration, stemState | undefined)` returning the row's status line; unit-test it for not loaded / matches / shorter / longer / no mix).
- [ ] **Step 3: Run, expect FAIL; implement.**
- [ ] **Step 4: Run** `npx tsc --noEmit`, the full suite, `npm run build`. Browser check (dev server at `http://127.0.0.1:5173/`; if blank or down: stop the process on port 5173, delete `app/node_modules/.vite`, run `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` in the background from `D:\ClaudeCoWork\MusicVideoTool 2\app` and wait about 10 s): load a synthetic 60 s 140 BPM WAV and synthetic stem WAVs (generate in page JS: a drums-only track with kicks, a bass sine; set on each row's hidden file input via `DataTransfer` + `change`; if rows have no input, use the Choose fallback input) and check: rows show file name and length; a stem of a different length shows the warning; analysis re-runs after adding the drums stem and the Tempo panel says `from drums stem`; Remove returns to `from the mix`; Clear stems works; the dirty dot lights on stem changes. Report what you saw. No debugging hooks left in the code.
- [ ] **Step 5: Commit** `feat: load stems in the Audio tab with length warnings and re-analysis`.

---

### Task 4: Timeline stem lanes, waveform source, stem sources in the Direct tab

**Files:**
- Create: `app/src/audio/waveSource.ts`
- Modify: `app/src/ui/timeline/Timeline.tsx`, `app/src/ui/panels/StylePanel.tsx`, `app/src/ui/preview/Preview.tsx`, `app/src/export/exportProject.ts`, `app/src/ui/panels/direct/labels.ts`, `app/src/ui/panels/direct/DialCard.tsx`, `app/src/ui/panels/DirectPanel.tsx`, `app/src/ui/panels/panels.css`, `app/src/ui/timeline/timeline.css` (only if needed)
- Test: `app/tests/waveSource.test.ts`, extend `app/tests/directLabels.test.ts`

**Interfaces:**
- Produces (`audio/waveSource.ts`): `peaksForWaveform(source: 'mix' | StemId, mixPeaks: Peaks, stems: Partial<Record<StemId, { peaks: Peaks }>>): Peaks` - returns the stem's peaks when `source` is a loaded stem, otherwise the mix peaks (fallback).
- Preview and export compute the clip waveform columns from `peaksForWaveform(project.waveformSource, audio.peaks, stems)`; the Preview cache key includes the chosen source and the stem's peaks identity; the export reads `stems` from the store state it already reads. The mix lane, the exported audio and everything else are unchanged.
- Style tab: a **Waveform source** `.seg` group (Mix, then Drums, Bass, Vocals, Other for loaded stems only) in the existing Waveform height group area or a new small group; writes `project.waveformSource`; when the saved source's stem is not loaded the control shows Mix as the effective choice.
- Timeline: a **STEMS** group under the drum lanes: one thin waveform lane per loaded stem (labels Drums, Bass, Vocals, Other) drawn like the MIX lane (use `clipPeaks` on that stem's peaks with the current viewport; same canvas approach and viz tokens, read-only), plus the clip overlay alignment unchanged; a small **Stems** chip in the header (or lane label) toggles `showStemLanes`; nothing renders when no stems are loaded.
- Direct tab: `SOURCES` gains the four level sources (`Drums level`, `Bass level`, `Vocals level`, `Other level`); the source `<select>` in a dial card lists a level source only when its stem is loaded (or when the row already uses it); a row whose source is a stem level that is not loaded shows `no stem loaded` in `.kv` style and contributes 0 (the engine already returns null). `labels.test.ts` expectations update to the new list and the exhaustiveness checks stay green.

- [ ] **Step 1: Write the failing tests:** `waveSource.test.ts` (mix; a loaded stem; an unloaded stem falls back to the mix; returns the same object identity as the input peaks so caches work) and the updated `directLabels.test.ts` (sources list order: kick, snare, hat, low, mid, high, beatPhase, barPhase, drumsLevel, bassLevel, vocalsLevel, otherLevel).
- [ ] **Step 2: Run, expect FAIL; implement.**
- [ ] **Step 3: Run** `npx tsc --noEmit`, the full suite, `npm run build`.
- [ ] **Step 4: Browser check** (synthetic WAV + stem WAVs as in Task 3): stem lanes appear under the drum lanes aligned with the MIX lane in time (compare a transient position), show/hide chip works, zoom and playhead follow; Style tab Waveform source lists only loaded stems and changing it changes the preview waveform (screenshots); the Direct tab picker lists a level source only with its stem loaded; a mapping on `bassLevel` with the bass stem removed shows `no stem loaded`; with a bass stem and a Bass level -> Zoom mapping the meter moves during playback. Report what you saw. No debugging hooks left in the code.
- [ ] **Step 5: Commit** `feat: stem lanes, waveform source and stem level sources in the UI`.

---

### Task 5: Save, open and relink stems

**Files:**
- Modify: `app/src/project/schema.ts`, `app/src/project/load.ts`, `app/src/project/session.ts`, `app/src/project/files.ts`, `app/src/project/refs.ts` (only if needed), `app/src/ui/relinkModel.ts`, `app/src/ui/RelinkPanel.tsx`, `app/src/ui/projectActions.ts`, `app/src/ui/sessionDraft.ts` (only if it lists store fields)
- Test: extend `app/tests/projectLoad.test.ts`, `app/tests/projectFiles.test.ts`, `app/tests/relinkModel.test.ts`, `app/tests/projectActions.test.ts`

**Interfaces:**
- `FileRef` gains `role: 'track' | 'media' | 'stem'` and `stem?: StemId`. `serializeProject` input gains `stems: { id: StemId; name: string; size: number; type: string; lastModified: number }[]`; refs are written as `{ id: 'stem:<id>', role: 'stem', stem: <id>, name, size, type, lastModified }` after the track and before the media. `buildSerializeInput` / `SessionState` read `stems` from the store (file metadata from each stem's `file`). The session draft uses the same builder.
- Loader (`fileRefs`): accept `role: 'stem'` only with a valid `stem` id from the enum; at most one ref per stem id (first wins); the ref id is forced to `stem:<id>`; unknown stem ids are dropped; stems count against the 300-ref cap; old files without stems load unchanged. Round trip: serialize -> load gives the same stem refs.
- `resolveFiles`: unchanged mechanics (refs are generic); `Resolution` gains `stems: Map<StemId, Resolved>` built from the resolved stem refs. `relinkModel`: rows for stems; Skip is allowed for stems (only the track cannot be skipped); `toResolution` fills `stems`. RelinkPanel lists stems with the same actions as media; labels show `Drums stem` etc.
- `finishOpen`: after the track decodes, decode the resolved stems (`ingestStem`-style decode without touching the store, no analysis yet), build `stems` and pass them to `applyLoaded`; unresolved stems are simply not loaded (count them in the 'missing' notice); a decode failure of a stem is reported in the notice and the stem is dropped; store handles for resolved stems. The template path (`Use a different track`) passes no stems (the old track's stems are cleared). `completeOpen` / `openIsLossy` treat a skipped or failed stem as a lossy open (drop the Save handle, as for skipped clips). Analysis after open reads the loaded stems through the controller as usual.
- Existing flows with no stems are byte-for-byte unchanged.

- [ ] **Step 1: Read** `schema.ts`, `load.ts` (`fileRefs`), `session.ts`, `files.ts` (`resolveFiles`, `finishOpen`, `openIsLossy`), `relinkModel.ts`, `RelinkPanel.tsx`, `projectActions.ts` and the existing tests for each.
- [ ] **Step 2: Write failing tests:** schema/loader (round trip with stems; two refs for one stem id keeps the first; unknown stem id dropped; id forced to `stem:<id>`; a `stem` role without a `stem` field is dropped; old files load with no stems; cap), `buildSerializeInput` includes stems in order track, stems, media; `resolveFiles` resolves stem refs by handle and by candidates and returns them in `stems`; relinkModel skip allowed for a stem, not for the track; `finishOpen` with fakes: stems decoded after the track and passed to `applyLoaded`, an unresolved stem is not loaded and counts as missing, a failing stem decode drops it with a notice, the template path passes no stems; `completeOpen` drops the save handle after a skipped stem.
- [ ] **Step 3: Run, expect FAIL; implement.**
- [ ] **Step 4: Run** `npx tsc --noEmit`, the full suite, `npm run build`, the ASCII scan. Browser check with the stub pattern from Phase 4a (stub `showSaveFilePicker`/`showOpenFilePicker`, use the store through the dev-module URL trick): save a project with a drums and a bass stem, inspect the JSON (stem refs present, no audio data), reload, Restore or Open, confirm the stems relink and the lanes and Tempo source come back; skip a missing stem; Use a different track clears stems. Report what could and could not be driven.
- [ ] **Step 5: Commit** `feat: save, open and relink stems`.

---

### Task 6: Docs and final verification

**Files:**
- Modify: `Docs/superpowers/specs/2026-10-06-phase-4c-stems-design.md`, `Docs/manual-test-checklist.md`

- [ ] **Step 1: Add a "Deviations and follow-ups" section to the spec** (ASCII only, keep the file's line-ending style) with what was actually built and measured: the final `buildLevel` parameters, the usable-drums-stem rule, what `npm run analyze:samples` or the synthetic tests showed for tempo/hits from the drums stem versus the mix (if run), the Audio-tab group behaviour, the dirty baseline for stems, the relink handling, and anything the implementers changed. Follow-ups: per-stem bands; stem lane muting; stem hit editing; a stem-based section look (3c); analysis cost with four stems measured by the user; decoded stem buffers live in memory (60-90 MB each).
- [ ] **Step 2: Add a Phase 4c section to the manual checklist:** load the real Get Weird and Shut The Whole World Out stems (Drums/Bass etc.): the Tempo panel says `from drums stem`, the grid and kick/snare ticks line up better than from the mix (compare by removing the drums stem), the 148 BPM track's drifting tempo behaviour, Bass level -> Zoom/Overlay darkness reacts to the bass, Vocals level reacts to the vocal, stem lanes align with the mix lane, Waveform source switches the video waveform, a stem of the wrong length shows the warning, Remove and Clear stems, save then open (stems relink via handles / Locate folder), Use a different track clears stems, an export is unchanged in audio (still the mix), total analysis time with four stems.
- [ ] **Step 3: Run** `npx tsc --noEmit`, `npx vitest run`, `npm run build` and the ASCII scan; report real counts. Commit `docs: phase 4c deviations and manual checklist`.
