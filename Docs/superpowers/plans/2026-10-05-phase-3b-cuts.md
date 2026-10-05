# Phase 3b: Cuts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cut between a pool of the user's background clips on the beat grid or on drum hits, with a minimum gap, sequence or seeded shuffle order, and a Keep running / Restart playback rule, identical in preview and export.

**Architecture:** A pure module `app/src/cuts/` builds a `CutPlan` (cut times plus the clip shown after each cut) once per input change; a per-frame pure function `backgroundAt` returns which media item and what layer time to show. Preview and export call these instead of always using `project.background.mediaId`. The Background tab gets a Cuts group and the timeline a CUTS lane. Spec: `Docs/superpowers/specs/2026-10-05-phase-3b-cuts-design.md`.

**Tech Stack:** Vite 5, React, TypeScript (strict, noUnusedLocals), zustand, vitest 2.

## Global Constraints

- Work in `D:\ClaudeCoWork\MusicVideoTool 2\app`. Windows + Git Bash; source files use CRLF line endings (match the file you edit; new files CRLF).
- Node is v20.10: do not upgrade Vite, Vitest, TypeScript or the React plugin.
- Preview and export must show the same clip at the same time: the clip and its layer time are pure functions of `(project, analysis, media list, t)`; no `Date.now()`/`Math.random()` in `app/src/cuts/` (the shuffle uses a seeded generator).
- With cuts off (default), behaviour must be exactly today's single background; the existing 441 tests and layout snapshots stay green and unchanged.
- Hard cuts only; no crossfade between clips (the existing loop crossfade inside one video stays).
- Source files are ASCII only (use `\u` escapes in JSX text). Verify with a python byte scan; `grep -P` does not work in this shell. Do not run `tsc -b`; use `npx tsc --noEmit`.
- Never copy, commit or upload anything from `Docs/Sample Tracks/`.
- Commit messages end with the trailer line exactly: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- UI reuses `app/src/ui/controls/` (RailSlider etc.), the `.seg` button group, `.chips`/`.chip`, `.field` and existing CSS tokens; no new colours.

## File Structure

| File | Responsibility |
| --- | --- |
| `app/src/model/types.ts` (modify) | `Cuts` types, `Project.cuts`, defaults |
| `app/src/cuts/edit.ts` (create) | Pure edit helpers for `Cuts` |
| `app/src/cuts/schedule.ts` (create) | `cutTimes`, `cutIndexAt`, `buildCutPlan`, `backgroundAt`, `upcomingBackground`, seeded shuffle |
| `app/src/cuts/plan.ts` (create) | `usablePool`, `createPlanner` (memoised plan builder), `summarizePlan` |
| `app/src/state/store.ts` (modify) | `removeMedia` also prunes the pool |
| `app/src/media/sources.ts` (modify) | `prefetchBackground`, hold the previous frame while a seek is pending |
| `app/src/ui/preview/Preview.tsx`, `export/exportProject.ts` (modify) | Use the plan |
| `app/src/ui/panels/BackgroundPanel.tsx`, `panels.css` (modify) | Cuts group and pool toggles |
| `app/src/ui/timeline/Timeline.tsx` (modify) | CUTS lane |

---

### Task 1: Cuts model, edit helpers, pool pruning

**Files:**
- Modify: `app/src/model/types.ts`, `app/src/state/store.ts`
- Create: `app/src/cuts/edit.ts`
- Test: `app/tests/cutsModel.test.ts`

**Interfaces:**
- Produces (in `model/types.ts`):
```ts
export type CutEvery = 'beat' | '2beats' | 'bar' | '2bars' | '4bars' | 'kick' | 'snare';
export interface Cuts {
  enabled: boolean; pool: string[]; every: CutEvery; minGap: number;
  order: 'sequence' | 'shuffle'; seed: number; playback: 'running' | 'restart';
}
// Project gains: cuts: Cuts
// defaultProject.cuts = { enabled: false, pool: [], every: 'bar', minGap: 1, order: 'sequence', seed: 1, playback: 'running' }
```
- Produces (`cuts/edit.ts`): `patchCuts(c, patch)`, `togglePool(c, id)` (adds at the end or removes), `reshuffle(c)` (`seed + 1`), `pruneFromPool(c, id)`.
- `store.removeMedia(id)` also removes `id` from `project.cuts.pool`.

- [ ] **Step 1: Write the failing test** `app/tests/cutsModel.test.ts`
```ts
import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import { patchCuts, pruneFromPool, reshuffle, togglePool } from '../src/cuts/edit';
import { useStore } from '../src/state/store';

describe('cuts model', () => {
  it('defaults to off with a sensible config', () => {
    expect(defaultProject.cuts).toEqual({ enabled: false, pool: [], every: 'bar', minGap: 1, order: 'sequence', seed: 1, playback: 'running' });
  });
  it('togglePool adds at the end and removes', () => {
    const a = togglePool(defaultProject.cuts, 'x');
    const b = togglePool(a, 'y');
    expect(b.pool).toEqual(['x', 'y']);
    expect(togglePool(b, 'x').pool).toEqual(['y']);
  });
  it('patchCuts merges and reshuffle bumps the seed', () => {
    expect(patchCuts(defaultProject.cuts, { every: 'kick', minGap: 0.5 })).toMatchObject({ every: 'kick', minGap: 0.5, enabled: false });
    expect(reshuffle(defaultProject.cuts).seed).toBe(2);
  });
  it('pruneFromPool drops one id', () => {
    expect(pruneFromPool({ ...defaultProject.cuts, pool: ['a', 'b', 'c'] }, 'b').pool).toEqual(['a', 'c']);
  });
  it('removing media from the store prunes it from the pool', () => {
    useStore.setState((s) => ({ project: { ...s.project, cuts: { ...s.project.cuts, pool: ['m1', 'm2'] } } }));
    useStore.getState().removeMedia('m1');
    expect(useStore.getState().project.cuts.pool).toEqual(['m2']);
  });
});
```
(`removeMedia` calls `releaseMedia` from `media/sources`; it must be safe for an id that was never loaded. If the test environment cannot import that module, mock it with `vi.mock('../src/media/sources', ...)`.)

- [ ] **Step 2: Run it, expect FAIL** (`npx vitest run tests/cutsModel.test.ts`).
- [ ] **Step 3: Implement.**
  - `types.ts`: add the types, `cuts: Cuts` on `Project`, the default.
  - `cuts/edit.ts`:
```ts
import type { Cuts } from '../model/types';

export const patchCuts = (c: Cuts, patch: Partial<Cuts>): Cuts => ({ ...c, ...patch });
export const togglePool = (c: Cuts, id: string): Cuts => ({ ...c, pool: c.pool.includes(id) ? c.pool.filter((x) => x !== id) : [...c.pool, id] });
export const reshuffle = (c: Cuts): Cuts => ({ ...c, seed: c.seed + 1 });
export const pruneFromPool = (c: Cuts, id: string): Cuts => ({ ...c, pool: c.pool.filter((x) => x !== id) });
```
  - `store.ts` `removeMedia`: include `cuts: pruneFromPool(s.project.cuts, id)` in the returned project.
- [ ] **Step 4: Run the test, `npx tsc --noEmit` (fix any `Project` literal that lacks `cuts`, preferably by spreading `defaultProject`), and the full suite.**
- [ ] **Step 5: Commit** `feat: cuts model, edit helpers and pool pruning`.

---

### Task 2: Cut schedule, plan and background selection (pure)

**Files:**
- Create: `app/src/cuts/schedule.ts`, `app/src/cuts/plan.ts`
- Test: `app/tests/cutsSchedule.test.ts`

**Interfaces:**
- Consumes: `Cuts`, `Tempo`, `AnalysisResult` (`hits.kick`/`hits.snare` as `{t, strength}[]`), `MediaItem` (only `.id`), `barLength`/`beatLength` from `analysis/tempoMath`.
- Produces (`schedule.ts`):
```ts
export interface CutPlan { times: number[]; ids: string[] } // ids[i] is on screen after i cuts; ids.length = times.length + 1, or both empty when no cuts apply
export const EMPTY_PLAN: CutPlan;
export function cutTimes(cuts: Cuts, analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number): number[];
export function cutIndexAt(times: number[], t: number): number;          // number of cuts at or before t
export function buildCutPlan(cuts: Cuts, usablePool: string[], analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number): CutPlan;
export interface BgFrame { t: number; clipStart: number; clipT: number }
export function backgroundAt(plan: CutPlan, fallbackId: string | null, playback: Cuts['playback'], f: BgFrame): { mediaId: string | null; layerTime: number };
export function upcomingBackground(plan: CutPlan, playback: Cuts['playback'], f: BgFrame, lookahead: number): { mediaId: string; layerTime: number } | null;
```
- Produces (`plan.ts`): `usablePool(cuts: Cuts, media: { id: string }[]): string[]` (pool ids that exist, order kept); `createPlanner(): (cuts: Cuts, media: { id: string }[], analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number) => CutPlan` (returns the same object while `cuts`, `analysis`, `tempo`, `from`, `to` and the usable pool ids are unchanged); `summarizePlan(plan: CutPlan, poolSize: number, clipDur: number): string` (for example `"8 clips, a cut about every 2.1 s"`, `"No cuts"` when the plan is empty, singular `"1 clip"`).

Rules (exact):
- `cutTimes`: returns `[]` when `!cuts.enabled`. Candidates: grid options use the period in beats {beat:1, 2beats:2, bar:4, 2bars:8, 4bars:16} times `60/tempo.bpm`, at `tempo.offset + k*period` for integer k; no tempo -> `[]`. `kick`/`snare` use `analysis.hits[lane].map(h => h.t)`; no analysis -> `[]`. Keep candidates with `from + 1e-9 < t < to`. Greedy gap filter starting with `last = from`: keep a candidate when `t - last >= minGap - 1e-9`, then `last = t`.
- `cutIndexAt`: count of entries `<= t` (binary search).
- `buildCutPlan`: `[]`/`[]` when `usablePool.length < 2` or no cuts. Otherwise `times = cutTimes(...)` and `ids` of length `times.length + 1`. `sequence`: `ids[i] = usablePool[i % n]`. `shuffle`: build laps of `n` ids; lap `L` is a Fisher-Yates shuffle of the pool driven by mulberry32 seeded with `cuts.seed * 7919 + L`; if `L > 0` and the new lap's first id equals the previous (already fixed) lap's last id, swap the new lap's first two entries. Concatenate laps and truncate to the needed length.
- `backgroundAt`: empty plan -> `{ mediaId: fallbackId, layerTime: f.clipT }`. Otherwise `n = cutIndexAt(times, f.t)`; `mediaId = ids[n]`; `running` -> `layerTime = f.clipT`; `restart` -> `layerTime = max(0, f.t - (n === 0 ? f.clipStart : times[n-1]))`.
- `upcomingBackground`: `n = cutIndexAt(times, f.t)`; `next = times[n]`; return `null` when `next === undefined` or `next - f.t > lookahead`; otherwise `{ mediaId: ids[n+1], layerTime: running ? next - f.clipStart : 0 }`.

- [ ] **Step 1: Write the failing test** `app/tests/cutsSchedule.test.ts`
```ts
import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import { backgroundAt, buildCutPlan, cutIndexAt, cutTimes, upcomingBackground, EMPTY_PLAN } from '../src/cuts/schedule';
import { createPlanner, summarizePlan, usablePool } from '../src/cuts/plan';
import type { AnalysisResult } from '../src/analysis/types';

const on = { ...defaultProject.cuts, enabled: true, minGap: 0.2 };
const t120 = { bpm: 120, offset: 0 }; // beat 0.5 s, bar 2 s
const analysis = (kick: number[], snare: number[] = []) => ({
  hits: { kick: kick.map((t) => ({ t, strength: 1 })), snare: snare.map((t) => ({ t, strength: 1 })), hat: [] },
}) as unknown as AnalysisResult;
const close = (a: number[], b: number[]) => { expect(a).toHaveLength(b.length); a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 6)); };

describe('cutTimes', () => {
  it('is empty when cuts are off', () => expect(cutTimes({ ...on, enabled: false }, null, t120, 0, 10)).toEqual([]));
  it('bar cuts follow the grid offset and exclude the window edges', () => {
    close(cutTimes({ ...on, every: 'bar' }, null, { bpm: 120, offset: 0.5 }, 0, 10), [0.5, 2.5, 4.5, 6.5, 8.5]);
    close(cutTimes({ ...on, every: 'bar' }, null, t120, 0, 10), [2, 4, 6, 8]);
  });
  it('beat, 2 beats, 2 bars', () => {
    close(cutTimes({ ...on, every: 'beat' }, null, t120, 0, 2), [0.5, 1, 1.5]);
    close(cutTimes({ ...on, every: '2beats' }, null, t120, 0, 3), [1, 2]);
    close(cutTimes({ ...on, every: '2bars' }, null, t120, 0, 10), [4, 8]);
  });
  it('the minimum gap drops cuts that are too close, greedily', () => {
    close(cutTimes({ ...on, every: 'beat', minGap: 1 }, null, t120, 0, 2), [1]);
    close(cutTimes({ ...on, every: 'bar', minGap: 3 }, null, t120, 0, 10), [4, 8]);
  });
  it('drum cuts use hits of that lane', () => {
    const a = analysis([0, 0.4, 1.2, 1.3, 3], [0.7, 2.5]);
    close(cutTimes({ ...on, every: 'kick', minGap: 1 }, a, null, 0, 10), [1.2, 3]);
    close(cutTimes({ ...on, every: 'snare', minGap: 1 }, a, null, 0, 10), [0.7, 2.5]);
  });
  it('is empty when the needed input is missing', () => {
    expect(cutTimes({ ...on, every: 'bar' }, null, null, 0, 10)).toEqual([]);
    expect(cutTimes({ ...on, every: 'kick' }, null, t120, 0, 10)).toEqual([]);
  });
});

describe('cutIndexAt', () => {
  it('counts cuts at or before t', () => {
    expect(cutIndexAt([1, 2, 3], 0.5)).toBe(0);
    expect(cutIndexAt([1, 2, 3], 1)).toBe(1);
    expect(cutIndexAt([1, 2, 3], 2.5)).toBe(2);
    expect(cutIndexAt([1, 2, 3], 9)).toBe(3);
    expect(cutIndexAt([], 9)).toBe(0);
  });
});

describe('buildCutPlan', () => {
  const four = { ...on, every: 'bar' as const };
  it('sequence cycles the pool', () => {
    const p = buildCutPlan(four, ['a', 'b', 'c'], null, { bpm: 120, offset: 0 }, 0, 10); // cuts at 2,4,6,8
    expect(p.ids).toEqual(['a', 'b', 'c', 'a', 'b']);
    expect(p.ids).toHaveLength(p.times.length + 1);
  });
  it('is empty for a pool under two clips or with cuts off', () => {
    expect(buildCutPlan(four, ['a'], null, t120, 0, 10)).toEqual(EMPTY_PLAN);
    expect(buildCutPlan({ ...four, enabled: false }, ['a', 'b'], null, t120, 0, 10)).toEqual(EMPTY_PLAN);
  });
  it('shuffle is deterministic per seed, uses each clip once per lap and never repeats back to back', () => {
    const pool = ['a', 'b', 'c', 'd'];
    const cuts = { ...on, every: 'beat' as const, order: 'shuffle' as const, seed: 3 };
    const p1 = buildCutPlan(cuts, pool, null, t120, 0, 20), p2 = buildCutPlan(cuts, pool, null, t120, 0, 20);
    expect(p1).toEqual(p2);
    for (let lap = 0; lap + 4 <= p1.ids.length; lap += 4) expect([...p1.ids.slice(lap, lap + 4)].sort()).toEqual(pool);
    for (let i = 0; i + 1 < p1.ids.length; i++) expect(p1.ids[i]).not.toBe(p1.ids[i + 1]);
  });
  it('a different seed gives a different order', () => {
    const pool = ['a', 'b', 'c', 'd', 'e', 'f'];
    const mk = (seed: number) => buildCutPlan({ ...on, every: 'beat', order: 'shuffle', seed }, pool, null, t120, 0, 20).ids.join('');
    expect(new Set([mk(1), mk(2), mk(3), mk(4)]).size).toBeGreaterThan(1);
  });
  it('two-clip shuffle also never repeats back to back', () => {
    const p = buildCutPlan({ ...on, every: 'beat', order: 'shuffle', seed: 5 }, ['a', 'b'], null, t120, 0, 20);
    for (let i = 0; i + 1 < p.ids.length; i++) expect(p.ids[i]).not.toBe(p.ids[i + 1]);
  });
});

describe('backgroundAt', () => {
  const plan = { times: [2, 4], ids: ['a', 'b', 'c'] };
  const f = (t: number, clipStart = 1) => ({ t, clipStart, clipT: t - clipStart });
  it('falls back for an empty plan', () => {
    expect(backgroundAt(EMPTY_PLAN, 'fb', 'running', f(5))).toEqual({ mediaId: 'fb', layerTime: 4 });
    expect(backgroundAt(EMPTY_PLAN, null, 'restart', f(5)).mediaId).toBeNull();
  });
  it('running uses the song clock, restart the time since the cut', () => {
    expect(backgroundAt(plan, null, 'running', f(3))).toEqual({ mediaId: 'b', layerTime: 2 });
    expect(backgroundAt(plan, null, 'restart', f(3))).toEqual({ mediaId: 'b', layerTime: 1 });
    expect(backgroundAt(plan, null, 'restart', f(1.5))).toEqual({ mediaId: 'a', layerTime: 0.5 });
    expect(backgroundAt(plan, null, 'restart', f(9))).toEqual({ mediaId: 'c', layerTime: 5 });
  });
  it('is the same in any evaluation order', () => {
    const a = backgroundAt(plan, null, 'restart', f(3));
    backgroundAt(plan, null, 'restart', f(9)); backgroundAt(plan, null, 'restart', f(0));
    expect(backgroundAt(plan, null, 'restart', f(3))).toEqual(a);
  });
});

describe('upcomingBackground', () => {
  const plan = { times: [2, 4], ids: ['a', 'b', 'c'] };
  const f = (t: number) => ({ t, clipStart: 1, clipT: t - 1 });
  it('reports the next clip only inside the lookahead', () => {
    expect(upcomingBackground(plan, 'running', f(1.7), 0.5)).toEqual({ mediaId: 'b', layerTime: 1 });
    expect(upcomingBackground(plan, 'restart', f(1.7), 0.5)).toEqual({ mediaId: 'b', layerTime: 0 });
    expect(upcomingBackground(plan, 'running', f(1.0), 0.5)).toBeNull();
    expect(upcomingBackground(plan, 'running', f(4.5), 0.5)).toBeNull();
  });
});

describe('plan helpers', () => {
  const media = [{ id: 'a' }, { id: 'b' }];
  it('usablePool drops missing media and keeps order', () => {
    expect(usablePool({ ...on, pool: ['b', 'zz', 'a'] }, media)).toEqual(['b', 'a']);
  });
  it('the planner memoises on its inputs', () => {
    const plan = createPlanner();
    const cuts = { ...on, every: 'bar' as const, pool: ['a', 'b'] };
    const p1 = plan(cuts, media, null, t120, 0, 10);
    expect(plan(cuts, media, null, t120, 0, 10)).toBe(p1);
    expect(plan({ ...cuts, every: 'beat' }, media, null, t120, 0, 10)).not.toBe(p1);
  });
  it('summarizePlan', () => {
    expect(summarizePlan(EMPTY_PLAN, 3, 30)).toBe('No cuts');
    expect(summarizePlan({ times: [2, 4, 6], ids: ['a', 'b', 'c', 'a'] }, 3, 8)).toBe('3 clips, a cut about every 2.0 s');
    expect(summarizePlan({ times: [2], ids: ['a', 'b'] }, 1, 4)).toBe('1 clip, a cut about every 2.0 s');
  });
});
```
(The last `summarizePlan` expectation uses `poolSize` 1 only to exercise the singular form; `summarizePlan` just formats numbers it is given.)

- [ ] **Step 2: Run it, expect FAIL.**
- [ ] **Step 3: Implement** `schedule.ts` (including a private `mulberry32(seed)` returning a `() => number` in [0,1) and a Fisher-Yates helper) and `plan.ts` per the rules above. `summarizePlan`: `"No cuts"` for an empty plan, else `` `${poolSize} clip${poolSize === 1 ? '' : 's'}, a cut about every ${(clipDur / (plan.times.length + 1)).toFixed(1)} s` ``.
- [ ] **Step 4: Run the test and `npx tsc --noEmit`.** If the "different seed gives a different order" test fails for the four seeds used, pick other seeds - the generator is deterministic - and report which.
- [ ] **Step 5: Commit** `feat: cut schedule, plan and background selection`.

---

### Task 3: Use the plan in preview and export

**Files:**
- Modify: `app/src/ui/preview/Preview.tsx`, `app/src/export/exportProject.ts`, `app/src/media/sources.ts`
- Test: extend `app/tests/mediaTime.test.ts` only if a pure helper is added; the rest is verified in the browser (see Step 4).

**Interfaces:**
- Consumes: `createPlanner`, `usablePool`-based planning (Task 2), `backgroundAt`, `upcomingBackground`, `useStore` (`project.cuts`, `media`, `analysis`), `frameState` output `fs` (`fs.t`, `fs.clipStart`, `fs.clipDur`, `fs.clipT`), existing `previewLayers(item, layerTime, playing)` and `exportLayers(item, layerTime)` in `media/sources.ts` (their second argument is already "layer time"; callers pass `fs.clipT` today).
- Produces in `media/sources.ts`: `prefetchBackground(item: MediaItem, layerTime: number): void` - for a video item, seeks the element the loop would use at `layerTime` (first layer of `loopLayers`) to `mediaTimeFor(item, layer.time)` when that element is paused and more than 0.05 s away; no-op for images (it calls `preloadImage`).

Behaviour:
1. **Preview** (`Preview.tsx` loop): `const plan = planner(project.cuts, media, analysis, project.tempo, fs.clipStart, fs.clipStart + fs.clipDur)` (one planner instance per effect run, created before the loop); `const bg = backgroundAt(plan, project.background.mediaId, project.cuts.playback, fs)`; `const item = media.find((m) => m.id === bg.mediaId) ?? null`; `previewLayers(item, bg.layerTime, transport.isPlaying)`. Then `const up = upcomingBackground(plan, project.cuts.playback, fs, 0.5)`; if `up`, `prefetchBackground` the item it names at `up.layerTime`. Pool clips that are not on screen must not be playing: `previewLayers` already pauses unused elements of the item it is given, but elements of the previously shown item keep playing - add a `pauseOthers(activeId)` helper in `sources.ts` (called from `previewLayers` for video items and when the item is null/image) that pauses every other video source's elements.
2. **Hold the previous frame:** in `previewLayers`, for a video item whose chosen element has `readyState < 2` right after a switch, return the layers last returned for the previous item instead of an empty or black frame (keep a module-level `lastLayers`). Never hold across more than ~0.5 s: if the element is still not ready after that, return its layers anyway.
3. **Export** (`exportProject.ts`): compute the plan once before the ratio loop with `createPlanner()(project.cuts, req.media, analysis, project.tempo, clipStart, clipStart + dur)`; in `drawFrame` use `backgroundAt(plan, project.background.mediaId, project.cuts.playback, fs)` to pick `item` and `exportLayers(item, bg.layerTime)`. The plan must be built from the same `analysis` captured at the start of the export.
4. With cuts off the plan is empty, `backgroundAt` returns the fallback with `layerTime = fs.clipT`, so the output equals the old behaviour exactly.

- [ ] **Step 1: Read** `ui/preview/Preview.tsx`, `export/exportProject.ts`, `media/sources.ts`, `media/loop.ts` fully before editing.
- [ ] **Step 2: Implement** the three files per the behaviour above.
- [ ] **Step 3: Run** `npx tsc --noEmit`, `npx vitest run` (all existing tests unchanged and green), `npm run build`.
- [ ] **Step 4: Browser verification** (dev server at `http://127.0.0.1:5173/`; if blank or down: stop the process on port 5173, delete `app/node_modules/.vite`, run `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` in the background). Use the Browser tools (`mcp__Claude_Browser__*`). Generate a ~60 s synthetic 140 BPM WAV in page JS and set it on the file input via `DataTransfer` (+ `change` event), and generate 3 small synthetic PNG files the same way (canvas -> blob -> File) with clearly different solid colours and add them via the Background tab file input. Since the Cuts UI does not exist yet, switch cuts on from the console: `useStore` is not exposed on window, so add a temporary line in `main.tsx` `(window as any).__store = useStore` while testing and REMOVE it before committing (check `git diff` afterwards). Set `__store.setState(s => ({project: {...s.project, cuts: {...s.project.cuts, enabled: true, pool: [<the three ids>], every: 'bar'}}}))` and confirm in a screenshot sequence while playing that the background colour changes about every 1.7 s (a bar at 140 BPM) in pool order and that turning `enabled` off returns to the single background. Report what you saw.
- [ ] **Step 5: Commit** `feat: cut between pool clips in preview and export`.

---

### Task 4: Cuts group in the Background tab

**Files:**
- Modify: `app/src/ui/panels/BackgroundPanel.tsx`, `app/src/ui/panels/panels.css`
- Test: `app/tests/cutsLabels.test.ts` (pure labels)

**Interfaces:**
- Consumes: `patchCuts`, `togglePool`, `reshuffle` (Task 1), `createPlanner`, `usablePool`, `summarizePlan` (Task 2), `useStore` (`project.cuts`, `media`, `analysis`, `project.tempo`, `audio`), `clipWindow` from `model/clip`, `RailSlider`.
- Produces: `app/src/ui/panels/cutsLabels.ts` exporting `CUT_EVERY: { id: CutEvery; label: string }[]` in order Beat, 2 beats, Bar, 2 bars, 4 bars, Kick, Snare; `ORDERS` (Sequence, Shuffle); `PLAYBACKS` (`running` -> "Keep running", `restart` -> "Restart at each cut").

- [ ] **Step 1: Write the failing test** `app/tests/cutsLabels.test.ts`
```ts
import { describe, it, expect } from 'vitest';
import { CUT_EVERY, ORDERS, PLAYBACKS } from '../src/ui/panels/cutsLabels';

describe('cuts labels', () => {
  it('cover every option in order', () => {
    expect(CUT_EVERY.map((o) => o.id)).toEqual(['beat', '2beats', 'bar', '2bars', '4bars', 'kick', 'snare']);
    expect(ORDERS.map((o) => o.id)).toEqual(['sequence', 'shuffle']);
    expect(PLAYBACKS.map((o) => o.id)).toEqual(['running', 'restart']);
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** `cutsLabels.ts`, then the panel. Read `BackgroundPanel.tsx`, `TempoPanel.tsx` (segmented controls) and `panels.css` first and match their markup. Behaviour (from the spec UI list):
  1. Below the selected-item group add a **Cuts** group: a "Cut with clips" switch (use a `.chip` with `aria-pressed`) writing `cuts.enabled`.
  2. While cuts are on, each bin tile gets a small corner toggle button (`aria-label` "Add to cut pool" / "Remove from cut pool", `aria-pressed` = in pool) that calls `togglePool` and must NOT also select the tile (`stopPropagation`); pool tiles show their 1-based position in `cuts.pool` as a small number badge. Clicking the tile itself still selects it as today. The corner toggle sits inside the tile's container, so make the tile a wrapper `div` with the existing select `button` and the new toggle `button` as siblings (a button inside a button is invalid); keep the `.bin` grid and the `aria-pressed` outline on the select button.
  3. "Cut every" `<select>` over `CUT_EVERY`; "Minimum gap" `RailSlider` 0.2-4 step 0.1 (format `1.0 s`); "Order" `.seg` group over `ORDERS` plus a "Re-shuffle" ghost button shown only when Shuffle is selected; "Playback" `.seg` group over `PLAYBACKS` with the hint text "Keep running: clips follow the song clock. Restart: each clip starts from its beginning at every cut."
  4. Summary line from `summarizePlan(plan, usablePool(...).length, clipDuration)` using `createPlanner()` held in a `useMemo`/ref and `clipWindow(project, audio.duration)` (when no audio is loaded show nothing).
  5. Notes: pool under two clips while cuts are on -> "Add at least two clips to the pool."; drum trigger with no analysis -> "Run analysis (load a track) to cut on drum hits."; grid trigger with no tempo -> "Set a tempo to cut on the beat grid."
  6. All controls are disabled while `exporting`.
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, `npm run build`, ASCII scan.** Verify in the browser with the same synthetic audio and PNGs as in Task 3: toggling the switch, adding three tiles to the pool, the order badges, the notes for fewer than two clips, the summary line, Re-shuffle changing the order of cuts, Playback hint; take a screenshot and fix visible layout problems. No temporary `window.__store` hook should remain.
- [ ] **Step 5: Commit** `feat: Cuts group in the Background tab`.

---

### Task 5: CUTS lane on the timeline

**Files:**
- Modify: `app/src/ui/timeline/Timeline.tsx` (and `timeline.css` if needed)
- Test: `app/tests/lanes.test.ts` (extend with a pure helper)

**Interfaces:**
- Consumes: `LaneCanvas`, `visibleTicks`-style mapping (`timeToX` from `ui/timeline/viewport`), `createPlanner`, `clipWindow`.
- Produces in `ui/timeline/lanes.ts`: `visibleCutTicks(times: number[], vp: Viewport, width: number): number[]` returning x positions of cuts inside the viewport.

- [ ] **Step 1: Add a failing test** in `app/tests/lanes.test.ts`:
```ts
import { visibleCutTicks } from '../src/ui/timeline/lanes';
describe('visibleCutTicks', () => {
  it('maps cut times inside the viewport to x positions', () => {
    const vp = { start: 10, span: 10 };
    expect(visibleCutTicks([5, 10, 12.5, 20, 25], vp, 100)).toEqual([0, 25, 100]);
  });
});
```
(adjust the file's imports to its existing style; append the `describe` block).
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** `visibleCutTicks` (include times with `start <= t <= start + span`, mapped with `timeToX`). In `Timeline.tsx`, when `project.cuts.enabled`, render a **CUTS** row after the SECTIONS row (before KICK): a `tl-lab` "CUTS" and a `tl-lane` with a `LaneCanvas` whose `draw` fills ticks (2 px wide, height `h - 12`, colour from an existing viz token such as `--viz-clip-edge`) at the plan's cut times; `deps` include the plan, `vp`. Use a planner held in a ref; the plan inputs are `project.cuts`, `media`, `analysis`, `tempo`, and the clip window `[win.start, win.start + win.duration]`. Note: because the grid rows use `display: contents`, keep the new row in the same pattern as the SECTIONS row. The clip overlay (`tl-over`) spans all rows; nothing else changes.
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, `npm run build`, ASCII scan, and check in the browser** (synthetic audio + 3 PNGs, cuts on every bar): the CUTS lane appears only while cuts are on, ticks line up with the bar grid lines, and they disappear when cuts are off.
- [ ] **Step 5: Commit** `feat: CUTS lane on the timeline`.

---

### Task 6: Docs and final verification

**Files:**
- Modify: `Docs/superpowers/specs/2026-10-05-phase-3b-cuts-design.md`, `Docs/manual-test-checklist.md`

- [ ] **Step 1: Add a "Deviations and follow-ups" section to the spec** (keep its line endings, ASCII only) recording what was actually built, including: `backgroundAt` / `upcomingBackground` are separate pure functions called by preview and export rather than fields on `frameState`; the plan is built once per input change by a memoised planner; the hold-previous-frame and pre-seek behaviour as implemented; the exact shuffle algorithm (mulberry32 seeded by `seed * 7919 + lap`, first-two swap at lap boundaries); anything else the implementers changed. Add follow-ups: playback direction sub-phase (Docs/backlog.md); transitions other than a hard cut; markers as a trigger (3c); editing individual cuts; per-ratio override still applies to the whole background; preview hitch at cuts measured by the user.
- [ ] **Step 2: Add a Phase 3b section to the manual checklist:** on Get Weird with 3+ clips in the pool: cuts land on the beat grid (every bar at 140 BPM); Kick and Snare triggers follow the lane ticks; the minimum gap stops strobing on a fast kick; Sequence and Shuffle order; Re-shuffle changes the order; Keep running versus Restart both look right; the hitch at a cut in the preview is small; export matches the preview at a cut (watch a cut both ways); removing a pooled clip from the bin removes it from the pool; export time for a 60 s clip with an 8-clip pool and Heavy reactions at 30 and 60 fps against the earlier 0.21x / 0.45x numbers.
- [ ] **Step 3: Run** `npx tsc --noEmit`, `npx vitest run`, `npm run build` and the ASCII scan; report real counts. Commit `docs: phase 3b deviations and manual checklist`.
