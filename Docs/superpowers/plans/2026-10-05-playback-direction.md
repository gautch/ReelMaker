# Playback Direction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Flip the background video between forward and reverse playback at moments chosen from the beat grid or drum hits (with a minimum gap), identical in preview and export.

**Architecture:** The cut trigger logic is extracted into a shared pure `triggerTimes`. A pure "direction clock" turns the flip times into a signed video position (`positionAt`). `backgroundAt` / `upcomingBackground` take an optional clock and return that position as the layer time; `loopLayers` is generalised to accept negative positions (symmetrical crossfade at the ends). Preview seeks reversed stretches frame by frame; export already seeks every frame. Spec: `Docs/superpowers/specs/2026-10-05-playback-direction-design.md`.

**Tech Stack:** Vite 5, React, TypeScript (strict, noUnusedLocals), zustand, vitest 2.

## Global Constraints

- Work in `D:\ClaudeCoWork\MusicVideoTool 2\app`. Windows + Git Bash; source files use CRLF line endings (match the file you edit; new files CRLF).
- Node is v20.10: do not upgrade Vite, Vitest, TypeScript or the React plugin.
- Preview and export must show the same frame: the video position is a pure function of `(project, analysis, t)`; no `Date.now()`/`Math.random()` in `app/src/direction/` or `app/src/cuts/`.
- With Direction off (default) behaviour is exactly today's; the existing 473 tests and layout snapshots stay green and unchanged. Cuts behaviour must not change (the existing Cuts tests are the safety net for the `triggerTimes` extraction).
- Flip counting uses the same `+ 1e-6` tolerance as `cutIndexAt` so a flip that lands exactly on an export frame is already in effect on that frame.
- Source files are ASCII only (use `\u` escapes in JSX text). Verify with a python byte scan; `grep -P` does not work in this shell. Do not run `tsc -b`; use `npx tsc --noEmit`.
- Never copy, commit or upload anything from `Docs/Sample Tracks/`.
- Commit messages end with the trailer line exactly: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- UI reuses `app/src/ui/controls/` (RailSlider), the `.seg` button group, `.chips`/`.chip`, `.field`, the `cuts-row` and `.kv` classes and existing CSS tokens; no new colours.

## Math reference (used by Tasks 1 and 2)

- Flip times `f_1 < f_2 < ...` (inside the clip window). Direction starts forward (+1) at `clipStart` and toggles at each flip: after `n` flips it is `(-1)^n`.
- Global signed position from the clip start: `n = count of flips <= t + 1e-6`; if `n = 0`: `t - clipStart`; else `prefix[n-1] + (-1)^n * (t - f_n)` where `prefix[0] = f_1 - clipStart` and `prefix[i] = prefix[i-1] + (-1)^i * (f_{i+1} - f_i)` (0-based `flips[i]`; `prefix[i]` is the position at `flips[i]`).
- Keep running: layer position = global position at `t`. Restart at each cut: layer position = global position at `t` minus global position at the last cut (or clip start before the first cut), so it starts at 0 at the cut and moves in the global direction (negative while reversed).
- Loop mapping for a signed position `p` (length `L`, fade `F`, `period = L - F`): `j = floor(p / period)`, `local = p - j * period` in `[0, period)`, slot `= ((j % 2) + 2) % 2`. The head of cycle `j` crossfades in from the tail of cycle `j-1` while `local < F`, for every `j` except `j = 0` (the very start of the clip has no previous cycle, so it stays a hard start). Consequence: reverse playback fades at every wrap, including position 0: for `-F < p < 0` the result is the frozen head `{ time: 0, alpha: 1, slot: 0 }` blended with the tail `{ time: period + p, alpha: -p / F, slot: 1 }`, and positions within 1e-6 below 0 snap to 0.

## File Structure

| File | Responsibility |
| --- | --- |
| `app/src/model/types.ts` (modify) | `Direction` type, `Project.direction`, default |
| `app/src/cuts/schedule.ts` (modify) | extract `triggerTimes`; `backgroundAt` / `upcomingBackground` take an optional clock |
| `app/src/direction/clock.ts` (create) | `flipTimes`, `buildDirectionClock`, `positionAt`, `directionAt`, `reverseSpans`, `summarizeFlips`, memoised `createClockPlanner` |
| `app/src/media/loop.ts` (modify) | `loopLayers` accepts negative positions |
| `app/src/media/sources.ts` (modify) | reverse stretches are paused and seeked, not played |
| `app/src/ui/preview/Preview.tsx`, `export/exportProject.ts` (modify) | build the clock and use it |
| `app/src/ui/panels/BackgroundPanel.tsx`, `panels.css` (modify) | Direction group |
| `app/src/ui/timeline/Timeline.tsx`, `lanes.ts` (modify) | FLIPS lane |

---

### Task 1: Model, shared trigger function and direction clock (pure)

**Files:**
- Modify: `app/src/model/types.ts`, `app/src/cuts/schedule.ts`
- Create: `app/src/direction/clock.ts`
- Test: `app/tests/directionClock.test.ts` (the existing `cutsSchedule.test.ts` must stay green unchanged)

**Interfaces:**
- Produces (`types.ts`): 
```ts
export interface Direction { enabled: boolean; every: CutEvery; minGap: number }
// Project gains: direction: Direction
// defaultProject.direction = { enabled: false, every: 'bar', minGap: 1 }
```
- Produces (`schedule.ts`): `export function triggerTimes(every: CutEvery, minGap: number, analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number): number[]` with exactly the current `cutTimes` rules (grid periods, bad-tempo guard, `t >= to - 1e-9` stop, window `from + 1e-9 < t < to`, greedy gap filter from `from`); `cutTimes(cuts, ...)` becomes `cuts.enabled ? triggerTimes(cuts.every, cuts.minGap, ...) : []`.
- Produces (`direction/clock.ts`):
```ts
export interface DirectionClock { clipStart: number; flips: number[]; prefix: number[] }
export function flipTimes(d: Direction, analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number): number[]; // [] when !d.enabled
export function buildDirectionClock(flips: number[], clipStart: number): DirectionClock;
export function positionAt(c: DirectionClock, t: number): number;   // see Math reference
export function directionAt(c: DirectionClock, t: number): 1 | -1;
export function reverseSpans(flips: number[], clipEnd: number): [number, number][]; // [flips[0],flips[1]], [flips[2],flips[3]], ... last open span ends at clipEnd
export function summarizeFlips(flips: number[], clipDur: number): string;           // "No flips" when empty, else "a flip about every X.X s" with X = clipDur / (flips.length + 1)
export function createClockPlanner(): (d: Direction, analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number) => DirectionClock | null; // null when no flips; same object while inputs are unchanged
```

- [ ] **Step 1: Write the failing test** `app/tests/directionClock.test.ts`
```ts
import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import { buildDirectionClock, createClockPlanner, directionAt, flipTimes, positionAt, reverseSpans, summarizeFlips } from '../src/direction/clock';
import { triggerTimes } from '../src/cuts/schedule';
import type { AnalysisResult } from '../src/analysis/types';

const t120 = { bpm: 120, offset: 0 }; // beat 0.5 s, bar 2 s
const on = { ...defaultProject.direction, enabled: true, minGap: 0.2 };

describe('triggerTimes', () => {
  it('is the shared trigger rule', () => {
    expect(triggerTimes('bar', 0.2, null, t120, 0, 10)).toEqual([2, 4, 6, 8]);
    expect(triggerTimes('bar', 3, null, t120, 0, 10)).toEqual([4, 8]);
    expect(triggerTimes('bar', 0.2, null, null, 0, 10)).toEqual([]);
    expect(triggerTimes('bar', 0.2, null, { bpm: 0, offset: 0 }, 0, 10)).toEqual([]);
  });
});

describe('flipTimes', () => {
  it('is empty when Direction is off and follows the trigger when on', () => {
    expect(flipTimes({ ...on, enabled: false }, null, t120, 0, 10)).toEqual([]);
    expect(flipTimes({ ...on, every: 'bar' }, null, t120, 0, 10)).toEqual([2, 4, 6, 8]);
  });
  it('drum triggers need analysis', () => {
    const a = { hits: { kick: [{ t: 1.2, strength: 1 }, { t: 3, strength: 1 }], snare: [], hat: [] } } as unknown as AnalysisResult;
    expect(flipTimes({ ...on, every: 'kick', minGap: 1 }, a, null, 0, 10)).toEqual([1.2, 3]);
    expect(flipTimes({ ...on, every: 'kick' }, null, null, 0, 10)).toEqual([]);
  });
});

describe('positionAt / directionAt', () => {
  const c = buildDirectionClock([2, 4], 0);
  it('moves forward, then back, then forward again', () => {
    expect(positionAt(c, 0)).toBe(0);
    expect(positionAt(c, 1)).toBe(1);
    expect(positionAt(c, 2)).toBe(2);
    expect(positionAt(c, 3)).toBe(1);
    expect(positionAt(c, 4)).toBe(0);
    expect(positionAt(c, 5)).toBe(1);
    expect(directionAt(c, 1)).toBe(1);
    expect(directionAt(c, 3)).toBe(-1);
    expect(directionAt(c, 5)).toBe(1);
  });
  it('can go negative when reversing longer than it went forward', () => {
    const d = buildDirectionClock([1], 0);
    expect(positionAt(d, 3)).toBe(-1);
  });
  it('counts from the clip start and equals t - clipStart with no flips', () => {
    expect(positionAt(buildDirectionClock([], 1), 4)).toBe(3);
    expect(positionAt(buildDirectionClock([3], 1), 4)).toBe(1); // 2 forward, then 1 back
  });
  it('a flip lands on the frame that contains it (tolerance)', () => {
    const e = buildDirectionClock([2], 0);
    expect(directionAt(e, 2 - 1e-12)).toBe(-1);
    expect(directionAt(e, 1.9)).toBe(1);
  });
  it('is the same in any evaluation order', () => {
    const a = positionAt(c, 3.3);
    positionAt(c, 9); positionAt(c, 0.1);
    expect(positionAt(c, 3.3)).toBe(a);
  });
  it('export-style frames: a flip on an exact 30 fps frame is in effect on that frame', () => {
    const flips = flipTimes({ ...on, every: 'bar' }, null, { bpm: 120, offset: 0.1 }, 0.7, 30.7);
    const clock = buildDirectionClock(flips, 0.7);
    let checked = 0;
    for (let i = 0; i < 30 * 30; i++) {
      const t = 0.7 + i / 30;
      const k = flips.findIndex((f) => Math.abs(f - t) < 1e-9);
      if (k >= 0) { expect(directionAt(clock, t)).toBe(k % 2 === 0 ? -1 : 1); checked++; }
    }
    expect(checked).toBeGreaterThan(5);
  });
});

describe('reverseSpans / summarizeFlips', () => {
  it('lists the reversed stretches', () => {
    expect(reverseSpans([2, 4, 6], 10)).toEqual([[2, 4], [6, 10]]);
    expect(reverseSpans([2, 4], 10)).toEqual([[2, 4]]);
    expect(reverseSpans([], 10)).toEqual([]);
  });
  it('summarises', () => {
    expect(summarizeFlips([], 30)).toBe('No flips');
    expect(summarizeFlips([2, 4, 6], 8)).toBe('a flip about every 2.0 s');
  });
});

describe('clock planner', () => {
  it('memoises on its inputs and returns null when there are no flips', () => {
    const plan = createClockPlanner();
    const d = { ...on, every: 'bar' as const };
    const c1 = plan(d, null, t120, 0, 10);
    expect(c1).not.toBeNull();
    expect(plan(d, null, t120, 0, 10)).toBe(c1);
    expect(plan({ ...d, every: 'beat' }, null, t120, 0, 10)).not.toBe(c1);
    expect(plan({ ...d, enabled: false }, null, t120, 0, 10)).toBeNull();
  });
});
```
- [ ] **Step 2: Run it, expect FAIL** (`npx vitest run tests/directionClock.test.ts`).
- [ ] **Step 3: Implement.**
  - `types.ts`: add `Direction`, `direction: Direction` on `Project`, the default.
  - `schedule.ts`: move the body of `cutTimes` into `triggerTimes` (keep the `GRID_BEATS` table and every rule); `cutTimes` delegates. Do not change any Cuts behaviour.
  - `clock.ts`: implement per the Math reference. Counting flips uses a binary search with `<= t + 1e-6` (reuse `cutIndexAt` from `cuts/schedule.ts`). `prefix[i]` is the position at `flips[i]`. `createClockPlanner` memoises on `d`, `analysis`, `tempo`, `from`, `to` identity/value and returns `null` when `flipTimes` is empty.
- [ ] **Step 4: Run the new test, `npx tsc --noEmit` (fix any `Project` literal lacking `direction`, preferably by spreading `defaultProject`), and the full suite; all existing tests unchanged and green.**
- [ ] **Step 5: Commit** `feat: direction model, shared trigger rule and signed video clock`.

---

### Task 2: Signed positions in the loop and the background selection

**Files:**
- Modify: `app/src/media/loop.ts`, `app/src/cuts/schedule.ts`
- Test: extend `app/tests/loop.test.ts` and `app/tests/cutsSchedule.test.ts` (append new `describe` blocks; do not change existing assertions)

**Interfaces:**
- Consumes: `DirectionClock`, `positionAt` (Task 1).
- Produces: `loopLayers(t, length, fade)` now accepts negative `t` (see Math reference); the optional trailing argument `clock: DirectionClock | null = null` on `backgroundAt(plan, fallbackId, playback, f, clock)` and `upcomingBackground(plan, playback, f, lookahead, clock)`. Their result shapes do NOT change.
  - `backgroundAt` with a clock: let `pos(x) = positionAt(clock, x)`. Empty plan: `layerTime = pos(f.t)`. Otherwise `n = cutIndexAt(plan.times, f.t)`; `running`: `layerTime = pos(f.t)`; `restart`: `layerTime = pos(f.t) - pos(lastCut)` where `lastCut = n === 0 ? f.clipStart : plan.times[n-1]`. Use `f.clipStart + f.clipT` as the time argument instead of `f.t` so the clamp at the clip end that `clipT` provides is kept. Without a clock: exactly the old behaviour.
  - `upcomingBackground` with a clock: `layerTime = running ? pos(next) : 0`.

- [ ] **Step 1: Write the failing tests.** Append to `app/tests/loop.test.ts`:
```ts
describe('loopLayers with negative positions', () => {
  // length 10, fade 2 -> period 8
  it('stays a hard start at position 0 and for small positive values', () => {
    expect(loopLayers(0, 10, 2)).toEqual([{ time: 0, alpha: 1, slot: 0 }]);
  });
  it('folds a negative position into the previous cycle', () => {
    expect(loopLayers(-1, 10, 2)).toEqual([{ time: 7, alpha: 1, slot: 1 }]);
  });
  it('crossfades at the wrap going backwards, mirrored from the forward case', () => {
    expect(loopLayers(-7.5, 10, 2)).toEqual([
      { time: 8.5, alpha: 1, slot: 0 },
      { time: 0.5, alpha: 0.25, slot: 1 },
    ]);
  });
  it('is continuous across a negative cycle boundary', () => {
    const a = loopLayers(-8 + 1e-9, 10, 2), b = loopLayers(-8 - 1e-9, 10, 2);
    expect(a[0].time).toBeCloseTo(8, 6);     // old cycle tail
    expect(b[0].time).toBeCloseTo(8, 6);     // same frame, single layer just before the boundary
  });
  it('short clips hard-loop with a non-negative time for negative positions', () => {
    expect(loopLayers(-1, 3, 2)).toEqual([{ time: 2, alpha: 1, slot: 0 }]);
  });
});
```
Append to `app/tests/cutsSchedule.test.ts` (adapt the import line to include `buildDirectionClock` from `../src/direction/clock`):
```ts
describe('backgroundAt with a direction clock', () => {
  const plan = { times: [2, 4], ids: ['a', 'b', 'c'] };
  const f = (t: number) => ({ t, clipStart: 1, clipT: t - 1 });
  const clock = buildDirectionClock([3], 1); // forward from 1, reverse from 3
  it('keep running uses the signed position', () => {
    expect(backgroundAt(plan, null, 'running', f(2.5), clock)).toEqual({ mediaId: 'b', layerTime: 1.5 });
    expect(backgroundAt(plan, null, 'running', f(4), clock)).toEqual({ mediaId: 'c', layerTime: 1 });
  });
  it('restart is the signed time since the cut and can be negative', () => {
    expect(backgroundAt(plan, null, 'restart', f(2.5), clock)).toEqual({ mediaId: 'b', layerTime: 0.5 });
    expect(backgroundAt(plan, null, 'restart', f(4.5), clock)).toEqual({ mediaId: 'c', layerTime: -0.5 });
  });
  it('the fallback background follows the clock too', () => {
    expect(backgroundAt(EMPTY_PLAN, 'fb', 'running', f(4), clock)).toEqual({ mediaId: 'fb', layerTime: 1 });
  });
  it('without a clock nothing changes', () => {
    expect(backgroundAt(plan, null, 'running', f(2.5))).toEqual({ mediaId: 'b', layerTime: 1.5 });
  });
  it('upcomingBackground uses the position at the cut', () => {
    expect(upcomingBackground(plan, 'running', f(1.8), 0.5, clock)).toEqual({ mediaId: 'b', layerTime: 1 });
    expect(upcomingBackground(plan, 'restart', f(1.8), 0.5, clock)).toEqual({ mediaId: 'b', layerTime: 0 });
  });
});
```
- [ ] **Step 2: Run them, expect FAIL.**
- [ ] **Step 3: Implement.** In `loop.ts`: replace the crossfade condition `j >= 1 && local < fade` by `j !== 0 && local < fade`; slot `((j % 2) + 2) % 2` (and `(((j - 1) % 2) + 2) % 2` for the previous cycle); the hard-loop fallback uses `((t % length) + length) % length`. All existing forward results must stay identical. In `schedule.ts` add the optional clock parameter as specified.
- [ ] **Step 4: Run the new tests, the full suite and `npx tsc --noEmit`.**
- [ ] **Step 5: Commit** `feat: signed video positions in the loop and background selection`.

---

### Task 3: Use the clock in preview and export

**Files:**
- Modify: `app/src/ui/preview/Preview.tsx`, `app/src/export/exportProject.ts`, `app/src/media/sources.ts`
- Test: existing suites must stay green; behaviour verified in the browser (Step 4).

**Interfaces:**
- Consumes: `createClockPlanner`, `directionAt` (Task 1), the new optional clock arguments (Task 2), `project.direction`.
- Behaviour:
  1. **Preview** (`Preview.tsx` loop): create one `createClockPlanner()` per effect run next to the cut planner; `const clock = clockPlanner(project.direction, analysis, project.tempo, fs.clipStart, fs.clipStart + fs.clipDur)`; pass `clock` to `backgroundAt` and `upcomingBackground`; `const reverse = clock ? directionAt(clock, fs.t) < 0 : false`; call `previewLayers(item, bg.layerTime, transport.isPlaying && !reverse)`.
  2. **Reverse in the preview** (`media/sources.ts`): the existing paused branch of `syncPreview` already pauses the element and seeks it when it is more than 0.03 s away; that is what reversed stretches use. Add one guard to that branch: skip assigning `currentTime` while `el.seeking` is true (repeatedly restarting a seek would stall the picture). Forward playback paths are unchanged.
  3. **Export** (`exportProject.ts`): build the clock once before the ratio loop from the same `analysis` captured at the start, `project.tempo` and the window `[clipStart, clipStart + dur]`; pass it to `backgroundAt` in `drawFrame`. `exportLayers` needs no change (it seeks every frame).
  4. With `direction.enabled === false` the clock is `null` and the output equals today's exactly.

- [ ] **Step 1: Read** `ui/preview/Preview.tsx`, `export/exportProject.ts`, `media/sources.ts`, `media/loop.ts`, `cuts/schedule.ts`, `direction/clock.ts` fully before editing.
- [ ] **Step 2: Implement** per the behaviour above.
- [ ] **Step 3: Run** `npx tsc --noEmit`, `npx vitest run` (all existing tests unchanged), `npm run build`.
- [ ] **Step 4: Browser verification.** Dev server at `http://127.0.0.1:5173/` (if blank or down: stop the process on port 5173, delete `app/node_modules/.vite`, run `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` in the background). Use the Browser tools (`mcp__Claude_Browser__*`). The Browser pane may throttle `requestAnimationFrame` when hidden: take a screenshot before reading canvas pixels. Load a ~60 s synthetic 140 BPM WAV and generate a test WebM (a coloured canvas with a white square moving left to right at a known speed, recorded with `MediaRecorder` driven by `setInterval`, not `requestAnimationFrame`); add it as the background. The UI does not exist yet, so turn Direction on from the console using the dev module URLs: find the app's store URL with `performance.getEntriesByType('resource')` (it has a `?t=` suffix), `await import(thatUrl)` to get `useStore`, then `useStore.setState((s) => ({ project: { ...s.project, direction: { enabled: true, every: 'bar', minGap: 1 } } }))`. Pause the transport and seek the timeline to several positions (click the MIX waveform) and confirm by reading the white square's x position that it moves forward, then backward after a flip, then forward again, and that disabling Direction restores forward-only motion. Report what you saw and the positions you checked. Leave no debugging hooks in the code.
- [ ] **Step 5: Commit** `feat: reverse playback in preview and export`.

---

### Task 4: Direction group in the Background tab

**Files:**
- Modify: `app/src/ui/panels/BackgroundPanel.tsx`, `app/src/ui/panels/panels.css` (only if needed)
- Test: extend `app/tests/cutsLabels.test.ts` is not needed (the labels are reused); the pure parts are tested in Task 1. Verify in the browser.

**Interfaces:**
- Consumes: `CUT_EVERY` from `ui/panels/cutsLabels.ts`, `createClockPlanner` / `summarizeFlips` / `flipTimes` (Task 1), `RailSlider`, `clipWindow`, `useStore` (`project.direction`, `media`, `analysis`, `project.tempo`, `audio`, `exporting`).
- Behaviour (spec UI list): below the Cuts group add a **Direction** group, shown when at least one item in the media bin is a video:
  1. A "Flip direction" switch (`.chip` with `aria-pressed`) writing `direction.enabled`.
  2. While on: a "Flip every" `<select>` over `CUT_EVERY` (same markup as Cuts), a "Minimum gap" `RailSlider` 0.2-4 step 0.1 (`x.x s`), a summary line from `summarizeFlips(flipTimes(...), clipWindow(...).duration)` (only when audio is loaded), and the hint "Reversed sections of long videos may look steppy in the preview; the export is exact."
  3. The same notes as Cuts: drum trigger without analysis -> "Run analysis (load a track) to flip on drum hits."; grid trigger without a tempo -> "Set a tempo to flip on the beat grid."
  4. All controls disabled and inert while `exporting` (copy the Cuts fieldset pattern).
  5. Writes go through `update((p) => ({ ...p, direction: { ...p.direction, ... } }))`.

- [ ] **Step 1: Read** `BackgroundPanel.tsx` (the Cuts group is the model to copy) and `panels.css`.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run** `npx tsc --noEmit`, `npx vitest run`, `npm run build`, the ASCII scan.
- [ ] **Step 4: Browser verification** with the synthetic WAV and WebM from Task 3: the group appears only once a video is in the bin; the switch, picker and slider work; the summary and notes behave; turning the switch on makes the background reverse at the chosen moments (screenshots at paused positions as in Task 3, now without console help); controls are disabled during export (you can verify by reading the code if you cannot start an export). Fix visible layout problems in the narrow panel.
- [ ] **Step 5: Commit** `feat: Direction group in the Background tab`.

---

### Task 5: FLIPS lane on the timeline

**Files:**
- Modify: `app/src/ui/timeline/Timeline.tsx` (and `timeline.css` only if needed)
- Test: extend `app/tests/lanes.test.ts` only if a new pure helper is added (the reverse spans helper is already tested in Task 1)

**Interfaces:**
- Consumes: `flipTimes`, `reverseSpans` (Task 1), `visibleCutTicks`-style mapping (`timeToX`), `LaneCanvas`, `clipWindow` (already computed as `win`).
- Behaviour: while `project.direction.enabled`, render a **FLIPS** row directly under the CUTS row (under SECTIONS when cuts are off), using the same `tl-lane-row` / `display: contents` pattern. Compute `flips = flipTimes(direction, analysis, tempo, win.start, win.start + win.duration)` (plain call, like `cutMoments`; do not require any video or pool). The lane draws (a) a light tint over each `reverseSpans(flips, win.start + win.duration)` span clipped to the viewport, using an existing viz token at alpha about 0.2, and (b) 2 px ticks (height `h - 12`) at the flip moments with the same token as the CUTS lane ticks. `deps` must include `direction`, `analysis`, `tempo`, `win.start`, `win.duration`, `vp`.

- [ ] **Step 1: Read** `Timeline.tsx` (the CUTS row and `drawCuts` are the model).
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run** `npx tsc --noEmit`, `npx vitest run`, `npm run build`, the ASCII scan.
- [ ] **Step 4: Browser verification** (synthetic audio, Direction on, Flip every Bar): the FLIPS lane appears only while Direction is on, ticks sit on the bar grid lines, every second span between ticks is tinted, and it disappears when Direction is off. The overlay `.tl-over` still aligns with the lanes.
- [ ] **Step 5: Commit** `feat: FLIPS lane on the timeline`.

---

### Task 6: Docs and final verification

**Files:**
- Modify: `Docs/superpowers/specs/2026-10-05-playback-direction-design.md`, `Docs/manual-test-checklist.md`, `Docs/backlog.md`

- [ ] **Step 1: Add a "Deviations and follow-ups" section to the spec** (ASCII only, keep its line-ending style) recording what was actually built: `loopLayers` takes a signed position and needs no `reverse` flag (the spec's idea of a flag was unnecessary); the hard jump at the first crossing of position 0 (later wraps crossfade); the clock composition (`positionAt`, Restart = position minus the position at the cut); `triggerTimes` shared with Cuts; the Direction group is shown whenever the bin contains a video; the `el.seeking` guard in reverse preview; anything else the implementers changed. Follow-ups: speed changes; continuous source; bounce; per-section direction (3c); preview steppiness measured on real video by the user; a pre-decoded reverse cache if steppy.
- [ ] **Step 2: Add a Playback direction section to the manual checklist:** flips land on the beat grid (every bar at 140 BPM) and line up with the FLIPS lane; reverse looks right in the preview and in an export; no black frames at the loop ends in either direction; Keep running vs Restart (a clip appearing during a reversed stretch plays backwards from its start); preview steppiness acceptable on real 1080p video (note the video length and size); export matches the preview at a flip; export time for a 60 s clip with Direction and Cuts on at 30 and 60 fps against the 0.21x / 0.45x baselines.
- [ ] **Step 3: Update `Docs/backlog.md`:** mark the playback-direction idea as done (shipped as the Direction group) and keep the speed / continuous-source ideas as follow-ups.
- [ ] **Step 4: Run** `npx tsc --noEmit`, `npx vitest run`, `npm run build` and the ASCII scan; report real counts. Commit `docs: playback direction deviations and manual checklist`.
