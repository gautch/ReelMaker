# Phase 3c-1: Markers and Undo/Redo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Point, range and section markers on a new Markers lane (place, move, resize, relabel, delete, snap, shortcuts), marker effects on the picture (flash, punch, blank, next line, cut; Breakdown, Drop, Blackout, Freeze, Spotlight), a Marker reaction source and a Markers cut trigger, plus undo and redo for every project edit, with preview and export identical.

**Architecture:** A pure model module `app/src/model/markers.ts` (types, enum arrays, sorting, snapping, edit helpers, `markersAt`) stores markers in `Project.markers`. A pure `app/src/reaction/markerEffects.ts` turns `(markers, t, tempo, clip window)` into a range look, point envelopes and marker signals; `frameState` folds them in with the priority base dials -> range state -> reaction mappings -> point envelopes. Cuts get a `marker` trigger and forced cuts at Cut markers inside `cutTimes`. A pure `app/src/state/history.ts` (snapshot stacks, merge, limit, rebase, dangling-media cleaning) is wired into the zustand store; the header and the Markers toolbar show Undo/Redo. Spec: `Docs/superpowers/specs/2026-10-08-phase-3c-1-markers-design.md`.

**Tech Stack:** Vite 5, React 19, TypeScript (strict, noUnusedLocals), zustand 5, vitest 2 (test environment is `node`).

## Global Constraints

- Work in `D:\ClaudeCoWork\MusicVideoTool 2\app`: run every `npm`/`npx` command from there. Windows + Git Bash; source files use CRLF line endings (match the file you edit; new source and test files CRLF).
- Node is v20.10: do not upgrade Vite, Vitest, TypeScript or the React plugin. No new dependencies.
- Type check with `npx tsc --noEmit`; never run `tsc -b`. The full suite `npx vitest run` (867 tests before this phase) and `npm run build` must stay green after every task. Report the real test counts.
- Everything on the picture is a pure function of `(project, analysis, t)` so preview and export are identical: no `Date.now()`, `Math.random()` or module state in `model/markers.ts`, `reaction/markerEffects.ts`, `reaction/evaluate.ts`, `reaction/signals.ts`, `engine/frameState.ts`, `cuts/schedule.ts`. (`state/history.ts` may take a `now` argument; the store passes `Date.now()`.)
- Behaviour with no markers must be exactly today's: existing tests and the layout snapshots stay green and unchanged (new parameters have defaults that reproduce today's results bit for bit).
- Project files are untrusted input: every new union (`PointAction`, `RangeState`, marker kinds, the `marker` signal source, the `marker` cut trigger) goes through the loader enums with the compile-time exhaustiveness guards in `project/enums.ts`. The defensive loader `sanitizeProject` must never throw or block opening a project; bad markers are dropped, the rest cleaned.
- Source files are ASCII only (use `\u` escapes in JSX text). Verify with a python byte scan (`grep -P` does not work in this shell):
  `python -c "import pathlib;b=[str(p) for d in ('src','tests') for p in pathlib.Path(d).rglob('*') if p.is_file() and any(c>127 for c in p.read_bytes())];print(b or 'ASCII OK')"`
  and check new files are CRLF: `python -c "import sys;d=open(sys.argv[1],'rb').read();print(d.count(b'\n')==d.count(b'\r\n'))" <file>`.
- Reuse existing UI classes and tokens (`.btn`, `.btn.ghost`, `.hbtn`, `.chip`, `.seg`, `.kv`, `.readout`, `--viz-marker-point`, `--viz-marker-range`, `--viz-marker-section`, `--viz-section-intro`, `--color-*`); no new colours.
- Never copy, commit or upload anything from `Docs/Sample Tracks/`. The untracked `Docs/Josh-Update-Ideas.md` is the user's own file: never add or commit it (always `git add` explicit paths, never `git add -A` or `git add .`).
- Commit messages end with the trailer line exactly: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Implementers commit their own work and leave nothing staged (`git status` clean apart from `Docs/Josh-Update-Ideas.md`).
- Browser verification (Tasks 4, 8, 9, 10) uses the Browser tools (`mcp__Claude_Browser__*`) at `http://127.0.0.1:5173/`. If the page is blank or the server is down: stop the process on port 5173, delete `app/node_modules/.vite`, run `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` in the background from `D:\ClaudeCoWork\MusicVideoTool 2\app` and wait about 10 s. Take a screenshot first to wake a hidden pane. Load audio by generating a synthetic WAV in page JS and setting it on the audio file input with `DataTransfer` + a bubbling `change` event (snippet below). Remove any temporary debugging hook (for example `window.__store`) before committing and check `git diff`.

Synthetic track snippet (60 s, 120 BPM, a click on every beat, a louder noisy second half so analysis finds two sections):
```js
const sr = 22050, secs = 60, bpm = 120, n = sr * secs, d = new Float32Array(n);
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
for (let b = 0; b * 60 / bpm < secs; b++) { const i0 = Math.round(b * 60 / bpm * sr); for (let k = 0; k < 2500 && i0 + k < n; k++) d[i0 + k] += Math.sin(2 * Math.PI * 60 * k / sr) * Math.exp(-k / 500) * 0.8; }
for (let i = n / 2; i < n; i++) d[i] += rnd() * 0.12;
const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, s) => [...s].forEach((c, j) => v.setUint8(o + j, c.charCodeAt(0)));
w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
const file = new File([buf], 'synthetic.wav', { type: 'audio/wav' });
const input = [...document.querySelectorAll('input[type=file]')].find((x) => (x.accept || '').includes('audio')) ?? document.querySelector('input[type=file]');
const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
```
(Open the Audio tab first so its input is mounted. If the audio input is identified differently, find it with `document.querySelectorAll('input[type=file]')` and report what you used.)

## Recipe numbers (one table)

These are the spec's first guesses, kept together in `app/src/reaction/markerEffects.ts` (`POINT_RECIPES` and `RANGE_RECIPES`, adjacent, under one comment). Tests pin them; tuning later changes only that block and its tests.

| Marker | Effect | Number |
| --- | --- | --- |
| Point `flash` | adds to Flash, linear decay | peak 0.6, span 0.25 s |
| Point `punch` | adds to Zoom, ease-out decay `(1 - u/span)^2` | peak `DIAL_LIMIT.zoom` (0.08), span 0.3 s |
| Point `blank` | `FrameState.blank` 1 then linear fade | peak 1, span 0.3 s |
| Point `next-line` | text swap index +1 from the marker on | span 0 |
| Point `cut` | hard cut (Cuts on) | span 0 |
| Range ramps | weight 0 -> 1 after start, 1 -> 0 before end | a quarter beat (0.15 s without tempo), at most half the range |
| Range `breakdown` | darken +0.25, waveform gain x0.5, text size x0.9 | |
| Range `drop` | darken -0.15, zoom +0.04, text size x1.1 | |
| Range `blackout` | darken forced to 1 (lerp of the final darken to 1 by the weight) | |
| Range `freeze` | reaction mappings and point envelopes multiplied by `1 - weight` | |
| Range `spotlight` | darken +0.2, text size x1.2, waveform gain x1.3 | |
| Marker source pulse | value 1 for 50 ms after every point marker in the clip | 0.05 s |
| Range minimum length | a quarter beat (0.15 s without tempo) | |
| Merge on placement | same kind closer than 1 ms | 0.001 s |

Overlapping ranges: ranges active at `t` are applied in start order, each lerping the look from the previous result toward its own recipe by its weight, so the later start wins where it is fully in and blends in over its ramp (no pops).

## File Structure

| File | Responsibility |
| --- | --- |
| `app/src/model/markers.ts` (create) | Marker types, enum arrays, ids, sorting, snapping, edit helpers, `markersAt`, `neighbourMarker`, detected sections copy |
| `app/src/model/types.ts` (modify) | `Project.markers`, `SignalSource` gains `marker`, `CutTrigger`, `Cuts.every: CutTrigger` |
| `app/src/project/enums.ts`, `app/src/project/load.ts` (modify) | Marker guards and sanitising, `CUT_TRIGGERS` |
| `app/src/state/history.ts` (create) | Pure undo/redo stacks, merge, limit, labels, rebase, dangling media cleaning, gesture interrupt registry |
| `app/src/state/store.ts` (modify) | History wired into `updateProject`/`setOverride`/`clearOverride`/`setTempo`; `undo`/`redo`/`clearHistory`; clearing rules |
| `app/src/project/ingest.ts` (modify) | The automatic fit/title update after Replace audio is not recorded |
| `app/src/ui/shortcuts.ts`, `app/src/ui/historyLabels.ts`, `app/src/ui/useHistoryShortcuts.ts` (create) | Pure key mapping, focus guard, button text; global Ctrl+Z/Ctrl+Y hook |
| `app/src/ui/Header.tsx`, `app/src/ui/shell.css`, `app/src/App.tsx` (modify) | Undo/Redo header buttons; hook mounted |
| `app/src/reaction/markerEffects.ts` (create) | Recipe table, envelopes, range weights and blending, next-line count, pulse times |
| `app/src/reaction/evaluate.ts`, `app/src/reaction/signals.ts` (modify) | Marker signals (next lines, pulses), `marker` source |
| `app/src/engine/frameState.ts`, `app/src/renderer/scene.ts` (modify) | Marker effects with priority; `FrameState.blank` fades the layout |
| `app/src/cuts/schedule.ts`, `app/src/cuts/plan.ts` (modify) | `marker` trigger and forced Cut markers |
| `app/src/ui/panels/cutsLabels.ts`, `BackgroundPanel.tsx`, `direct/labels.ts`, `DirectPanel.tsx` (modify) | Labels, notes, meter, edit labels |
| `app/src/ui/timeline/markerLabels.ts`, `markerLane.ts`, `drawMarkers.ts`, `MarkersLane.tsx` (create) | Lane labels/colours, pure geometry and hit testing, drawing, interactions/toolbar/inspector |
| `app/src/ui/timeline/Timeline.tsx`, `timeline.css`, `app/src/ui/preview/Preview.tsx` (modify) | Lane row, gesture keys for clip grip and focus drags |

Task order and dependencies: 1 -> 2; 3 -> 4; 1 -> 5 -> 6; 1 -> 7; 1 -> 8; 3, 4, 8 -> 9; all -> 10.

---

### Task 1: Marker model

**Files:**
- Create: `app/src/model/markers.ts`
- Modify: `app/src/model/types.ts`
- Test: `app/tests/markers.test.ts` (create)

**Interfaces:**
- Consumes: `Tempo` (`model/types`), `beatLength`, `barLength`, `nearestBar` (`analysis/tempoMath`).
- Produces (`model/markers.ts`):
```ts
export type PointAction = 'flash' | 'cut' | 'punch' | 'next-line' | 'blank';
export type RangeState = 'breakdown' | 'drop' | 'blackout' | 'freeze' | 'spotlight';
export interface PointMarker { id: string; kind: 'point'; t: number; action: PointAction }
export interface RangeMarker { id: string; kind: 'range'; t: number; end: number; state: RangeState }
export interface SectionMarker { id: string; kind: 'section'; t: number; label: string }
export type Marker = PointMarker | RangeMarker | SectionMarker;
export type MarkerKind = Marker['kind'];
export type MarkerDraft = Omit<PointMarker, 'id'> | Omit<RangeMarker, 'id'> | Omit<SectionMarker, 'id'>;
export const POINT_ACTIONS: readonly ['flash', 'cut', 'punch', 'next-line', 'blank'];
export const RANGE_STATES: readonly ['breakdown', 'drop', 'blackout', 'freeze', 'spotlight'];
export const MARKER_KINDS: readonly ['point', 'range', 'section'];
export const MERGE_EPS = 0.001; export const NO_TEMPO_QUARTER = 0.15; export const SECTION_LABEL_MAX = 40; export const MAX_MARKERS = 2000;
export interface MarkerCtx { tempo: Tempo | null; duration: number }
export function newMarkerId(): string;                       // 'k<N>'
export function reseedMarkerIds(ms: { id: string }[]): void;
export function compareMarkers(a: Marker, b: Marker): number; // by t, then id
export function sortMarkers(ms: readonly Marker[]): Marker[];
export function quarterBeat(tempo: Tempo | null): number;     // beat/4, or 0.15 s
export function defaultRangeLength(tempo: Tempo | null): number; // one bar, or 2 s
export function snapToGrid(t: number, tempo: Tempo | null): number; // nearest beat; unchanged without tempo
export function addMarker(ms: readonly Marker[], draft: MarkerDraft, ctx: MarkerCtx): { markers: Marker[]; id: string };
export function moveMarker(ms: readonly Marker[], id: string, t: number, ctx: MarkerCtx): Marker[];
export function resizeRange(ms: readonly Marker[], id: string, edge: 'start' | 'end', t: number, ctx: MarkerCtx): Marker[];
export function setRangeSpan(ms: readonly Marker[], id: string, start: number, end: number, ctx: MarkerCtx): Marker[];
export function removeMarker(ms: readonly Marker[], id: string): Marker[];
export function updateMarker(ms: readonly Marker[], id: string, patch: { action?: PointAction; state?: RangeState; label?: string }): Marker[];
export interface ActiveMarkers { ranges: RangeMarker[]; points: { marker: PointMarker; u: number }[] }
export function markersAt(ms: readonly Marker[], t: number, spanOf: (a: PointAction) => number, from?: number, to?: number): ActiveMarkers;
export function neighbourMarker(ms: readonly Marker[], t: number, dir: -1 | 1): Marker | null;
export function sectionsFromDetected(sections: readonly { start: number; label: string }[], tempo: Tempo | null, duration: number): Omit<SectionMarker, 'id'>[];
export function replaceSections(ms: readonly Marker[], drafts: readonly Omit<SectionMarker, 'id'>[]): Marker[];
```
- Every edit helper returns the SAME array reference when nothing changes (so the store records nothing), otherwise a new sorted array.
- Produces in `model/types.ts`: `Project.markers: Marker[]`, `defaultProject.markers = []`.

Rules (exact):
- Times are clamped into `[0, ctx.duration]`. Ranges: `span(start, end)`: `a = clamp(min(start, end))`, `b = clamp(max(start, end, a + min))`, and if `b - a < min` then `a = max(0, b - min)`, with `min = quarterBeat(tempo)`.
- `addMarker`: normalise the draft (clamp, range span, section label truncated to 40 chars); if a marker of the same kind exists with `|m.t - draft.t| < MERGE_EPS`, replace it in place keeping its id (merge); otherwise add with `newMarkerId()`.
- `moveMarker`: points/sections clamp `t`; ranges keep their length and their start is clamped to `[0, max(0, duration - length)]`.
- `resizeRange`: `start` edge -> `max(0, min(clamp(t), end - min))`; `end` edge -> `max(clamp(t), start + min)`.
- `markersAt`: ranges with `m.t <= t < m.end` that overlap `[from, to)`; points with `0 <= t - m.t < spanOf(action)` (span > 0) and `from <= m.t < to`; both lists keep the (sorted) input order.
- `neighbourMarker`: next = first marker with `m.t > t + MERGE_EPS`; previous = last marker with `m.t < t - MERGE_EPS`.
- `sectionsFromDetected`: the same start rule as the SECTIONS lane (`sectionRects`): the first section starts at 0, later ones at `nearestBar(tempo, start)` (raw start without tempo), clamped to `[0, duration]`; drop starts not later than the previous kept start + 1 ms and starts at or after `duration`; label = detected label with a capital first letter.
- `replaceSections`: removes every section marker and adds the drafts with fresh ids.

- [ ] **Step 1: Write the failing test** `app/tests/markers.test.ts`
```ts
import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import {
  addMarker, compareMarkers, defaultRangeLength, markersAt, moveMarker, neighbourMarker, newMarkerId, quarterBeat, removeMarker,
  replaceSections, reseedMarkerIds, resizeRange, sectionsFromDetected, setRangeSpan, snapToGrid, sortMarkers, updateMarker,
  type Marker, type PointAction, type RangeState,
} from '../src/model/markers';

const t120 = { bpm: 120, offset: 0.1 }; // beat 0.5 s, quarter beat 0.125 s
const ctx = { tempo: t120, duration: 60 };
const free = { tempo: null, duration: 60 };
const pt = (id: string, t: number, action: PointAction = 'flash'): Marker => ({ id, kind: 'point', t, action });
const rg = (id: string, t: number, end: number, state: RangeState = 'drop'): Marker => ({ id, kind: 'range', t, end, state });
const sc = (id: string, t: number, label = 'Verse'): Marker => ({ id, kind: 'section', t, label });
const SPANS: Record<PointAction, number> = { flash: 0.25, punch: 0.3, blank: 0.3, 'next-line': 0, cut: 0 };
const spanOf = (a: PointAction) => SPANS[a];

describe('marker model', () => {
  it('defaults to no markers', () => expect(defaultProject.markers).toEqual([]));
  it('sorts by time, then id', () => {
    expect(sortMarkers([pt('b', 2), pt('c', 1), pt('a', 2)]).map((m) => m.id)).toEqual(['c', 'a', 'b']);
    expect(compareMarkers(pt('a', 1), pt('b', 1))).toBeLessThan(0);
  });
  it('snaps to the nearest beat with a tempo and leaves the time alone without one', () => {
    expect(snapToGrid(1.3, t120)).toBeCloseTo(1.1, 9);
    expect(snapToGrid(1.4, t120)).toBeCloseTo(1.6, 9);
    expect(snapToGrid(1.37, null)).toBe(1.37);
  });
  it('quarter beat and default range length', () => {
    expect(quarterBeat(t120)).toBeCloseTo(0.125, 9);
    expect(quarterBeat(null)).toBe(0.15);
    expect(defaultRangeLength(t120)).toBeCloseTo(2, 9);
    expect(defaultRangeLength(null)).toBe(2);
  });
  it('addMarker inserts sorted with a fresh id and returns it', () => {
    const a = addMarker([pt('x', 5)], { kind: 'point', t: 3, action: 'cut' }, ctx);
    expect(a.markers.map((m) => m.t)).toEqual([3, 5]);
    expect(a.markers[0]).toEqual({ id: a.id, kind: 'point', t: 3, action: 'cut' });
    expect(a.id).not.toBe('x');
  });
  it('merges a marker of the same kind closer than 1 ms, keeping the old id', () => {
    const r = addMarker([pt('x', 5, 'flash')], { kind: 'point', t: 5.0005, action: 'punch' }, ctx);
    expect(r.id).toBe('x');
    expect(r.markers).toEqual([{ id: 'x', kind: 'point', t: 5.0005, action: 'punch' }]);
    expect(addMarker([pt('x', 5)], { kind: 'section', t: 5.0005, label: 'A' }, ctx).markers).toHaveLength(2);
    expect(addMarker([pt('x', 5)], { kind: 'point', t: 5.002, action: 'cut' }, ctx).markers).toHaveLength(2);
  });
  it('clamps times into the track and ranges to the minimum length', () => {
    expect(addMarker([], { kind: 'point', t: -2, action: 'cut' }, ctx).markers[0].t).toBe(0);
    expect(addMarker([], { kind: 'point', t: 99, action: 'cut' }, ctx).markers[0].t).toBe(60);
    expect(addMarker([], { kind: 'range', t: 10, end: 10.01, state: 'drop' }, ctx).markers[0]).toMatchObject({ t: 10, end: 10.125 });
    expect(addMarker([], { kind: 'range', t: 10, end: 10.01, state: 'drop' }, free).markers[0]).toMatchObject({ t: 10, end: 10.15 });
    expect(addMarker([], { kind: 'range', t: 59.99, end: 60, state: 'drop' }, ctx).markers[0]).toMatchObject({ t: 59.875, end: 60 });
  });
  it('truncates section labels', () => {
    const m = addMarker([], { kind: 'section', t: 1, label: 'x'.repeat(80) }, ctx).markers[0];
    expect(m.kind === 'section' ? m.label.length : -1).toBe(40);
  });
  it('moveMarker moves a point or a section and keeps a range length, inside the track', () => {
    const ms = [pt('p', 1), rg('r', 4, 6), sc('s', 8)];
    expect(moveMarker(ms, 'p', 9, ctx).map((m) => m.id)).toEqual(['r', 's', 'p']);
    expect(moveMarker(ms, 'r', 59, ctx).find((m) => m.id === 'r')).toMatchObject({ t: 58, end: 60 });
    expect(moveMarker(ms, 'r', -3, ctx).find((m) => m.id === 'r')).toMatchObject({ t: 0, end: 2 });
    expect(moveMarker(ms, 'p', 1, ctx)).toBe(ms);
    expect(moveMarker(ms, 'nope', 3, ctx)).toBe(ms);
  });
  it('resizeRange moves one end and keeps the minimum length', () => {
    const ms = [rg('r', 4, 6)];
    expect(resizeRange(ms, 'r', 'end', 9, ctx)[0]).toMatchObject({ t: 4, end: 9 });
    expect(resizeRange(ms, 'r', 'start', 2, ctx)[0]).toMatchObject({ t: 2, end: 6 });
    expect(resizeRange(ms, 'r', 'end', 3, ctx)[0]).toMatchObject({ t: 4, end: 4.125 });
    expect(resizeRange(ms, 'r', 'start', 7, ctx)[0]).toMatchObject({ t: 5.875, end: 6 });
    expect(resizeRange(ms, 'r', 'end', 99, ctx)[0]).toMatchObject({ end: 60 });
    expect(resizeRange(ms, 'r', 'end', 6, ctx)).toBe(ms);
  });
  it('setRangeSpan sets both ends with the minimum length', () => {
    expect(setRangeSpan([rg('r', 4, 6)], 'r', 1, 3, ctx)[0]).toMatchObject({ t: 1, end: 3 });
    expect(setRangeSpan([rg('r', 4, 6)], 'r', 1, 1, ctx)[0]).toMatchObject({ t: 1, end: 1.125 });
  });
  it('removeMarker and updateMarker', () => {
    const ms = [pt('p', 1), rg('r', 4, 6), sc('s', 8)];
    expect(removeMarker(ms, 'r').map((m) => m.id)).toEqual(['p', 's']);
    expect(removeMarker(ms, 'zz')).toBe(ms);
    expect(updateMarker(ms, 'p', { action: 'blank' })[0]).toMatchObject({ action: 'blank' });
    expect(updateMarker(ms, 'r', { state: 'freeze' })[1]).toMatchObject({ state: 'freeze' });
    expect(updateMarker(ms, 's', { label: 'Chorus' })[2]).toMatchObject({ label: 'Chorus' });
    expect(updateMarker(ms, 'p', { state: 'freeze' })).toBe(ms);
    expect(updateMarker(ms, 's', { label: 'Verse' })).toBe(ms);
  });
  it('markersAt returns the active ranges and the running point envelopes inside the window', () => {
    const ms = sortMarkers([pt('f', 10, 'flash'), pt('c', 10, 'cut'), pt('n', 10.1, 'next-line'), pt('b', 10.2, 'blank'), rg('r1', 9, 12), rg('r2', 11, 13), sc('s', 0)]);
    const a = markersAt(ms, 10.1, spanOf);
    expect(a.ranges.map((r) => r.id)).toEqual(['r1']);
    expect(a.points.map((p) => p.marker.id)).toEqual(['f']);
    expect(a.points[0].u).toBeCloseTo(0.1, 9);
    expect(markersAt(ms, 10.3, spanOf).points.map((p) => p.marker.id)).toEqual(['b']);
    expect(markersAt(ms, 11.5, spanOf).ranges.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(markersAt(ms, 12, spanOf).ranges.map((r) => r.id)).toEqual(['r2']);
    const w = markersAt(ms, 10.1, spanOf, 10.05, 30);
    expect(w.points).toEqual([]);
    expect(w.ranges.map((r) => r.id)).toEqual(['r1']);
    expect(markersAt(ms, 11.5, spanOf, 0, 10.5).ranges.map((r) => r.id)).toEqual(['r1']);
  });
  it('neighbourMarker finds the previous and next marker start', () => {
    const ms = [pt('a', 1), rg('b', 3, 5), sc('c', 7)];
    expect(neighbourMarker(ms, 3, 1)?.id).toBe('c');
    expect(neighbourMarker(ms, 3, -1)?.id).toBe('a');
    expect(neighbourMarker(ms, 3.0005, -1)?.id).toBe('a');
    expect(neighbourMarker(ms, 8, 1)).toBeNull();
    expect(neighbourMarker(ms, 0.5, -1)).toBeNull();
  });
  it('detected sections become section markers on the bar grid, the first at 0', () => {
    const tempo = { bpm: 120, offset: 0 }; // bar 2 s
    const d = sectionsFromDetected([{ start: 0.7, label: 'intro' }, { start: 8.3, label: 'drop' }, { start: 8.9, label: 'break' }, { start: 15.2, label: 'outro' }], tempo, 20);
    expect(d).toEqual([{ kind: 'section', t: 0, label: 'Intro' }, { kind: 'section', t: 8, label: 'Drop' }, { kind: 'section', t: 16, label: 'Outro' }]);
    expect(sectionsFromDetected([{ start: 3.3, label: 'verse' }], null, 20)).toEqual([{ kind: 'section', t: 0, label: 'Verse' }]);
    expect(sectionsFromDetected([], tempo, 20)).toEqual([]);
  });
  it('replaceSections swaps every section marker and keeps the rest', () => {
    const out = replaceSections([sc('s1', 0), pt('p', 2), sc('s2', 5)], [{ kind: 'section', t: 0, label: 'Intro' }, { kind: 'section', t: 4, label: 'Drop' }]);
    expect(out.map((m) => m.kind)).toEqual(['section', 'point', 'section']);
    expect(out.flatMap((m) => (m.kind === 'section' ? [m.label] : []))).toEqual(['Intro', 'Drop']);
    expect(out.some((m) => m.id === 's1' || m.id === 's2')).toBe(false);
  });
  it('reseedMarkerIds keeps new ids above loaded ones', () => {
    reseedMarkerIds([{ id: 'k500' }, { id: 'zz' }]);
    expect(Number(newMarkerId().slice(1))).toBeGreaterThan(500);
  });
});
```
- [ ] **Step 2: Run it, expect FAIL** (`npx vitest run tests/markers.test.ts`: module not found).
- [ ] **Step 3: Implement** `app/src/model/markers.ts`:
```ts
import { barLength, beatLength, nearestBar } from '../analysis/tempoMath';
import type { Tempo } from './types';

export type PointAction = 'flash' | 'cut' | 'punch' | 'next-line' | 'blank';
export type RangeState = 'breakdown' | 'drop' | 'blackout' | 'freeze' | 'spotlight';
export interface PointMarker { id: string; kind: 'point'; t: number; action: PointAction }
export interface RangeMarker { id: string; kind: 'range'; t: number; end: number; state: RangeState }
export interface SectionMarker { id: string; kind: 'section'; t: number; label: string }
export type Marker = PointMarker | RangeMarker | SectionMarker;
export type MarkerKind = Marker['kind'];
export type MarkerDraft = Omit<PointMarker, 'id'> | Omit<RangeMarker, 'id'> | Omit<SectionMarker, 'id'>;

export const POINT_ACTIONS = ['flash', 'cut', 'punch', 'next-line', 'blank'] as const satisfies readonly PointAction[];
export const RANGE_STATES = ['breakdown', 'drop', 'blackout', 'freeze', 'spotlight'] as const satisfies readonly RangeState[];
export const MARKER_KINDS = ['point', 'range', 'section'] as const satisfies readonly MarkerKind[];

/** Markers of the same kind closer than this (seconds) are merged on placement. */
export const MERGE_EPS = 0.001;
/** Range ramp and minimum length without a tempo (seconds). */
export const NO_TEMPO_QUARTER = 0.15;
export const SECTION_LABEL_MAX = 40;
export const MAX_MARKERS = 2000;

export interface MarkerCtx { tempo: Tempo | null; duration: number }

let counter = 0;
export const newMarkerId = () => `k${++counter}`;

/** After loading, make newMarkerId() exceed every loaded `k<N>` id (never lowers the counter; ignores suffixes above 1e9). */
export function reseedMarkerIds(ms: { id: string }[]): void {
  for (const m of ms) {
    const hit = /^k(\d+)$/.exec(m.id);
    if (hit && Number(hit[1]) <= 1e9) counter = Math.max(counter, Number(hit[1]));
  }
}

export const compareMarkers = (a: Marker, b: Marker): number => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export const sortMarkers = (ms: readonly Marker[]): Marker[] => [...ms].sort(compareMarkers);

const validTempo = (tempo: Tempo | null): tempo is Tempo => tempo !== null && Number.isFinite(tempo.bpm) && tempo.bpm > 0;
export const quarterBeat = (tempo: Tempo | null): number => (validTempo(tempo) ? beatLength(tempo.bpm) / 4 : NO_TEMPO_QUARTER);
export const defaultRangeLength = (tempo: Tempo | null): number => (validTempo(tempo) ? barLength(tempo.bpm) : 2);

export function snapToGrid(t: number, tempo: Tempo | null): number {
  if (!validTempo(tempo)) return t;
  const b = beatLength(tempo.bpm);
  return tempo.offset + Math.round((t - tempo.offset) / b) * b;
}

const clampT = (t: number, ctx: MarkerCtx) => Math.min(Math.max(0, ctx.duration), Math.max(0, t));

function span(start: number, end: number, ctx: MarkerCtx): { t: number; end: number } {
  const min = quarterBeat(ctx.tempo);
  let a = clampT(Math.min(start, end), ctx);
  const b = clampT(Math.max(start, end, a + min), ctx);
  if (b - a < min) a = Math.max(0, b - min);
  return { t: a, end: b };
}

function normalize(draft: MarkerDraft, ctx: MarkerCtx): MarkerDraft {
  if (draft.kind === 'range') return { ...draft, ...span(draft.t, draft.end, ctx) };
  if (draft.kind === 'section') return { ...draft, t: clampT(draft.t, ctx), label: draft.label.slice(0, SECTION_LABEL_MAX) };
  return { ...draft, t: clampT(draft.t, ctx) };
}

export function addMarker(ms: readonly Marker[], draft: MarkerDraft, ctx: MarkerCtx): { markers: Marker[]; id: string } {
  const d = normalize(draft, ctx);
  const twin = ms.find((m) => m.kind === d.kind && Math.abs(m.t - d.t) < MERGE_EPS);
  const id = twin ? twin.id : newMarkerId();
  const m = { ...d, id } as Marker;
  return { markers: sortMarkers(twin ? ms.map((x) => (x === twin ? m : x)) : [...ms, m]), id };
}

/** Applies fn to the marker with this id; returns the same array when fn returns the marker unchanged. */
function replace(ms: readonly Marker[], id: string, fn: (m: Marker) => Marker): Marker[] {
  let changed = false;
  const out = ms.map((m) => {
    if (m.id !== id) return m;
    const n = fn(m);
    if (n !== m) changed = true;
    return n;
  });
  return changed ? sortMarkers(out) : (ms as Marker[]);
}

export function moveMarker(ms: readonly Marker[], id: string, t: number, ctx: MarkerCtx): Marker[] {
  return replace(ms, id, (m) => {
    if (m.kind === 'range') {
      const len = m.end - m.t;
      const s = Math.min(Math.max(0, t), Math.max(0, ctx.duration - len));
      return s === m.t ? m : { ...m, t: s, end: s + len };
    }
    const c = clampT(t, ctx);
    return c === m.t ? m : { ...m, t: c };
  });
}

export function resizeRange(ms: readonly Marker[], id: string, edge: 'start' | 'end', t: number, ctx: MarkerCtx): Marker[] {
  const min = quarterBeat(ctx.tempo);
  return replace(ms, id, (m) => {
    if (m.kind !== 'range') return m;
    if (edge === 'start') {
      const s = Math.max(0, Math.min(clampT(t, ctx), m.end - min));
      return s === m.t ? m : { ...m, t: s };
    }
    const e = Math.max(clampT(t, ctx), m.t + min);
    return e === m.end ? m : { ...m, end: e };
  });
}

export function setRangeSpan(ms: readonly Marker[], id: string, start: number, end: number, ctx: MarkerCtx): Marker[] {
  return replace(ms, id, (m) => {
    if (m.kind !== 'range') return m;
    const s = span(start, end, ctx);
    return s.t === m.t && s.end === m.end ? m : { ...m, ...s };
  });
}

export function removeMarker(ms: readonly Marker[], id: string): Marker[] {
  return ms.some((m) => m.id === id) ? ms.filter((m) => m.id !== id) : (ms as Marker[]);
}

export function updateMarker(ms: readonly Marker[], id: string, patch: { action?: PointAction; state?: RangeState; label?: string }): Marker[] {
  return replace(ms, id, (m) => {
    if (m.kind === 'point' && patch.action !== undefined && patch.action !== m.action) return { ...m, action: patch.action };
    if (m.kind === 'range' && patch.state !== undefined && patch.state !== m.state) return { ...m, state: patch.state };
    if (m.kind === 'section' && patch.label !== undefined) {
      const label = patch.label.slice(0, SECTION_LABEL_MAX);
      return label === m.label ? m : { ...m, label };
    }
    return m;
  });
}

export interface ActiveMarkers { ranges: RangeMarker[]; points: { marker: PointMarker; u: number }[] }

/** Ranges active at t and point markers whose envelope (spanOf) is still running; only markers inside [from, to). */
export function markersAt(ms: readonly Marker[], t: number, spanOf: (a: PointAction) => number, from = -Infinity, to = Infinity): ActiveMarkers {
  const ranges: RangeMarker[] = [];
  const points: { marker: PointMarker; u: number }[] = [];
  for (const m of ms) {
    if (m.kind === 'range') {
      if (m.t <= t && t < m.end && m.end > from && m.t < to) ranges.push(m);
    } else if (m.kind === 'point') {
      const u = t - m.t;
      const s = spanOf(m.action);
      if (s > 0 && u >= 0 && u < s && m.t >= from && m.t < to) points.push({ marker: m, u });
    }
  }
  return { ranges, points };
}

export function neighbourMarker(ms: readonly Marker[], t: number, dir: -1 | 1): Marker | null {
  if (dir > 0) return ms.find((m) => m.t > t + MERGE_EPS) ?? null;
  for (let i = ms.length - 1; i >= 0; i--) if (ms[i].t < t - MERGE_EPS) return ms[i];
  return null;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Detected sections as section-marker drafts, with the same start rule the SECTIONS lane draws. */
export function sectionsFromDetected(sections: readonly { start: number; label: string }[], tempo: Tempo | null, duration: number): Omit<SectionMarker, 'id'>[] {
  const out: Omit<SectionMarker, 'id'>[] = [];
  let last = -Infinity;
  sections.forEach((s, i) => {
    const raw = i === 0 ? 0 : tempo ? nearestBar(tempo, s.start) : s.start;
    const t = Math.min(Math.max(0, raw), duration);
    if (t <= last + MERGE_EPS || t >= duration) return;
    last = t;
    out.push({ kind: 'section', t, label: capital(s.label).slice(0, SECTION_LABEL_MAX) });
  });
  return out;
}

export function replaceSections(ms: readonly Marker[], drafts: readonly Omit<SectionMarker, 'id'>[]): Marker[] {
  return sortMarkers([...ms.filter((m) => m.kind !== 'section'), ...drafts.map((d): Marker => ({ ...d, id: newMarkerId() }))]);
}
```
  In `model/types.ts`: `import type { Marker } from './markers';`, add `markers: Marker[];` to `Project` (after `direction`) and `markers: [],` to `defaultProject`.
- [ ] **Step 4: Run the test, `npx tsc --noEmit` (fix any `Project` literal that lacks `markers`, preferably by spreading `defaultProject`), the full suite, `npm run build`, the ASCII/CRLF checks.**
- [ ] **Step 5: Commit** `feat: marker model with snapping, edit helpers and markersAt` (only `app/src/model/markers.ts`, `app/src/model/types.ts`, `app/tests/markers.test.ts` and any literal you had to fix).

---

### Task 2: Markers in the project file

**Files:**
- Modify: `app/src/project/enums.ts`, `app/src/project/load.ts`
- Test: `app/tests/projectLoad.test.ts` (append a `describe`)

**Interfaces:**
- Consumes: `POINT_ACTIONS`, `RANGE_STATES`, `MARKER_KINDS`, `SECTION_LABEL_MAX`, `MAX_MARKERS`, `sortMarkers`, `reseedMarkerIds`, `Marker`, `MarkerDraft` (Task 1).
- Produces: `enums.ts` re-exports `POINT_ACTIONS`, `RANGE_STATES`, `MARKER_KINDS` and adds `Exhaustive<PointAction, ...>`, `Exhaustive<RangeState, ...>`, `Exhaustive<MarkerKind, ...>` to `ENUMS_EXHAUSTIVE`. `sanitizeProject` returns `markers` cleaned per the spec; schema version stays 1 (`serializeProject` already writes `project` as is, so markers are saved; drafts use the same document).

- [ ] **Step 1: Write the failing test** (append to `app/tests/projectLoad.test.ts`; add `MARKER_KINDS, POINT_ACTIONS, RANGE_STATES` to the existing `../src/project/enums` import and add `import { newMarkerId, sortMarkers, type Marker } from '../src/model/markers';`):
```ts
describe('markers in projects', () => {
  const ms: Marker[] = [
    { id: 'k1', kind: 'point', t: 5, action: 'flash' },
    { id: 'k2', kind: 'range', t: 2, end: 4, state: 'freeze' },
    { id: 'k3', kind: 'section', t: 0, label: 'Intro' },
  ];
  it('round trips markers; old files and junk load as an empty list', () => {
    const p = { ...defaultProject, markers: sortMarkers(ms) };
    const r = roundTrip(p);
    if (!r.ok) throw new Error('should load');
    expect(r.project.markers).toEqual(p.markers);
    expect(sanitizeProject({}, new Set()).markers).toEqual([]);
    expect(sanitizeProject({ markers: 'nope' }, new Set()).markers).toEqual([]);
  });
  it('drops bad markers, clamps and sorts the rest', () => {
    const raw = [
      { id: 'a', kind: 'point', t: 9, action: 'explode' },
      { id: 'b', kind: 'wedge', t: 1 },
      { id: 'c', kind: 'point', t: -1, action: 'cut' },
      { id: 'd', kind: 'point', t: Infinity, action: 'cut' },
      { id: 'e', kind: 'range', t: 5, end: 5, state: 'drop' },
      { id: 'f', kind: 'range', t: 5, end: 4, state: 'drop' },
      { id: 'g', kind: 'range', t: 1, end: 3, state: 'sparkle' },
      { id: 'h', kind: 'section', t: 7, label: 42 },
      { id: 'i', kind: 'section', t: 3, label: 'x'.repeat(100) },
      { id: 'j', kind: 'point', t: 1e9, action: 'blank' },
      null, 'str', { id: 'k', kind: 'point', t: '3', action: 'cut' },
      { id: 'l', kind: 'range', t: 1, end: 2.5, state: 'blackout' },
    ];
    const out = sanitizeProject({ markers: raw }, new Set()).markers;
    expect(out.map((m) => m.id)).toEqual(['l', 'i', 'h', 'j']);
    expect(out[0]).toEqual({ id: 'l', kind: 'range', t: 1, end: 2.5, state: 'blackout' });
    expect(out[1].kind === 'section' ? out[1].label.length : -1).toBe(40);
    expect(out[2]).toEqual({ id: 'h', kind: 'section', t: 7, label: '' });
    expect(out[3]).toEqual({ id: 'j', kind: 'point', t: 86400, action: 'blank' });
  });
  it('regenerates missing, overlong and duplicate ids without stealing a valid one', () => {
    const out = sanitizeProject({ markers: [
      { kind: 'point', t: 1, action: 'cut' },
      { id: 'k1', kind: 'point', t: 2, action: 'cut' },
      { id: 'k1', kind: 'point', t: 3, action: 'cut' },
      { id: 'x'.repeat(65), kind: 'point', t: 4, action: 'cut' },
    ] }, new Set()).markers;
    const ids = out.map((m) => m.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids[1]).toBe('k1');
    for (const id of ids) expect(id.length).toBeLessThanOrEqual(64);
  });
  it('caps the list and reseeds the marker id counter', () => {
    const many = Array.from({ length: 2100 }, (_, i) => ({ id: `k${i + 1}`, kind: 'point', t: i, action: 'cut' }));
    expect(sanitizeProject({ markers: many }, new Set()).markers).toHaveLength(2000);
    sanitizeProject({ markers: [{ id: 'k9000', kind: 'point', t: 1, action: 'cut' }] }, new Set());
    expect(Number(newMarkerId().slice(1))).toBeGreaterThan(9000);
  });
  it('the enum lists cover every marker kind, action and state', () => {
    expect([...MARKER_KINDS]).toEqual(['point', 'range', 'section']);
    expect([...POINT_ACTIONS]).toEqual(['flash', 'cut', 'punch', 'next-line', 'blank']);
    expect([...RANGE_STATES]).toEqual(['breakdown', 'drop', 'blackout', 'freeze', 'spotlight']);
  });
});
```
- [ ] **Step 2: Run, expect FAIL** (`npx vitest run tests/projectLoad.test.ts`).
- [ ] **Step 3: Implement.**
  - `enums.ts`: `import { MARKER_KINDS, POINT_ACTIONS, RANGE_STATES, type MarkerKind, type PointAction, type RangeState } from '../model/markers';` then `export { MARKER_KINDS, POINT_ACTIONS, RANGE_STATES };`, append `Exhaustive<PointAction, typeof POINT_ACTIONS>, Exhaustive<RangeState, typeof RANGE_STATES>, Exhaustive<MarkerKind, typeof MARKER_KINDS>` to the tuple type and three more `true` values.
  - `load.ts`: import `MARKER_KINDS, POINT_ACTIONS, RANGE_STATES` from `./enums` and `MAX_MARKERS, SECTION_LABEL_MAX, reseedMarkerIds, sortMarkers, type Marker, type MarkerDraft` from `../model/markers`; add:
```ts
const MAX_T = 86400;
const validId = (v: unknown): v is string => typeof v === 'string' && v.length >= 1 && v.length <= 64;

function markers(v: unknown): Marker[] {
  if (!Array.isArray(v)) return [];
  const list = v.slice(0, 4 * MAX_MARKERS);
  // ids that are valid somewhere in the list are never handed out as fresh ids
  const taken = new Set(list.filter(isObj).map((e) => get(e, 'id')).filter(validId));
  const seen = new Set<string>();
  let n = 0;
  const fresh = () => { let id: string; do { id = `k${++n}`; } while (seen.has(id) || taken.has(id)); return id; };
  const out: Marker[] = [];
  for (const e of list) {
    if (out.length >= MAX_MARKERS) break;
    if (!isObj(e)) continue;
    const kind = oneOf(get(e, 'kind'), MARKER_KINDS, undefined);
    const t = get(e, 't');
    if (!kind || typeof t !== 'number' || !Number.isFinite(t) || t < 0) continue;
    const time = Math.min(t, MAX_T);
    let draft: MarkerDraft;
    if (kind === 'point') {
      const action = oneOf(get(e, 'action'), POINT_ACTIONS, undefined);
      if (!action) continue;
      draft = { kind, t: time, action };
    } else if (kind === 'range') {
      const state = oneOf(get(e, 'state'), RANGE_STATES, undefined);
      const end = get(e, 'end');
      if (!state || typeof end !== 'number' || !Number.isFinite(end) || !(end > t)) continue;
      const e2 = Math.min(end, MAX_T);
      if (!(e2 > time)) continue;
      draft = { kind, t: time, end: e2, state };
    } else {
      draft = { kind, t: time, label: str(get(e, 'label'), SECTION_LABEL_MAX, '') };
    }
    const rawId = get(e, 'id');
    const id = validId(rawId) && !seen.has(rawId) ? rawId : fresh();
    seen.add(id);
    out.push({ ...draft, id } as Marker);
  }
  return sortMarkers(out);
}
```
  and in `sanitizeProject` add `markers: markers(get(raw, 'markers')),` to the project literal and `reseedMarkerIds(project.markers);` after `reseedMappingIds(...)`.
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite (the existing round-trip test `expect(r.project).toEqual(defaultProject)` must still pass with `markers: []`), `npm run build`, ASCII/CRLF checks.**
- [ ] **Step 5: Commit** `feat: markers saved in the project file with defensive loading`.

---

### Task 3: Undo/redo history in the store

**Files:**
- Create: `app/src/state/history.ts`
- Modify: `app/src/state/store.ts`, `app/src/project/ingest.ts`
- Test: `app/tests/history.test.ts` (create), `app/tests/storeHistory.test.ts` (create)

**Interfaces:**
- Consumes: `Project`, `Tempo`, `clipWindow`, `formatBpm`.
- Produces (`state/history.ts`):
```ts
export interface Step { project: Project; label?: string }
export interface History { past: Step[]; future: Step[]; lastKey: string | null; lastAt: number }
export const HISTORY_LIMIT = 100; export const MERGE_MS = 500; export const GESTURE_PREFIX = 'gesture:';
export const EMPTY_HISTORY: History;
export interface RecordOpts { label?: string; key?: string }
export function changeKey(a: Project, b: Project): string;        // changed paths one level deep, sorted, comma-joined
export function defaultLabel(key: string): string | undefined;
export function record(h: History, prev: Project, next: Project, now: number, opts?: RecordOpts): History;
export function undo(h: History, current: Project): { history: History; project: Project } | null;
export function redo(h: History, current: Project): { history: History; project: Project } | null;
export function rebase(h: History, fn: (p: Project) => Project): History;
export function sanitizeMediaRefs(p: Project, mediaIds: ReadonlySet<string>): { project: Project; dropped: boolean };
export const DANGLING_NOTICE: string;
export function onGestureInterrupt(fn: () => void): () => void;  // returns the unregister function
export function interruptGestures(): void;
export function newGestureKey(): string;                          // 'gesture:<N>'
```
- Produces (`state/store.ts`):
```ts
export interface EditOpts { label?: string; key?: string; record?: boolean }
export function withTempo(p: Project, tempo: Tempo | null, duration: number | null): Project; // today's setTempo body, pure
// AppState changes:
updateProject: (fn: (p: Project) => Project, opts?: EditOpts) => void;
setOverride: (ratio: Ratio, patch: RatioOverride, opts?: EditOpts) => void;
clearOverride: (ratio: Ratio, keys: (keyof RatioOverride)[], opts?: EditOpts) => void;
history: History; undo: () => void; redo: () => void; clearHistory: () => void;
```

Rules (exact):
- `record`: `prev === next` -> return `h` unchanged. `key = opts.key ?? changeKey(prev, next)`. Merge when `h.past.length > 0 && h.lastKey === key && (key.startsWith(GESTURE_PREFIX) || now - h.lastAt <= MERGE_MS)`: keep `past` (the first snapshot of the run), clear `future`, set `lastKey = key`, `lastAt = now`. Otherwise push `{ project: prev, label: opts.label ?? defaultLabel(key) }`, drop the oldest beyond 100, clear `future`, set `lastKey`/`lastAt`.
- `undo`: pop the last past step, push `{ project: current, label: step.label }` onto `future`, return `step.project`, reset `lastKey = null`, `lastAt = -Infinity` (an edit right after an undo never merges). `redo` mirrors it.
- Store: `updateProject`, `setOverride`, `clearOverride` record (unless `opts.record === false`); updates that return the same project reference record nothing. `setTempo(tempo, true)` (user) records with label `Changed tempo`; `setTempo(tempo)` (analysis) does NOT record and instead `rebase`s every stored snapshot with the same `withTempo` change, so a later undo never brings back the old tempo. `removeMedia`, `updateMedia`, `addMedia`, stems, audio, ratio, grid, tab and lane mutes are not recorded. `applyLoaded` and `beginNewTrack` reset `history` to `EMPTY_HISTORY`; `setAnalysis` does not touch it. `ingestTrack`'s automatic fit/title `updateProject` passes `{ record: false }`.
- `undo()`/`redo()`: no-op while `exporting`; call `interruptGestures()` first; restore via `sanitizeMediaRefs(project, ids of s.media)`; when something was dropped also set `notice: DANGLING_NOTICE, noticeKind: 'warning'`.
- Dirty: unchanged code (`project !== cleanProject` by reference), so undoing back to the saved snapshot is clean again.

- [ ] **Step 1: Write the failing tests.** `app/tests/history.test.ts`:
```ts
import { describe, it, expect, vi } from 'vitest';
import { defaultProject, type Project } from '../src/model/types';
import {
  changeKey, defaultLabel, EMPTY_HISTORY, HISTORY_LIMIT, interruptGestures, newGestureKey, onGestureInterrupt, rebase, record, redo,
  sanitizeMediaRefs, undo,
} from '../src/state/history';

const p0 = defaultProject;
const withTitle = (p: Project, title: string): Project => ({ ...p, text: { ...p.text, title } });
const withDarken = (p: Project, darken: number): Project => ({ ...p, dials: { ...p.dials, darken } });

describe('changeKey and labels', () => {
  it('names the changed fields one level deep', () => {
    expect(changeKey(p0, withTitle(p0, 'A'))).toBe('text.title');
    expect(changeKey(p0, withDarken(withTitle(p0, 'A'), 0.5))).toBe('dials.darken,text.title');
    expect(changeKey(p0, { ...p0, layoutId: 'poster' })).toBe('layoutId');
    expect(changeKey(p0, { ...p0, markers: [] })).toBe('markers');
  });
  it('has default labels for common edits', () => {
    expect(defaultLabel('text.title')).toBe('Edited title');
    expect(defaultLabel('dials.darken')).toBe('Changed Darken');
    expect(defaultLabel('reaction.mappings,reaction.preset')).toBe('Changed reactions');
    expect(defaultLabel('accent,layoutId')).toBeUndefined();
  });
});

describe('record, undo, redo', () => {
  it('pushes the previous project and clears redo', () => {
    const p1 = withTitle(p0, 'A');
    const h = record(EMPTY_HISTORY, p0, p1, 1000);
    expect(h.past).toEqual([{ project: p0, label: 'Edited title' }]);
    const u = undo(h, p1)!;
    expect(u.history.future).toHaveLength(1);
    expect(record(u.history, p0, withDarken(p0, 0.1), 5000).future).toEqual([]);
  });
  it('records nothing when the project reference is unchanged', () => {
    expect(record(EMPTY_HISTORY, p0, p0, 0)).toBe(EMPTY_HISTORY);
  });
  it('merges edits of the same field within 500 ms of the last one, keeping the first snapshot', () => {
    const a = withTitle(p0, 'A'), b = withTitle(a, 'AB'), c = withTitle(b, 'ABC');
    let h = record(EMPTY_HISTORY, p0, a, 1000);
    h = record(h, a, b, 1400);
    h = record(h, b, c, 1850);
    expect(h.past).toHaveLength(1);
    expect(h.past[0].project).toBe(p0);
    expect(record(h, c, withTitle(c, 'X'), 2351).past).toHaveLength(2);
  });
  it('does not merge different fields or different explicit keys', () => {
    const a = withTitle(p0, 'A');
    let h = record(EMPTY_HISTORY, p0, a, 0);
    h = record(h, a, withDarken(a, 0.2), 100);
    expect(h.past).toHaveLength(2);
    expect(record(h, p0, withTitle(p0, 'Q'), 150, { key: 'other' }).past).toHaveLength(3);
  });
  it('a gesture key merges however long the gesture takes', () => {
    const key = newGestureKey();
    let h = record(EMPTY_HISTORY, p0, withDarken(p0, 0.1), 0, { key, label: 'Moved marker' });
    h = record(h, withDarken(p0, 0.1), withDarken(p0, 0.2), 5000, { key, label: 'Moved marker' });
    expect(h.past).toEqual([{ project: p0, label: 'Moved marker' }]);
  });
  it('keeps at most 100 steps, dropping the oldest', () => {
    let h = EMPTY_HISTORY;
    let cur = p0;
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) { const next = withDarken(cur, i / 1000); h = record(h, cur, next, i * 1000); cur = next; }
    expect(h.past).toHaveLength(100);
    expect(h.past[0].project).not.toBe(p0);
  });
  it('undo and redo move steps between the stacks', () => {
    const a = withTitle(p0, 'A');
    const h = record(EMPTY_HISTORY, p0, a, 0, { label: 'Edited title' });
    const u = undo(h, a)!;
    expect(u.project).toBe(p0);
    expect(u.history.past).toEqual([]);
    expect(u.history.future).toEqual([{ project: a, label: 'Edited title' }]);
    const r = redo(u.history, p0)!;
    expect(r.project).toBe(a);
    expect(r.history.past).toEqual([{ project: p0, label: 'Edited title' }]);
    expect(undo(EMPTY_HISTORY, p0)).toBeNull();
    expect(redo(EMPTY_HISTORY, p0)).toBeNull();
  });
  it('an edit of the same field right after an undo is a new step', () => {
    const a = withTitle(p0, 'A'), b = withTitle(a, 'AB');
    let h = record(EMPTY_HISTORY, p0, a, 0);
    h = record(h, a, withDarken(a, 0.1), 2000);
    h = undo(h, withDarken(a, 0.1))!.history;
    h = record(h, a, b, 2100);
    expect(h.past).toHaveLength(2);
    expect(h.future).toEqual([]);
  });
  it('rebase rewrites every snapshot in both stacks', () => {
    const a = withTitle(p0, 'A'), b = withTitle(a, 'B');
    let h = record(EMPTY_HISTORY, p0, a, 0);
    h = record(h, a, b, 1000);
    h = undo(h, b)!.history;
    const tempo = { bpm: 128, offset: 0 };
    const rb = rebase(h, (p) => ({ ...p, tempo }));
    expect(rb.past.every((s) => s.project.tempo === tempo)).toBe(true);
    expect(rb.future.every((s) => s.project.tempo === tempo)).toBe(true);
    expect(rebase(EMPTY_HISTORY, (p) => p)).toBe(EMPTY_HISTORY);
  });
  it('sanitizeMediaRefs drops references to media that left the session', () => {
    const p = { ...p0, background: { ...p0.background, mediaId: 'gone' }, cuts: { ...p0.cuts, pool: ['a', 'gone', 'b'] } };
    const r = sanitizeMediaRefs(p, new Set(['a', 'b']));
    expect(r.dropped).toBe(true);
    expect(r.project.background.mediaId).toBeNull();
    expect(r.project.cuts.pool).toEqual(['a', 'b']);
    const ok = { ...p0, background: { ...p0.background, mediaId: 'a' } };
    expect(sanitizeMediaRefs(ok, new Set(['a'])).project).toBe(ok);
    expect(sanitizeMediaRefs(ok, new Set(['a'])).dropped).toBe(false);
  });
  it('interruptGestures calls the registered enders until they unregister', () => {
    const fn = vi.fn();
    const off = onGestureInterrupt(fn);
    interruptGestures();
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    interruptGestures();
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
```
  `app/tests/storeHistory.test.ts`:
```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useStore } from '../src/state/store';
import { defaultProject } from '../src/model/types';
import { DANGLING_NOTICE, EMPTY_HISTORY, onGestureInterrupt } from '../src/state/history';

vi.mock('../src/media/sources', async (orig) => ({ ...(await orig<typeof import('../src/media/sources')>()), releaseMedia: vi.fn(), retainMedia: vi.fn() }));

const NONE: never[] = [];
let now = 1_000_000;
beforeEach(() => {
  now = 1_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  useStore.setState({
    project: defaultProject, cleanProject: defaultProject, history: EMPTY_HISTORY, media: NONE, cleanMedia: NONE, audio: null, analysis: null,
    exporting: false, notice: null, tempoUserEdited: false, projectName: '', cleanName: '', stems: {}, cleanStemFiles: {},
  });
});
const st = () => useStore.getState();
const setTitle = (title: string) => st().updateProject((p) => ({ ...p, text: { ...p.text, title } }));
const view = { ratio: '9:16' as const, grid: 'bars' as const, mutedLanes: { kick: false, snare: false, hat: false } };

describe('history in the store', () => {
  it('every project edit is a step and the stacks follow undo and redo', () => {
    setTitle('A');
    now += 1000;
    st().updateProject((p) => ({ ...p, accent: '#000000' }));
    expect(st().history.past).toHaveLength(2);
    st().undo();
    expect(st().project.accent).toBe(defaultProject.accent);
    expect(st().history.past).toHaveLength(1);
    expect(st().history.future).toHaveLength(1);
    st().redo();
    expect(st().project.accent).toBe('#000000');
  });
  it('records setOverride and clearOverride', () => {
    st().setOverride('16:9', { darken: 0.9 });
    now += 1000;
    st().clearOverride('16:9', ['darken']);
    expect(st().history.past).toHaveLength(2);
    st().undo();
    expect(st().project.overrides['16:9']).toEqual({ darken: 0.9 });
  });
  it('merges typing within 500 ms into one step', () => {
    setTitle('A'); now += 200; setTitle('AB'); now += 200; setTitle('ABC');
    expect(st().history.past).toHaveLength(1);
    st().undo();
    expect(st().project.text.title).toBe(defaultProject.text.title);
  });
  it('skips no-op updates and updates marked record: false; keeps labels', () => {
    st().updateProject((p) => p);
    st().updateProject((p) => ({ ...p, accent: '#111111' }), { record: false });
    expect(st().history.past).toHaveLength(0);
    st().updateProject((p) => ({ ...p, accent: '#222222' }), { label: 'Moved marker' });
    expect(st().history.past[0].label).toBe('Moved marker');
  });
  it('a user tempo edit is a step; the analysis tempo is not and survives undo', () => {
    setTitle('A');
    now += 1000;
    st().setTempo({ bpm: 128, offset: 0 });
    expect(st().history.past).toHaveLength(1);
    st().undo();
    expect(st().project.text.title).toBe(defaultProject.text.title);
    expect(st().project.tempo).toEqual({ bpm: 128, offset: 0 });
    st().redo();
    expect(st().project.text.title).toBe('A');
    expect(st().project.tempo).toEqual({ bpm: 128, offset: 0 });
    now += 1000;
    st().setTempo({ bpm: 100, offset: 0 }, true);
    expect(st().history.past).toHaveLength(2);
    expect(st().history.past[1].label).toBe('Changed tempo');
  });
  it('opening a project and starting a new track clear the history; a fresh analysis does not', () => {
    setTitle('A');
    st().setAnalysis({} as never);
    expect(st().history.past).toHaveLength(1);
    st().beginNewTrack();
    expect(st().history).toEqual(EMPTY_HISTORY);
    setTitle('B');
    st().applyLoaded({ project: defaultProject, name: 'x', view, audio: null, media: [] });
    expect(st().history).toEqual(EMPTY_HISTORY);
  });
  it('undoing back to the saved project is clean again', () => {
    st().markClean();
    setTitle('A');
    expect(st().dirty).toBe(true);
    st().undo();
    expect(st().dirty).toBe(false);
  });
  it('undo after a media item was removed drops dangling references and shows a notice', () => {
    st().addMedia([{ id: 'a', name: 'a.png', kind: 'image', tags: [] } as never]);
    st().updateProject((p) => ({ ...p, background: { ...p.background, mediaId: 'a' }, cuts: { ...p.cuts, pool: ['a'] } }));
    now += 1000;
    setTitle('A');
    st().removeMedia('a');
    st().undo();
    expect(st().project.text.title).toBe(defaultProject.text.title);
    expect(st().project.background.mediaId).toBeNull();
    expect(st().project.cuts.pool).toEqual([]);
    expect(st().notice).toBe(DANGLING_NOTICE);
    expect(st().noticeKind).toBe('warning');
  });
  it('undo and redo do nothing while exporting', () => {
    setTitle('A');
    useStore.setState({ exporting: true });
    st().undo();
    expect(st().project.text.title).toBe('A');
  });
  it('undo ends a gesture in progress first; clearHistory empties the stacks', () => {
    const ended = vi.fn();
    const off = onGestureInterrupt(ended);
    setTitle('A');
    st().undo();
    expect(ended).toHaveBeenCalledTimes(1);
    off();
    setTitle('B');
    st().clearHistory();
    expect(st().history).toEqual(EMPTY_HISTORY);
  });
});
```
- [ ] **Step 2: Run both, expect FAIL.**
- [ ] **Step 3: Implement** `app/src/state/history.ts`:
```ts
import type { Project } from '../model/types';

export interface Step { project: Project; label?: string }
export interface History { past: Step[]; future: Step[]; lastKey: string | null; lastAt: number }
export const HISTORY_LIMIT = 100;
export const MERGE_MS = 500;
export const GESTURE_PREFIX = 'gesture:';
export const EMPTY_HISTORY: History = Object.freeze({ past: [], future: [], lastKey: null, lastAt: -Infinity }) as History;
export interface RecordOpts { label?: string; key?: string }
export const DANGLING_NOTICE = 'Undo restored settings that used removed media; those references were cleared.';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The changed paths between two projects, one level deep, sorted and comma-joined (for example "dials.darken,text.title"). */
export function changeKey(a: Project, b: Project): string {
  const ra = a as unknown as Rec, rb = b as unknown as Rec;
  const out: string[] = [];
  for (const k of new Set([...Object.keys(ra), ...Object.keys(rb)])) {
    const av = ra[k], bv = rb[k];
    if (av === bv) continue;
    if (isRec(av) && isRec(bv)) {
      const before = out.length;
      for (const s of new Set([...Object.keys(av), ...Object.keys(bv)])) if (av[s] !== bv[s]) out.push(`${k}.${s}`);
      if (out.length === before) out.push(k);
    } else out.push(k);
  }
  return out.sort().join(',');
}

const FIELD_LABELS: Record<string, string> = {
  'text.title': 'Edited title', 'text.artist': 'Edited artist', 'text.smallCaps': 'Edited small caps', 'text.key': 'Edited key',
  'text.tempo': 'Edited tempo text', 'text.showTempo': 'Toggled tempo text',
  'dials.darken': 'Changed Darken', 'dials.textScale': 'Changed text scale', 'dials.position': 'Changed position',
  'clip.start': 'Moved clip', 'clip.length': 'Changed clip length',
  'background.mediaId': 'Changed background', 'background.focus': 'Moved focus',
};
const TOP_LABELS: Record<string, string> = {
  text: 'Edited text', dials: 'Changed dials', layoutId: 'Changed layout', typefaceId: 'Changed typeface', waveformStyle: 'Changed waveform',
  waveformSource: 'Changed waveform source', accent: 'Changed accent', overrides: 'Changed ratio settings', clip: 'Changed clip',
  background: 'Changed background', tempo: 'Changed tempo', reaction: 'Changed reactions', textAlternates: 'Edited alternate lines',
  waveRange: 'Changed waveform range', cuts: 'Changed cuts', direction: 'Changed direction', markers: 'Edited markers',
};
const own = (o: Record<string, string>, k: string) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

export function defaultLabel(key: string): string | undefined {
  const exact = own(FIELD_LABELS, key);
  if (exact) return exact;
  const tops = new Set(key.split(',').map((p) => p.split('.')[0]));
  return tops.size === 1 ? own(TOP_LABELS, [...tops][0]) : undefined;
}

export function record(h: History, prev: Project, next: Project, now: number, opts: RecordOpts = {}): History {
  if (prev === next) return h;
  const key = opts.key ?? changeKey(prev, next);
  if (h.past.length > 0 && h.lastKey === key && (key.startsWith(GESTURE_PREFIX) || now - h.lastAt <= MERGE_MS)) {
    return { past: h.past, future: [], lastKey: key, lastAt: now };
  }
  const label = opts.label ?? defaultLabel(key);
  const past = [...h.past, label === undefined ? { project: prev } : { project: prev, label }];
  if (past.length > HISTORY_LIMIT) past.splice(0, past.length - HISTORY_LIMIT);
  return { past, future: [], lastKey: key, lastAt: now };
}

const moved = (project: Project, label: string | undefined): Step => (label === undefined ? { project } : { project, label });

export function undo(h: History, current: Project): { history: History; project: Project } | null {
  const step = h.past[h.past.length - 1];
  if (!step) return null;
  return { project: step.project, history: { past: h.past.slice(0, -1), future: [...h.future, moved(current, step.label)], lastKey: null, lastAt: -Infinity } };
}

export function redo(h: History, current: Project): { history: History; project: Project } | null {
  const step = h.future[h.future.length - 1];
  if (!step) return null;
  return { project: step.project, history: { past: [...h.past, moved(current, step.label)], future: h.future.slice(0, -1), lastKey: null, lastAt: -Infinity } };
}

/** Applies a change that is not an undo step (the analysis tempo) to every stored snapshot, so undo never reverts it. */
export function rebase(h: History, fn: (p: Project) => Project): History {
  if (h.past.length === 0 && h.future.length === 0) return h;
  const map = (s: Step): Step => ({ ...s, project: fn(s.project) });
  return { ...h, past: h.past.map(map), future: h.future.map(map) };
}

export function sanitizeMediaRefs(p: Project, mediaIds: ReadonlySet<string>): { project: Project; dropped: boolean } {
  const bgGone = p.background.mediaId !== null && !mediaIds.has(p.background.mediaId);
  const pool = p.cuts.pool.filter((id) => mediaIds.has(id));
  const poolGone = pool.length !== p.cuts.pool.length;
  if (!bgGone && !poolGone) return { project: p, dropped: false };
  return {
    project: { ...p, background: bgGone ? { ...p.background, mediaId: null } : p.background, cuts: poolGone ? { ...p.cuts, pool } : p.cuts },
    dropped: true,
  };
}

const enders = new Set<() => void>();
export function onGestureInterrupt(fn: () => void): () => void {
  enders.add(fn);
  return () => { enders.delete(fn); };
}
export function interruptGestures(): void { for (const fn of [...enders]) fn(); }
let gestureSeq = 0;
export const newGestureKey = () => `${GESTURE_PREFIX}${++gestureSeq}`;
```
  `store.ts` changes:
```ts
import { EMPTY_HISTORY, DANGLING_NOTICE, interruptGestures, rebase, record, redo as redoStep, sanitizeMediaRefs, undo as undoStep, type History } from './history';

export interface EditOpts { label?: string; key?: string; record?: boolean }

/** The tempo change setTempo makes (re-snapped clip start, automatic tempo text), as a pure function. */
export function withTempo(p: Project, tempo: Tempo | null, duration: number | null): Project {
  let project: Project = { ...p, tempo };
  if (duration !== null && project.clip.length !== 'full') project = { ...project, clip: { ...project.clip, start: clipWindow(project, duration).start } };
  if (tempo && project.text.tempoAuto) project = { ...project, text: { ...project.text, tempo: `${formatBpm(tempo.bpm)} BPM` } };
  return project;
}
```
  In `AppState`: change the three edit signatures to take `opts?: EditOpts` and add `history: History; undo: () => void; redo: () => void; clearHistory: () => void;`. Change `create<AppState>((set) => ...)` to `create<AppState>((set, get) => { ... })` with these helpers in scope:
```ts
  const commit = (s: AppState, next: Project, opts: EditOpts = {}): Partial<AppState> | AppState => {
    if (next === s.project) return s;
    if (opts.record === false) return { project: next };
    return { project: next, history: record(s.history, s.project, next, Date.now(), opts) };
  };
  const restore = (s: AppState, r: { history: History; project: Project } | null): Partial<AppState> | AppState => {
    if (!r) return s;
    const { project, dropped } = sanitizeMediaRefs(r.project, new Set(s.media.map((m) => m.id)));
    return dropped ? { project, history: r.history, notice: DANGLING_NOTICE, noticeKind: 'warning' } : { project, history: r.history };
  };
```
  and:
```ts
  updateProject: (fn, opts) => set((s) => commit(s, fn(s.project), opts)),
  setOverride: (ratio, patch, opts) => set((s) => commit(s, { ...s.project, overrides: { ...s.project.overrides, [ratio]: { ...s.project.overrides[ratio], ...patch } } }, opts)),
  clearOverride: (ratio, keys, opts) => set((s) => {
    const next = { ...s.project.overrides[ratio] };
    for (const k of keys) delete next[k];
    const overrides = { ...s.project.overrides };
    if (Object.keys(next).length === 0) delete overrides[ratio]; else overrides[ratio] = next;
    return commit(s, { ...s.project, overrides }, opts);
  }),
  history: EMPTY_HISTORY,
  undo: () => { if (get().exporting) return; interruptGestures(); set((s) => restore(s, undoStep(s.history, s.project))); },
  redo: () => { if (get().exporting) return; interruptGestures(); set((s) => restore(s, redoStep(s.history, s.project))); },
  clearHistory: () => set({ history: EMPTY_HISTORY }),
  setTempo: (tempo, userEdited = false) => set((s) => {
    const apply = (p: Project) => withTempo(p, tempo, s.audio ? s.audio.duration : null);
    const project = apply(s.project);
    const history = userEdited ? record(s.history, s.project, project, Date.now(), { label: 'Changed tempo' }) : rebase(s.history, apply);
    return { project, history, tempoUserEdited: userEdited || s.tempoUserEdited };
  }),
```
  `beginNewTrack` and `applyLoaded` also return `history: EMPTY_HISTORY`. Leave `removeMedia`, `updateMedia`, stems and view setters unrecorded. In `project/ingest.ts` change `store.updateProject((p) => { ... })` to pass `{ record: false }` as the second argument.
- [ ] **Step 4: Run the two tests, `npx tsc --noEmit`, the full suite (existing `store.test.ts` tests for setTempo, beginNewTrack and dirty must stay green), `npm run build`, ASCII/CRLF checks.**
- [ ] **Step 5: Commit** `feat: undo and redo history in the store`.

---

### Task 4: Undo/Redo buttons, shortcuts and edit labels

**Files:**
- Create: `app/src/ui/shortcuts.ts`, `app/src/ui/historyLabels.ts`, `app/src/ui/useHistoryShortcuts.ts`
- Modify: `app/src/ui/Header.tsx`, `app/src/ui/shell.css`, `app/src/App.tsx`, `app/src/ui/panels/DirectPanel.tsx`, `app/src/ui/timeline/Timeline.tsx` (clip grip), `app/src/ui/preview/Preview.tsx` (focus drag)
- Test: `app/tests/shortcuts.test.ts` (create)

**Interfaces:**
- Consumes: `History`, `newGestureKey` (Task 3), store `undo`/`redo`/`history`/`exporting`, `EditOpts`.
- Produces:
```ts
// ui/shortcuts.ts
export interface KeyLike { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }
export interface TargetLike { tagName?: string; isContentEditable?: boolean }
export function historyShortcut(e: KeyLike): 'undo' | 'redo' | null; // Ctrl/Cmd+Z undo; Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y redo; Alt never
export function isTextEntry(el: TargetLike | null | undefined): boolean; // INPUT, TEXTAREA, SELECT or contenteditable
// ui/historyLabels.ts
export function historyButton(kind: 'undo' | 'redo', h: History): { text: string; title: string; disabled: boolean };
// ui/useHistoryShortcuts.ts
export function useHistoryShortcuts(): void;
```

- [ ] **Step 1: Write the failing test** `app/tests/shortcuts.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { historyShortcut, isTextEntry } from '../src/ui/shortcuts';
import { historyButton } from '../src/ui/historyLabels';
import { EMPTY_HISTORY } from '../src/state/history';
import { defaultProject } from '../src/model/types';

const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });

describe('history shortcuts', () => {
  it('maps Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y (and Cmd)', () => {
    expect(historyShortcut(key('z', { ctrlKey: true }))).toBe('undo');
    expect(historyShortcut(key('Z', { ctrlKey: true, shiftKey: true }))).toBe('redo');
    expect(historyShortcut(key('y', { ctrlKey: true }))).toBe('redo');
    expect(historyShortcut(key('z', { metaKey: true }))).toBe('undo');
    expect(historyShortcut(key('z'))).toBeNull();
    expect(historyShortcut(key('z', { ctrlKey: true, altKey: true }))).toBeNull();
    expect(historyShortcut(key('x', { ctrlKey: true }))).toBeNull();
  });
  it('treats inputs, text areas, selects and contenteditable as text entry', () => {
    expect(isTextEntry({ tagName: 'INPUT' })).toBe(true);
    expect(isTextEntry({ tagName: 'textarea' })).toBe(true);
    expect(isTextEntry({ tagName: 'SELECT' })).toBe(true);
    expect(isTextEntry({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isTextEntry({ tagName: 'BUTTON' })).toBe(false);
    expect(isTextEntry({ tagName: 'CANVAS' })).toBe(false);
    expect(isTextEntry(null)).toBe(false);
  });
});

describe('historyButton', () => {
  it('shows the count, greys out at zero and names the step in the tooltip', () => {
    expect(historyButton('undo', EMPTY_HISTORY)).toEqual({ text: 'Undo 0', title: 'Undo', disabled: true });
    const h = { ...EMPTY_HISTORY, past: [{ project: defaultProject }, { project: defaultProject, label: 'Moved marker' }], future: [{ project: defaultProject }] };
    expect(historyButton('undo', h)).toEqual({ text: 'Undo 2', title: 'Undo: Moved marker', disabled: false });
    expect(historyButton('redo', h)).toEqual({ text: 'Redo 1', title: 'Redo', disabled: false });
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
  `ui/shortcuts.ts`:
```ts
export interface KeyLike { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }
export interface TargetLike { tagName?: string; isContentEditable?: boolean }

export function historyShortcut(e: KeyLike): 'undo' | 'redo' | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const k = e.key.toLowerCase();
  if (k === 'z') return e.shiftKey ? 'redo' : 'undo';
  if (k === 'y' && !e.shiftKey) return 'redo';
  return null;
}

/** Keyboard shortcuts are ignored while a text field or input has focus. */
export function isTextEntry(el: TargetLike | null | undefined): boolean {
  if (!el || typeof el.tagName !== 'string') return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}
```
  `ui/historyLabels.ts`:
```ts
import type { History } from '../state/history';

export function historyButton(kind: 'undo' | 'redo', h: History): { text: string; title: string; disabled: boolean } {
  const stack = kind === 'undo' ? h.past : h.future;
  const name = kind === 'undo' ? 'Undo' : 'Redo';
  const label = stack[stack.length - 1]?.label;
  return { text: `${name} ${stack.length}`, title: label ? `${name}: ${label}` : name, disabled: stack.length === 0 };
}
```
  `ui/useHistoryShortcuts.ts`:
```ts
import { useEffect } from 'react';
import { useStore } from '../state/store';
import { historyShortcut, isTextEntry } from './shortcuts';

/** Ctrl+Z undoes, Ctrl+Shift+Z and Ctrl+Y redo, from any tab; text fields keep their own undo. */
export function useHistoryShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = historyShortcut(e);
      if (!action || isTextEntry(e.target as HTMLElement | null)) return;
      e.preventDefault();
      const s = useStore.getState();
      if (action === 'undo') s.undo(); else s.redo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
```
  `App.tsx`: call `useHistoryShortcuts();` next to `useTransportSync();`.
  `Header.tsx`:
```tsx
import { useStore } from '../state/store';
import { formatTime } from '../model/format';
import { ProjectBar } from './ProjectBar';
import { historyButton } from './historyLabels';

export function Header() {
  const audio = useStore((s) => s.audio);
  const history = useStore((s) => s.history);
  const exporting = useStore((s) => s.exporting);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const u = historyButton('undo', history), r = historyButton('redo', history);
  return (
    <header className="header">
      <h1>Reel Maker</h1>
      <ProjectBar />
      <div className="hist" role="group" aria-label="Undo and redo">
        <button className="hbtn" disabled={u.disabled || exporting} title={u.title} onClick={(e) => { undo(); e.currentTarget.blur(); }}>{u.text}</button>
        <button className="hbtn" disabled={r.disabled || exporting} title={r.title} onClick={(e) => { redo(); e.currentTarget.blur(); }}>{r.text}</button>
      </div>
      {audio && <span className="meta">{audio.fileName}{' \u00b7 '}{formatTime(audio.duration)}</span>}
      <span className={`status ${audio ? 'ok' : ''}`}><i />{audio ? 'Nominal' : 'Offline'}</span>
    </header>
  );
}
```
  `shell.css` (append): `.header .hist { flex: none; display: flex; gap: var(--space-2); }`
  Labels and gestures at call sites:
  - `DirectPanel.tsx`: `apply` passes `{ label: 'Changed reaction preset' }`; the DialCard `onAdd`/`onEdit`/`onRemove` updates pass `{ label: \`Changed ${d.label}\` }` (so a Darken edit reads "Changed Overlay darkness"; keep the DIALS labels as they are).
  - `Timeline.tsx` clip grip: import `newGestureKey` from `../../state/history`, add `const gripKey = useRef('');`, set `gripKey.current = newGestureKey();` in the grip `onPointerDown`, and call `updateProject(fn, { key: gripKey.current, label: 'Moved clip' })` in its `onPointerMove`, so one drag is one step however slow.
  - `Preview.tsx` focus drag: import `newGestureKey` from `../../state/history`, add `key: string` to the drag ref object (set with `newGestureKey()` in `onDown`) and call `setOverride(r, { focus: ... }, { key: drag.current.key, label: 'Moved focus' })`.
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`, ASCII/CRLF checks. Browser check:** load the synthetic track; the header shows "Undo 0" and "Redo 0" greyed. Edit the title in the Text tab (type a few letters quickly): Undo becomes 1 (one merged step) with tooltip "Undo: Edited title". Click outside the field, press Ctrl+Z: the title returns and Redo shows 1; Ctrl+Y brings it back. While the title field has focus Ctrl+Z is the browser's own text undo (the header count does not change). Change Overlay darkness in the Style tab and a mapping in Direct and undo both. Drag the clip grip slowly for 2 s: one step "Moved clip". Save the project, edit, undo: the unsaved dot clears.
- [ ] **Step 5: Commit** `feat: Undo and Redo buttons, keyboard shortcuts and step labels`.

---

### Task 5: Marker effects on the picture

**Files:**
- Create: `app/src/reaction/markerEffects.ts`
- Modify: `app/src/reaction/evaluate.ts`, `app/src/engine/frameState.ts`, `app/src/renderer/scene.ts`
- Test: `app/tests/markerEffects.test.ts` (create)

**Interfaces:**
- Consumes: `markersAt`, `quarterBeat`, `Marker`, `PointMarker`, `RangeMarker`, `RangeState`, `PointAction` (Task 1), `DIAL_LIMIT`.
- Produces (`reaction/evaluate.ts`):
```ts
export interface MarkerSignals { pulses: readonly number[]; nextLines: number }
export const NO_MARKER_SIGNALS: MarkerSignals;
export function reactionAt(reaction: Reaction, analysis: AnalysisResult | null, tempo: Tempo | null, alternateCount: number, t: number, clipStart?: number, marks?: MarkerSignals): Modulation;
```
  `reactionAt` returns `ZERO_MODULATION` only when there is no analysis AND no pulses AND no next lines; text swap index = `(swapCount ?? 0 when analysis and textSwap != 'off', else 0) + marks.nextLines` modulo `alternateCount + 1` when `alternateCount > 0`.
- Produces (`reaction/markerEffects.ts`):
```ts
export interface RangeLook { darkenAdd: number; zoomAdd: number; waveMul: number; textMul: number; black: number; freeze: number }
export const NEUTRAL_LOOK: RangeLook;
export const POINT_RECIPES: Record<PointAction, { peak: number; span: number }>;
export const RANGE_RECIPES: Record<RangeState, RangeLook>;
export interface PointEnvelopes { flash: number; zoom: number; blank: number }
export interface MarkerEffects { look: RangeLook; env: PointEnvelopes; signals: MarkerSignals }
export const NO_EFFECTS: MarkerEffects;
export const envelopeSpan: (a: PointAction) => number;
export function rangeWeight(r: RangeMarker, t: number, tempo: Tempo | null): number;
export function rangeLook(ranges: readonly RangeMarker[], t: number, tempo: Tempo | null): RangeLook;
export function pointEnvelopes(points: readonly { marker: PointMarker; u: number }[]): PointEnvelopes;
export function nextLineCount(ms: readonly Marker[], t: number, from: number, to: number): number;
export function pulseTimes(ms: readonly Marker[], from: number, to: number): number[];
export function markerSignals(ms: readonly Marker[], t: number, from: number, to: number): MarkerSignals;
export function markerEffects(ms: readonly Marker[], t: number, tempo: Tempo | null, from: number, to: number): MarkerEffects;
```
- Produces: `FrameState.blank: number` (0..1); `scene.ts` exports `fadeCommands(cmds: DrawCmd[], k: number): DrawCmd[]` and `buildLayoutCommands` multiplies every layout command alpha (text, waveform and the layout's own boxes and lines, which move together with them) by `1 - fs.blank` when `fs.blank > 0` (returns the same array when 0).

frameState composition (exact; with no markers it reproduces today's numbers bit for bit):
```ts
const fx = markerEffects(project.markers, t, project.tempo, w.start, w.start + clipDur);
const mod = reactionAt(project.reaction, analysis, project.tempo, usableAlternates(project).length, t, w.start, fx.signals);
const L = fx.look, e = fx.env, live = 1 - L.freeze;
const darken0 = clamp(d.darken + L.darkenAdd + live * mod.deltas.darken, 0, 1);
darken = darken0 + (1 - darken0) * L.black;
textScale = clamp(d.textScale * L.textMul + live * mod.deltas.textScale, 0.5, 2);
flash = clamp(live * (mod.deltas.flash + e.flash), 0, DIAL_LIMIT.flash);
zoom = clamp(L.zoomAdd + live * (mod.deltas.zoom + e.zoom), 0, DIAL_LIMIT.zoom);
waveGain = clamp(L.waveMul + live * mod.deltas.waveGain, 0.5, 2);
textNudge = clamp(live * mod.deltas.textNudge, 0, DIAL_LIMIT.textNudge);
blank = clamp(live * e.blank, 0, 1);
textSwapIndex = mod.textSwapIndex;
```

- [ ] **Step 1: Write the failing test** `app/tests/markerEffects.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { frameState } from '../src/engine/frameState';
import { defaultProject, type Mapping, type Project } from '../src/model/types';
import type { Marker, PointAction, RangeState } from '../src/model/markers';
import { nextLineCount, POINT_RECIPES, pulseTimes, RANGE_RECIPES, rangeWeight } from '../src/reaction/markerEffects';
import { DIAL_LIMIT, reactionAt } from '../src/reaction/evaluate';
import { buildLayoutCommands, fadeCommands } from '../src/renderer/scene';
import type { AnalysisResult } from '../src/analysis/types';

const tempo = { bpm: 120, offset: 0 }; // beat 0.5 s, quarter beat 0.125 s, bar 2 s
const base: Project = { ...defaultProject, tempo, clip: { start: 0, length: 'full' }, reaction: { preset: 'off', mappings: [], textSwap: 'off' } };
const withMarkers = (markers: Marker[], p: Project = base): Project => ({ ...p, markers });
const fs = (p: Project, t: number, a: AnalysisResult | null = null) => frameState(t, p, '9:16', 100, a);
const pt = (t: number, action: PointAction): Marker => ({ id: `p${t}${action}`, kind: 'point', t, action });
const rg = (t: number, end: number, state: RangeState): Marker => ({ id: `r${t}${state}`, kind: 'range', t, end, state });
const kickAt12 = {
  hits: { kick: [{ t: 12, strength: 1 }], snare: [], hat: [] },
  energy: { rate: 10, t0: 0, low: new Float32Array(2000), mid: new Float32Array(2000), high: new Float32Array(2000) },
} as unknown as AnalysisResult;
const zoomKick: Mapping = { id: 'z', dial: 'zoom', source: 'kick', amount: 0.25, curve: 'linear', attack: 0, release: 0, threshold: 0, invert: false };

describe('recipe table', () => {
  it('holds the spec numbers', () => {
    expect(POINT_RECIPES).toEqual({
      flash: { peak: 0.6, span: 0.25 }, punch: { peak: DIAL_LIMIT.zoom, span: 0.3 }, blank: { peak: 1, span: 0.3 },
      'next-line': { peak: 0, span: 0 }, cut: { peak: 0, span: 0 },
    });
    expect(RANGE_RECIPES.breakdown).toEqual({ darkenAdd: 0.25, zoomAdd: 0, waveMul: 0.5, textMul: 0.9, black: 0, freeze: 0 });
    expect(RANGE_RECIPES.drop).toEqual({ darkenAdd: -0.15, zoomAdd: 0.04, waveMul: 1, textMul: 1.1, black: 0, freeze: 0 });
    expect(RANGE_RECIPES.blackout).toEqual({ darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 1, freeze: 0 });
    expect(RANGE_RECIPES.freeze).toEqual({ darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 0, freeze: 1 });
    expect(RANGE_RECIPES.spotlight).toEqual({ darkenAdd: 0.2, zoomAdd: 0, waveMul: 1.3, textMul: 1.2, black: 0, freeze: 0 });
  });
});

describe('point envelopes', () => {
  it('flash decays linearly from 0.6 over 0.25 s', () => {
    const p = withMarkers([pt(10, 'flash')]);
    expect(fs(p, 9.99).flash).toBe(0);
    expect(fs(p, 10).flash).toBeCloseTo(0.6, 9);
    expect(fs(p, 10.125).flash).toBeCloseTo(0.3, 9);
    expect(fs(p, 10.25).flash).toBe(0);
  });
  it('punch adds to zoom with an ease-out decay from the zoom limit over 0.3 s', () => {
    const p = withMarkers([pt(10, 'punch')]);
    expect(fs(p, 10).zoom).toBeCloseTo(DIAL_LIMIT.zoom, 9);
    expect(fs(p, 10.15).zoom).toBeCloseTo(DIAL_LIMIT.zoom * 0.25, 9);
    expect(fs(p, 10.3).zoom).toBe(0);
  });
  it('blank jumps to 1 and fades over 0.3 s', () => {
    const p = withMarkers([pt(10, 'blank')]);
    expect(fs(p, 9.99).blank).toBe(0);
    expect(fs(p, 10).blank).toBeCloseTo(1, 9);
    expect(fs(p, 10.15).blank).toBeCloseTo(0.5, 9);
    expect(fs(p, 10.3).blank).toBe(0);
  });
});

describe('ranges', () => {
  it('weight ramps over a quarter beat at both ends (0.15 s without tempo, at most half the range)', () => {
    const r = rg(10, 14, 'drop');
    if (r.kind !== 'range') throw new Error('range');
    expect(rangeWeight(r, 10, tempo)).toBe(0);
    expect(rangeWeight(r, 10.0625, tempo)).toBeCloseTo(0.5, 9);
    expect(rangeWeight(r, 12, tempo)).toBe(1);
    expect(rangeWeight(r, 13.9375, tempo)).toBeCloseTo(0.5, 9);
    expect(rangeWeight(r, 14, tempo)).toBe(0);
    expect(rangeWeight(r, 10.075, null)).toBeCloseTo(0.5, 9);
    expect(rangeWeight({ ...r, end: 10.1 }, 10.05, tempo)).toBeCloseTo(1, 9);
  });
  it('apply each recipe at full weight on top of the base dials', () => {
    const at = (state: RangeState) => fs(withMarkers([rg(10, 14, state)]), 12);
    expect(at('breakdown')).toMatchObject({ zoom: 0 });
    expect(at('breakdown').darken).toBeCloseTo(0.6, 9);
    expect(at('breakdown').textScale).toBeCloseTo(0.9, 9);
    expect(at('breakdown').waveGain).toBeCloseTo(0.5, 9);
    expect(at('drop').darken).toBeCloseTo(0.2, 9);
    expect(at('drop').zoom).toBeCloseTo(0.04, 9);
    expect(at('drop').textScale).toBeCloseTo(1.1, 9);
    expect(at('blackout').darken).toBeCloseTo(1, 9);
    expect(at('spotlight').darken).toBeCloseTo(0.55, 9);
    expect(at('spotlight').textScale).toBeCloseTo(1.2, 9);
    expect(at('spotlight').waveGain).toBeCloseTo(1.3, 9);
    expect(at('freeze')).toMatchObject({ darken: 0.35, textScale: 1, zoom: 0, flash: 0, waveGain: 1, blank: 0 });
    expect(fs(withMarkers([rg(10, 14, 'breakdown')]), 10.0625).darken).toBeCloseTo(0.475, 9);
    expect(fs(withMarkers([rg(10, 14, 'breakdown')]), 14).darken).toBeCloseTo(0.35, 9);
  });
  it('the later start wins where ranges overlap and blends in over its ramp', () => {
    const p = withMarkers([rg(10, 16, 'blackout'), rg(12, 14, 'drop')]);
    expect(fs(p, 11).darken).toBeCloseTo(1, 9);
    expect(fs(p, 13).darken).toBeCloseTo(0.2, 9);
    expect(fs(p, 12.0625).darken).toBeCloseTo(0.6375, 9);
    expect(fs(p, 15).darken).toBeCloseTo(1, 9);
  });
});

describe('priority', () => {
  it('mappings add on top of the range state and point envelopes on top of both', () => {
    const p = { ...withMarkers([rg(10, 14, 'drop')]), reaction: { preset: 'custom' as const, textSwap: 'off' as const, mappings: [zoomKick] } };
    expect(fs(p, 12, kickAt12).zoom).toBeCloseTo(0.04 + 0.25 * 0.08, 9);
    expect(fs(withMarkers([rg(10, 14, 'drop'), pt(12, 'punch')], p), 12, kickAt12).zoom).toBeCloseTo(DIAL_LIMIT.zoom, 9);
  });
  it('Freeze removes the mapping and envelope layers', () => {
    const p = { ...withMarkers([rg(10, 14, 'freeze'), pt(12, 'punch'), pt(12, 'flash'), pt(12, 'blank')]), reaction: { preset: 'custom' as const, textSwap: 'off' as const, mappings: [zoomKick] } };
    expect(fs(p, 12, kickAt12)).toMatchObject({ zoom: 0, flash: 0, blank: 0, darken: 0.35, textScale: 1 });
  });
  it('blackout forces the overlay to 1 but a flash still shows above it', () => {
    const f = fs(withMarkers([rg(10, 14, 'blackout'), pt(12, 'flash')]), 12);
    expect(f.darken).toBeCloseTo(1, 9);
    expect(f.flash).toBeCloseTo(0.6, 9);
  });
});

describe('clip window, next line and determinism', () => {
  const clipped: Project = { ...base, tempo: null, clip: { start: 20, length: 15 }, textAlternates: ['A', 'B'] }; // window [20, 35)
  it('markers outside the clip do nothing', () => {
    expect(fs(withMarkers([pt(10, 'flash')], clipped), 10).flash).toBe(0);
    expect(fs(withMarkers([rg(5, 15, 'breakdown')], clipped), 10).darken).toBeCloseTo(0.35, 9);
    expect(fs(withMarkers([pt(25, 'flash')], clipped), 25).flash).toBeCloseTo(0.6, 9);
  });
  it('next line steps the text swap index for each marker from the clip start', () => {
    const p = withMarkers([pt(15, 'next-line'), pt(22, 'next-line'), pt(25, 'next-line'), pt(30, 'next-line')], clipped);
    expect(fs(p, 21).textSwapIndex).toBe(0);
    expect(fs(p, 22).textSwapIndex).toBe(1);
    expect(fs(p, 26).textSwapIndex).toBe(2);
    expect(fs(p, 31).textSwapIndex).toBe(0);
    expect(nextLineCount(p.markers, 26, 20, 35)).toBe(2);
    expect(fs(withMarkers(p.markers, { ...clipped, textAlternates: ['', ''] }), 26).textSwapIndex).toBe(0);
  });
  it('next lines add to the text swap mode', () => {
    const r = { preset: 'custom' as const, mappings: [], textSwap: 'bar' as const };
    expect(reactionAt(r, kickAt12, tempo, 2, 2.5, 0, { pulses: [], nextLines: 1 }).textSwapIndex).toBe(2);
    expect(reactionAt(r, null, tempo, 2, 1, 0, { pulses: [], nextLines: 1 }).textSwapIndex).toBe(1);
  });
  it('pulse times are the point markers inside the window', () => {
    expect(pulseTimes([pt(5, 'cut'), rg(21, 23, 'drop'), pt(25, 'flash'), pt(26, 'next-line'), pt(40, 'cut')], 20, 35)).toEqual([25, 26]);
  });
  it('is deterministic for the same (project, analysis, t)', () => {
    const p = withMarkers([rg(10, 16, 'blackout'), rg(12, 14, 'drop'), pt(12, 'punch'), pt(12.1, 'blank'), pt(12.2, 'next-line')]);
    for (const t of [11, 12.05, 12.3, 13.95]) expect(fs(p, t, kickAt12)).toEqual(fs(p, t, kickAt12));
  });
});

describe('blank in the scene', () => {
  it('fadeCommands multiplies every alpha', () => {
    const out = fadeCommands([{ op: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#fff', alpha: 0.5 }, { op: 'text', text: 'a', x: 0, y: 0, font: '10px a', fill: '#fff' }], 0.25);
    expect(out.map((c) => c.alpha)).toEqual([0.125, 0.25]);
  });
  it('the layout fades by 1 - blank and is untouched at 0', () => {
    const f = fs(base, 0);
    const cols = new Float32Array(120).fill(0.3);
    const plain = buildLayoutCommands(base, '9:16', 540, 960, f, cols);
    const faded = buildLayoutCommands(base, '9:16', 540, 960, { ...f, blank: 0.5 }, cols);
    expect(faded).toHaveLength(plain.length);
    faded.forEach((c, i) => expect(c.alpha).toBeCloseTo((plain[i].alpha ?? 1) * 0.5, 9));
    expect(f.blank).toBe(0);
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
  `reaction/evaluate.ts`: add after `ZERO_MODULATION`:
```ts
/** What markers feed the reaction layer: point marker times in the clip (the Marker source) and next-line count. */
export interface MarkerSignals { pulses: readonly number[]; nextLines: number }
export const NO_MARKER_SIGNALS: MarkerSignals = Object.freeze({ pulses: Object.freeze([]) as readonly number[], nextLines: 0 });
```
  and replace `reactionAt` with:
```ts
export function reactionAt(reaction: Reaction, analysis: AnalysisResult | null, tempo: Tempo | null, alternateCount: number, t: number, clipStart = 0, marks: MarkerSignals = NO_MARKER_SIGNALS): Modulation {
  if (!analysis && marks.pulses.length === 0 && marks.nextLines === 0) return ZERO_MODULATION;
  const sums: Record<DialId, number> = { darken: 0, flash: 0, zoom: 0, textScale: 0, waveGain: 0, textNudge: 0 };
  for (const m of reaction.mappings) {
    const fn = analysis ? signalFn(m.source, analysis, tempo) : null;
    if (!fn) continue;
    sums[m.dial] += mappingValue(m, fn, t) * DIAL_SCALE[m.dial];
  }
  const deltas = { ...sums };
  (Object.keys(deltas) as DialId[]).forEach((d) => { deltas[d] = Math.min(DIAL_LIMIT[d], deltas[d]); });
  let textSwapIndex = 0;
  if (alternateCount > 0) {
    const count = analysis && reaction.textSwap !== 'off' ? swapCount(reaction, analysis, tempo, t, clipStart) ?? 0 : 0;
    textSwapIndex = (count + marks.nextLines) % (alternateCount + 1);
  }
  return { deltas, textSwapIndex };
}
```
  `reaction/markerEffects.ts`:
```ts
import { markersAt, quarterBeat, type Marker, type PointAction, type PointMarker, type RangeMarker, type RangeState } from '../model/markers';
import type { Tempo } from '../model/types';
import { DIAL_LIMIT, NO_MARKER_SIGNALS, type MarkerSignals } from './evaluate';

export interface RangeLook { darkenAdd: number; zoomAdd: number; waveMul: number; textMul: number; black: number; freeze: number }
export const NEUTRAL_LOOK: RangeLook = Object.freeze({ darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 0, freeze: 0 });

// ---- Recipe numbers (spec 3c-1, first guesses to tune after user testing). Keep every marker number in this block. ----
/** Point markers: envelope peak and span (seconds). flash adds to Flash (linear), punch to Zoom (ease-out), blank fades the layout. */
export const POINT_RECIPES: Record<PointAction, { peak: number; span: number }> = {
  flash: { peak: 0.6, span: 0.25 },
  punch: { peak: DIAL_LIMIT.zoom, span: 0.3 },
  blank: { peak: 1, span: 0.3 },
  'next-line': { peak: 0, span: 0 },
  cut: { peak: 0, span: 0 },
};
/** Range states at full weight: added to darken and zoom, multiplying waveform gain and text size; black lerps darken to 1; freeze mutes mappings and envelopes. */
export const RANGE_RECIPES: Record<RangeState, RangeLook> = {
  breakdown: { darkenAdd: 0.25, zoomAdd: 0, waveMul: 0.5, textMul: 0.9, black: 0, freeze: 0 },
  drop: { darkenAdd: -0.15, zoomAdd: 0.04, waveMul: 1, textMul: 1.1, black: 0, freeze: 0 },
  blackout: { darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 1, freeze: 0 },
  freeze: { darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 0, freeze: 1 },
  spotlight: { darkenAdd: 0.2, zoomAdd: 0, waveMul: 1.3, textMul: 1.2, black: 0, freeze: 0 },
};
// ---- end of recipe numbers ----

export interface PointEnvelopes { flash: number; zoom: number; blank: number }
export interface MarkerEffects { look: RangeLook; env: PointEnvelopes; signals: MarkerSignals }
const NO_ENV: PointEnvelopes = Object.freeze({ flash: 0, zoom: 0, blank: 0 });
export const NO_EFFECTS: MarkerEffects = Object.freeze({ look: NEUTRAL_LOOK, env: NO_ENV, signals: NO_MARKER_SIGNALS });

export const envelopeSpan = (a: PointAction): number => POINT_RECIPES[a].span;

/** 0 to 1 over a quarter beat after the start and 1 to 0 before the end (at most half the range each), 0 outside. */
export function rangeWeight(r: RangeMarker, t: number, tempo: Tempo | null): number {
  if (!(t >= r.t && t < r.end)) return 0;
  const ramp = Math.min(quarterBeat(tempo), (r.end - r.t) / 2);
  if (!(ramp > 0)) return 1;
  return Math.max(0, Math.min(1, (t - r.t) / ramp, (r.end - t) / ramp));
}

const lerp = (a: number, b: number, w: number) => a + (b - a) * w;

/** Active ranges in start order, each lerping the look toward its recipe by its weight: the later start wins, blending in. */
export function rangeLook(ranges: readonly RangeMarker[], t: number, tempo: Tempo | null): RangeLook {
  let look = NEUTRAL_LOOK;
  for (const r of ranges) {
    const w = rangeWeight(r, t, tempo);
    if (w <= 0) continue;
    const g = RANGE_RECIPES[r.state];
    look = {
      darkenAdd: lerp(look.darkenAdd, g.darkenAdd, w), zoomAdd: lerp(look.zoomAdd, g.zoomAdd, w), waveMul: lerp(look.waveMul, g.waveMul, w),
      textMul: lerp(look.textMul, g.textMul, w), black: lerp(look.black, g.black, w), freeze: lerp(look.freeze, g.freeze, w),
    };
  }
  return look;
}

export function pointEnvelopes(points: readonly { marker: PointMarker; u: number }[]): PointEnvelopes {
  let flash = 0, zoom = 0, blank = 0;
  for (const { marker, u } of points) {
    const rec = POINT_RECIPES[marker.action];
    if (!(rec.span > 0)) continue;
    const k = Math.max(0, 1 - u / rec.span);
    if (marker.action === 'flash') flash += rec.peak * k;
    else if (marker.action === 'punch') zoom += rec.peak * k * k;
    else if (marker.action === 'blank') blank += rec.peak * k;
  }
  return points.length ? { flash, zoom, blank } : NO_ENV;
}

/** next-line markers at or after the clip start (inside the clip) and at or before t. */
export function nextLineCount(ms: readonly Marker[], t: number, from: number, to: number): number {
  let n = 0;
  for (const m of ms) if (m.kind === 'point' && m.action === 'next-line' && m.t >= from - 1e-9 && m.t < to && m.t <= t + 1e-9) n++;
  return n;
}

export function pulseTimes(ms: readonly Marker[], from: number, to: number): number[] {
  const out: number[] = [];
  for (const m of ms) if (m.kind === 'point' && m.t >= from && m.t < to) out.push(m.t);
  return out;
}

export function markerSignals(ms: readonly Marker[], t: number, from: number, to: number): MarkerSignals {
  if (ms.length === 0) return NO_MARKER_SIGNALS;
  return { pulses: pulseTimes(ms, from, to), nextLines: nextLineCount(ms, t, from, to) };
}

export function markerEffects(ms: readonly Marker[], t: number, tempo: Tempo | null, from: number, to: number): MarkerEffects {
  if (ms.length === 0) return NO_EFFECTS;
  const a = markersAt(ms, t, envelopeSpan, from, to);
  return { look: rangeLook(a.ranges, t, tempo), env: pointEnvelopes(a.points), signals: markerSignals(ms, t, from, to) };
}
```
  `engine/frameState.ts`: add `blank: number; // 0..1, fades the layout overlay (blank point markers)` to `FrameState`, import `markerEffects` and replace the body after `const d = resolveDials(...)` with the composition block above (keep `clamp`; return `t, clipStart, clipDur, clipT, progress, position: d.position, focus: d.focus` as today).
  `renderer/scene.ts`:
```ts
export function fadeCommands(cmds: DrawCmd[], k: number): DrawCmd[] {
  return cmds.map((c) => ({ ...c, alpha: (c.alpha ?? 1) * k }));
}
```
  and in `buildLayoutCommands` store the `render(...)` result in `const cmds` and `return fs.blank > 0 ? fadeCommands(cmds, 1 - fs.blank) : cmds;`.
- [ ] **Step 4: Run the test, `npx tsc --noEmit` (the meter in `DirectPanel` still calls `reactionAt` with six arguments: fine), the full suite (all existing frame, reaction and layout snapshot tests unchanged), `npm run build`, ASCII/CRLF checks.**
- [ ] **Step 5: Commit** `feat: marker effects on the picture with range blending and priority`.

---

### Task 6: Marker reaction source

**Files:**
- Modify: `app/src/model/types.ts` (`SignalSource`), `app/src/project/enums.ts` (`SIGNAL_SOURCES`), `app/src/reaction/signals.ts`, `app/src/reaction/evaluate.ts`, `app/src/ui/panels/direct/labels.ts`, `app/src/ui/panels/DirectPanel.tsx`
- Test: `app/tests/reactionSignals.test.ts`, `app/tests/reactionEvaluate.test.ts`, `app/tests/directLabels.test.ts`, `app/tests/projectLoad.test.ts`, `app/tests/markerEffects.test.ts` (extend each)

**Interfaces:**
- Consumes: `MarkerSignals` (Task 5), `markerSignals` (Task 5), `clipWindow`.
- Produces: `SignalSource` gains `'marker'` (appended to `SIGNAL_SOURCES`); `signals.ts` exports `MARKER_PULSE = 0.05` and `markerPulse(times: readonly number[], t: number): number` (1 while `0 <= t - lastTimeAtOrBefore(t) < 0.05`, else 0; binary search on sorted times); `signalFn(source, a, tempo, pulses: readonly number[] = [])` handles `'marker'`; `reactionAt` evaluates `marker` mappings even without analysis; `SOURCES` gets `{ id: 'marker', label: 'Marker' }` after Bar phase; presets unchanged.

- [ ] **Step 1: Write failing tests.**
  `reactionSignals.test.ts` (add `markerPulse` to the import from `../src/reaction/signals`, append):
```ts
describe('markerPulse', () => {
  it('is 1 for 50 ms after each marker and 0 otherwise', () => {
    expect(markerPulse([1, 3], 0.99)).toBe(0);
    expect(markerPulse([1, 3], 1)).toBe(1);
    expect(markerPulse([1, 3], 1.049)).toBe(1);
    expect(markerPulse([1, 3], 1.05)).toBe(0);
    expect(markerPulse([1, 3], 3.01)).toBe(1);
    expect(markerPulse([], 1)).toBe(0);
  });
  it('signalFn serves the marker source from the pulse times', () => {
    const a = { hits: { kick: [], snare: [], hat: [] }, energy: { rate: 10, t0: 0, low: new Float32Array(2), mid: new Float32Array(2), high: new Float32Array(2) } } as unknown as AnalysisResult;
    expect(signalFn('marker', a, null, [2])!(2.01)).toBe(1);
    expect(signalFn('marker', a, null)!(2.01)).toBe(0);
  });
});
```
  `reactionEvaluate.test.ts` (append):
```ts
describe('marker source', () => {
  const r: Reaction = { preset: 'custom', textSwap: 'off', mappings: [{ ...base, dial: 'flash', source: 'marker' }] };
  it('pulses through the attack/release machinery, with or without analysis', () => {
    const marks = { pulses: [5], nextLines: 0 };
    expect(reactionAt(r, analysis, tempo, 0, 5.01, 0, marks).deltas.flash).toBeCloseTo(DIAL_SCALE.flash, 10);
    expect(reactionAt(r, null, tempo, 0, 5.01, 0, marks).deltas.flash).toBeCloseTo(DIAL_SCALE.flash, 10);
    expect(reactionAt(r, analysis, tempo, 0, 5.2, 0, marks).deltas.flash).toBe(0);
    const slow: Reaction = { ...r, mappings: [{ ...r.mappings[0], release: 0.15 }] };
    const v = reactionAt(slow, analysis, tempo, 0, 5.2, 0, marks).deltas.flash;
    expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(DIAL_SCALE.flash);
    expect(reactionAt(r, analysis, tempo, 0, 5.01).deltas.flash).toBe(0);
  });
  it('no preset uses the marker source', () => {
    for (const p of ['subtle', 'punchy', 'heavy'] as const) expect(presetReaction(p).mappings.some((m) => m.source === 'marker')).toBe(false);
  });
});
```
  `markerEffects.test.ts` (append):
```ts
describe('marker source in frameState', () => {
  it('a point marker of any action drives a Marker mapping; markers outside the clip do not', () => {
    const map: Mapping = { ...zoomKick, source: 'marker', amount: 1 };
    const p = { ...withMarkers([pt(10, 'cut')]), reaction: { preset: 'custom' as const, textSwap: 'off' as const, mappings: [map] } };
    expect(fs(p, 10.01).zoom).toBeCloseTo(DIAL_LIMIT.zoom, 9);
    expect(fs(p, 10.2).zoom).toBe(0);
    const outside = { ...p, tempo: null, clip: { start: 20, length: 15 as const } };
    expect(fs(outside, 10.01).zoom).toBe(0);
  });
});
```
  `directLabels.test.ts`: in the first test expect `SOURCES.map((s) => s.id)` to equal `['kick', 'snare', 'hat', 'low', 'mid', 'high', 'beatPhase', 'barPhase', 'marker', 'drumsLevel', 'bassLevel', 'vocalsLevel', 'otherLevel']`, `SOURCES[8]` toEqual `{ id: 'marker', label: 'Marker' }`, and change `SOURCES.slice(8)` to `SOURCES.slice(9)`; in `sourceOptions` change `base` to `['kick', 'snare', 'hat', 'low', 'mid', 'high', 'beatPhase', 'barPhase', 'marker']`.
  `projectLoad.test.ts` (append): a mapping `{ id: 'm1', dial: 'flash', source: 'marker', amount: 1, curve: 'linear', attack: 0, release: 0.2, threshold: 0, invert: false }` survives `sanitizeProject` and `SIGNAL_SOURCES` (add to the enums import) contains `'marker'`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
  - `types.ts`: `| 'drumsLevel' | 'bassLevel' | 'vocalsLevel' | 'otherLevel' | 'marker'`. `enums.ts`: append `'marker'` to `SIGNAL_SOURCES`.
  - `signals.ts`:
```ts
/** The Marker source: value 1 for this long after every point marker in the clip. */
export const MARKER_PULSE = 0.05;

export function markerPulse(times: readonly number[], t: number): number {
  let lo = 0, hi = times.length - 1, idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return idx >= 0 && t - times[idx] < MARKER_PULSE ? 1 : 0;
}
```
    `signalFn(source, a, tempo, pulses: readonly number[] = [])` gains `case 'marker': return (t) => markerPulse(pulses, t);`.
  - `evaluate.ts` `reactionAt` loop: `const fn = analysis ? signalFn(m.source, analysis, tempo, marks.pulses) : m.source === 'marker' ? (x: number) => markerPulse(marks.pulses, x) : null;` (import `markerPulse`).
  - `direct/labels.ts`: insert `{ id: 'marker', label: 'Marker' }` after `{ id: 'barPhase', label: 'Bar phase' }`.
  - `DirectPanel.tsx` meter: compute the clip window once per tick (`const w = s.audio ? clipWindow(s.project, s.audio.duration) : { start: 0, duration: 0 };`), `const t = transport.time();` and pass `markerSignals(s.project.markers, t, w.start, w.start + w.duration)` as the seventh argument of `reactionAt` (import from `../../reaction/markerEffects`).
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, the full suite, `npm run build`, ASCII/CRLF checks.**
- [ ] **Step 5: Commit** `feat: Marker reaction source in the Direct tab`.

---

### Task 7: Markers as a cut trigger and forced Cut markers

**Files:**
- Modify: `app/src/model/types.ts`, `app/src/project/enums.ts`, `app/src/project/load.ts`, `app/src/cuts/schedule.ts`, `app/src/cuts/plan.ts`, `app/src/ui/panels/cutsLabels.ts`, `app/src/ui/panels/BackgroundPanel.tsx`, `app/src/ui/preview/Preview.tsx`, `app/src/export/exportProject.ts`, `app/src/ui/timeline/Timeline.tsx`
- Test: `app/tests/cutsSchedule.test.ts`, `app/tests/cutsLabels.test.ts`, `app/tests/projectLoad.test.ts` (extend)

**Interfaces:**
- Consumes: `Marker` (Task 1).
- Produces:
```ts
// model/types.ts
export type CutTrigger = CutEvery | 'marker';      // Direction keeps CutEvery: markers do not drive playback direction
export interface Cuts { ...; every: CutTrigger; ... }
// project/enums.ts
export const CUT_TRIGGERS = ['beat', '2beats', 'bar', '2bars', '4bars', 'kick', 'snare', 'marker'] as const satisfies readonly CutTrigger[];
// cuts/schedule.ts
export function cutMarkerTimes(markers: readonly Marker[], from: number, to: number): number[]; // Cut point markers with from < t < to
export function cutTimes(cuts: Cuts, analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number, markers?: readonly Marker[]): number[];
export function buildCutPlan(cuts: Cuts, usablePool: string[], analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number, markers?: readonly Marker[]): CutPlan;
// cuts/plan.ts
export function createPlanner(): (cuts: Cuts, media: { id: string }[], analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number, markers?: readonly Marker[]) => CutPlan; // memo key includes the markers reference
// ui/panels/cutsLabels.ts
export const CUT_TRIGGERS: { id: CutTrigger; label: string }[]; // CUT_EVERY + { id: 'marker', label: 'Markers' }
```
Rules (exact): `forced = spaced(cutMarkerTimes(markers, from, to), minGap, from)` where `spaced` is the greedy gap filter starting at `last = from`. `every === 'marker'` -> `forced`. Otherwise `base = triggerTimes(every, ...)` (unchanged); no forced -> `base` (identical to today); else `base` entries closer than `minGap - 1e-9` to any forced time are dropped and the rest merged with `forced`, sorted. `triggerTimes` and the direction clock are untouched.

- [ ] **Step 1: Write failing tests.** `cutsSchedule.test.ts` (add `cutMarkerTimes` to the schedule import and `import type { Marker } from '../src/model/markers';`; append):
```ts
describe('marker cuts', () => {
  const cut = (id: string, t: number): Marker => ({ id, kind: 'point', t, action: 'cut' });
  const flash: Marker = { id: 'f', kind: 'point', t: 2, action: 'flash' };
  it('the Markers trigger cuts at Cut markers inside the window, spaced by the minimum gap', () => {
    close(cutTimes({ ...on, every: 'marker', minGap: 0.2 }, null, null, 0, 10, [cut('a', 1), cut('b', 1.1), flash, cut('c', 3), cut('d', 12)]), [1, 3]);
    expect(cutTimes({ ...on, every: 'marker' }, null, t120, 0, 10, [])).toEqual([]);
    expect(cutTimes({ ...on, every: 'marker', enabled: false }, null, t120, 0, 10, [cut('a', 1)])).toEqual([]);
  });
  it('Cut markers force cuts on top of another trigger, which yields within the minimum gap', () => {
    close(cutTimes({ ...on, every: 'bar', minGap: 1 }, null, t120, 0, 10, [cut('a', 3)]), [2, 3, 4, 6, 8]);
    close(cutTimes({ ...on, every: 'bar', minGap: 1.5 }, null, t120, 0, 10, [cut('a', 3)]), [3, 6, 8]);
    expect(cutTimes({ ...on, every: 'bar' }, null, t120, 0, 10, [flash])).toEqual(cutTimes({ ...on, every: 'bar' }, null, t120, 0, 10));
  });
  it('cutMarkerTimes keeps only Cut markers strictly inside the window', () => {
    expect(cutMarkerTimes([cut('a', 0), cut('b', 4), flash, cut('c', 10)], 0, 10)).toEqual([4]);
  });
  it('the plan and the planner include marker cuts and follow marker edits', () => {
    const cuts = { ...on, every: 'marker' as const, pool: ['a', 'b'] };
    const ms = [cut('x', 2), cut('y', 5)];
    expect(buildCutPlan(cuts, ['a', 'b'], null, null, 0, 10, ms)).toEqual({ times: [2, 5], ids: ['a', 'b', 'a'] });
    const plan = createPlanner();
    const media = [{ id: 'a' }, { id: 'b' }];
    const p1 = plan(cuts, media, null, null, 0, 10, ms);
    expect(plan(cuts, media, null, null, 0, 10, ms)).toBe(p1);
    expect(plan(cuts, media, null, null, 0, 10, [cut('x', 2)])).not.toBe(p1);
  });
});
```
  `cutsLabels.test.ts`: import `CUT_TRIGGERS` too and add `expect(CUT_TRIGGERS.map((o) => o.id)).toEqual(['beat', '2beats', 'bar', '2bars', '4bars', 'kick', 'snare', 'marker']); expect(CUT_TRIGGERS[7].label).toBe('Markers');`.
  `projectLoad.test.ts`: `const p = sanitizeProject({ cuts: { every: 'marker' }, direction: { every: 'marker' } }, new Set()); expect(p.cuts.every).toBe('marker'); expect(p.direction.every).toBe('bar');`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
  - `types.ts`: add `CutTrigger`, change `Cuts.every` to `CutTrigger`. `enums.ts`: add `CUT_TRIGGERS` and `Exhaustive<CutTrigger, typeof CUT_TRIGGERS>` (+ one `true`). `load.ts`: `cuts.every` uses `CUT_TRIGGERS`; `direction.every` keeps `CUT_EVERY`.
  - `schedule.ts`:
```ts
export function cutMarkerTimes(markers: readonly Marker[], from: number, to: number): number[] {
  const out: number[] = [];
  for (const m of markers) if (m.kind === 'point' && m.action === 'cut' && m.t > from + 1e-9 && m.t < to) out.push(m.t);
  return out;
}

function spaced(times: number[], minGap: number, from: number): number[] {
  const out: number[] = [];
  let last = from;
  for (const t of times) if (t - last >= minGap - 1e-9) { out.push(t); last = t; }
  return out;
}

export function cutTimes(cuts: Cuts, analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number, markers: readonly Marker[] = []): number[] {
  if (!cuts.enabled) return [];
  const forced = spaced(cutMarkerTimes(markers, from, to), cuts.minGap, from);
  if (cuts.every === 'marker') return forced;
  const base = triggerTimes(cuts.every, cuts.minGap, analysis, tempo, from, to);
  if (forced.length === 0) return base;
  const kept = base.filter((b) => forced.every((f) => Math.abs(b - f) >= cuts.minGap - 1e-9));
  return [...kept, ...forced].sort((a, b) => a - b);
}
```
    `buildCutPlan` gains `markers: readonly Marker[] = []` and passes it to `cutTimes`.
  - `plan.ts`: the planner takes `markers: readonly Marker[] = []` last, stores it in `key` and compares `key.markers === markers`, and passes it to `buildCutPlan`.
  - Callers pass `project.markers`: `Preview.tsx` (`planner(..., fs.clipStart + fs.clipDur, project.markers)`), `exportProject.ts` (same, captured once), `BackgroundPanel.tsx` (summary planner call), `Timeline.tsx` (`const markers = useStore((s) => s.project.markers);`, `cutTimes(cuts, analysis, tempo, win.start, win.start + win.duration, markers)` and add `markers` to the CUTS lane `deps`).
  - `cutsLabels.ts`: `export const CUT_TRIGGERS: { id: CutTrigger; label: string }[] = [...CUT_EVERY, { id: 'marker', label: 'Markers' }];`.
  - `BackgroundPanel.tsx`: the "Cut every" select maps `CUT_TRIGGERS` (the Direction select keeps `CUT_EVERY`); `const markerTrigger = cuts.every === 'marker';`, `const cutMarkers = project.markers.filter((m) => m.kind === 'point' && m.action === 'cut').length;`; the grid note becomes `!drum && !markerTrigger && !project.tempo`; add `{markerTrigger && cutMarkers === 0 && <p className="kv"><span className="ovr">NOTE</span> Add Cut markers on the Markers lane to cut on them.</p>}`; `noteShown` includes `(markerTrigger && cutMarkers === 0)` and uses the new grid condition.
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, the full suite (existing cut and direction tests unchanged), `npm run build`, ASCII/CRLF checks.**
- [ ] **Step 5: Commit** `feat: Markers cut trigger and forced cuts at Cut markers`.

---

### Task 8: Markers lane drawing

**Files:**
- Create: `app/src/ui/timeline/markerLabels.ts`, `app/src/ui/timeline/markerLane.ts`, `app/src/ui/timeline/drawMarkers.ts`, `app/src/ui/timeline/MarkersLane.tsx`
- Modify: `app/src/ui/timeline/Timeline.tsx`, `app/src/ui/timeline/timeline.css`
- Test: `app/tests/markerLane.test.ts` (create)

**Interfaces:**
- Consumes: `Marker`, `MarkerKind`, `PointAction`, `RangeState`, `MarkerDraft`, `MERGE_EPS`, `defaultRangeLength` (Task 1), `timeToX`/`Viewport`, `sectionRects`, `LaneCanvas`.
- Produces:
```ts
// markerLabels.ts
export type MarkerTypeId = PointAction | 'section' | 'range';
export const MARKER_TYPES: { id: MarkerTypeId; label: string }[]; // Flash, Cut, Punch, Next line, Blank, Section, Range
export const POINT_LABEL: Record<PointAction, string>;
export const RANGE_LABEL: Record<RangeState, string>;
export const POINT_COLOR: Record<PointAction, string>;            // CSS variable names
export function typeLabel(id: MarkerTypeId): string;
// markerLane.ts
export const MARKER_LANE_H = 56;
export const ROW: { section: { y: 0; h: 16 }; range: { y: 18; h: 18 }; point: { y: 38; h: 18 } };
export const EDGE_PX = 5; export const POINT_PX = 6;
export interface LaneShape { id: string; kind: MarkerKind; x0: number; x1: number; label: string; color: string; ink: string; inClip: boolean }
export function laneShapes(ms: readonly Marker[], vp: Viewport, width: number, duration: number, clipStart: number, clipEnd: number): LaneShape[];
export type HitPart = 'body' | 'start' | 'end';
export function markerHit(ms: readonly Marker[], vp: Viewport, width: number, duration: number, x: number, y: number): { id: string; part: HitPart } | null;
export function draftFor(type: MarkerTypeId, t: number, state: RangeState, tempo: Tempo | null): MarkerDraft;
export function markerTimeText(m: Marker): string;                // "12.346 s" or "2.000 s - 4.000 s"
// drawMarkers.ts
export interface MarkerLaneArgs { markers: readonly Marker[]; vp: Viewport; duration: number; clipStart: number; clipEnd: number; selected: string | null; analysis: AnalysisResult | null; tempo: Tempo | null }
export function drawMarkerLane(c: CanvasRenderingContext2D, w: number, h: number, a: MarkerLaneArgs): void;
// MarkersLane.tsx (this task: read-only drawing)
export function MarkersLane(props: { width: number; vp: Viewport; clipStart: number; clipEnd: number; duration: number }): JSX.Element;
```
Drawing rules: sections are labelled bands in the top row from their start to the next section marker (or the track end), filled `--viz-section-intro` with a 2 px `--viz-marker-section` start line and black label; ranges are bars in the middle row filled `--viz-marker-range` with the state name in `--color-white`; points are a 2 px pole in their colour through the range and point rows with an 8 px flag in the bottom row. Markers outside the clip window are drawn at 30 % alpha (points by their time, sections and ranges when they do not overlap the clip). The detected sections stay as the suggestion layer: the existing SECTIONS lane is unchanged, and the Markers lane also draws each detected section start (same start rule) as a faint 1 px tick in the section row. The selected marker gets a 2 px `--color-black` outline.

- [ ] **Step 1: Write the failing test** `app/tests/markerLane.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import type { Marker } from '../src/model/markers';
import { draftFor, laneShapes, markerHit, markerTimeText } from '../src/ui/timeline/markerLane';
import { MARKER_TYPES, POINT_COLOR, RANGE_LABEL, typeLabel } from '../src/ui/timeline/markerLabels';

const vp = { start: 0, span: 10 }; // 10 px per second at width 100
const ms: Marker[] = [
  { id: 's1', kind: 'section', t: 0, label: 'Intro' },
  { id: 'r', kind: 'range', t: 2, end: 4, state: 'drop' },
  { id: 'p', kind: 'point', t: 5, action: 'cut' },
  { id: 's2', kind: 'section', t: 6, label: '' },
  { id: 'q', kind: 'point', t: 9, action: 'flash' },
];

describe('marker lane labels', () => {
  it('lists the types in toolbar order', () => {
    expect(MARKER_TYPES.map((t) => t.label)).toEqual(['Flash', 'Cut', 'Punch', 'Next line', 'Blank', 'Section', 'Range']);
    expect(typeLabel('next-line')).toBe('Next line');
    expect(RANGE_LABEL.blackout).toBe('Blackout');
    expect(POINT_COLOR.cut).toBe('--viz-marker-point');
  });
});

describe('laneShapes', () => {
  it('maps markers to shapes, sections ending at the next section or the track end, greyed outside the clip', () => {
    const s = laneShapes(ms, vp, 100, 10, 0, 8);
    expect(s.map((x) => [x.id, Math.round(x.x0), Math.round(x.x1), x.label, x.inClip])).toEqual([
      ['s1', 0, 60, 'Intro', true],
      ['r', 20, 40, 'Drop', true],
      ['p', 50, 50, 'Cut', true],
      ['s2', 60, 100, 'Section', true],
      ['q', 90, 90, 'Flash', false],
    ]);
    expect(s.find((x) => x.id === 'p')!.color).toBe('--viz-marker-point');
    expect(s.find((x) => x.id === 'r')!.color).toBe('--viz-marker-range');
  });
  it('drops shapes outside the view', () => {
    expect(laneShapes(ms, { start: 20, span: 10 }, 100, 10, 0, 30)).toEqual([]);
  });
});

describe('markerHit', () => {
  it('finds points in the point row, range edges and bodies in the range row, sections in the top row', () => {
    expect(markerHit(ms, vp, 100, 10, 51, 45)).toEqual({ id: 'p', part: 'body' });
    expect(markerHit(ms, vp, 100, 10, 57, 45)).toBeNull();
    expect(markerHit(ms, vp, 100, 10, 21, 25)).toEqual({ id: 'r', part: 'start' });
    expect(markerHit(ms, vp, 100, 10, 39, 25)).toEqual({ id: 'r', part: 'end' });
    expect(markerHit(ms, vp, 100, 10, 30, 25)).toEqual({ id: 'r', part: 'body' });
    expect(markerHit(ms, vp, 100, 10, 50, 25)).toBeNull();
    expect(markerHit(ms, vp, 100, 10, 30, 5)).toEqual({ id: 's1', part: 'body' });
    expect(markerHit(ms, vp, 100, 10, 70, 5)).toEqual({ id: 's2', part: 'body' });
  });
});

describe('draftFor and markerTimeText', () => {
  it('builds the draft for the chosen type', () => {
    expect(draftFor('punch', 3, 'drop', null)).toEqual({ kind: 'point', t: 3, action: 'punch' });
    expect(draftFor('section', 3, 'drop', null)).toEqual({ kind: 'section', t: 3, label: 'Section' });
    expect(draftFor('range', 3, 'freeze', { bpm: 120, offset: 0 })).toEqual({ kind: 'range', t: 3, end: 5, state: 'freeze' });
    expect(draftFor('range', 3, 'freeze', null)).toEqual({ kind: 'range', t: 3, end: 5, state: 'freeze' });
  });
  it('formats the exact time', () => {
    expect(markerTimeText({ id: 'a', kind: 'point', t: 12.3456, action: 'cut' })).toBe('12.346 s');
    expect(markerTimeText({ id: 'b', kind: 'range', t: 2, end: 4, state: 'drop' })).toBe('2.000 s - 4.000 s');
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
  `markerLabels.ts`:
```ts
import type { PointAction, RangeState } from '../../model/markers';

export type MarkerTypeId = PointAction | 'section' | 'range';

export const MARKER_TYPES: { id: MarkerTypeId; label: string }[] = [
  { id: 'flash', label: 'Flash' }, { id: 'cut', label: 'Cut' }, { id: 'punch', label: 'Punch' }, { id: 'next-line', label: 'Next line' },
  { id: 'blank', label: 'Blank' }, { id: 'section', label: 'Section' }, { id: 'range', label: 'Range' },
];
export const POINT_LABEL: Record<PointAction, string> = { flash: 'Flash', cut: 'Cut', punch: 'Punch', 'next-line': 'Next line', blank: 'Blank' };
export const RANGE_LABEL: Record<RangeState, string> = { breakdown: 'Breakdown', drop: 'Drop', blackout: 'Blackout', freeze: 'Freeze', spotlight: 'Spotlight' };
/** Existing tokens only: one colour per point action. */
export const POINT_COLOR: Record<PointAction, string> = {
  flash: '--color-gold', cut: '--viz-marker-point', punch: '--color-black', 'next-line': '--color-info', blank: '--color-grey-400',
};
export const typeLabel = (id: MarkerTypeId): string => MARKER_TYPES.find((t) => t.id === id)?.label ?? id;
```
  `markerLane.ts`:
```ts
import { defaultRangeLength, MERGE_EPS, type Marker, type MarkerDraft, type MarkerKind, type RangeState } from '../../model/markers';
import type { Tempo } from '../../model/types';
import { POINT_COLOR, POINT_LABEL, RANGE_LABEL, type MarkerTypeId } from './markerLabels';
import { timeToX, type Viewport } from './viewport';

export const MARKER_LANE_H = 56;
export const ROW = { section: { y: 0, h: 16 }, range: { y: 18, h: 18 }, point: { y: 38, h: 18 } } as const;
export const EDGE_PX = 5;
export const POINT_PX = 6;

export interface LaneShape { id: string; kind: MarkerKind; x0: number; x1: number; label: string; color: string; ink: string; inClip: boolean }

export function laneShapes(ms: readonly Marker[], vp: Viewport, width: number, duration: number, clipStart: number, clipEnd: number): LaneShape[] {
  const out: LaneShape[] = [];
  const starts = ms.filter((m) => m.kind === 'section').map((m) => m.t);
  for (const m of ms) {
    let end = m.t, label: string, color: string, ink: string;
    if (m.kind === 'section') {
      const next = starts.find((s) => s > m.t + MERGE_EPS);
      end = next ?? Math.max(m.t, duration);
      label = m.label || 'Section'; color = '--viz-section-intro'; ink = '--viz-marker-section';
    } else if (m.kind === 'range') {
      end = m.end; label = RANGE_LABEL[m.state]; color = '--viz-marker-range'; ink = '--color-white';
    } else {
      label = POINT_LABEL[m.action]; color = POINT_COLOR[m.action]; ink = color;
    }
    const x0 = timeToX(m.t, vp, width), x1 = timeToX(end, vp, width);
    if (x1 < -8 || x0 > width + 8) continue;
    const inClip = m.kind === 'point' ? m.t >= clipStart && m.t < clipEnd : end > clipStart && m.t < clipEnd;
    out.push({ id: m.id, kind: m.kind, x0, x1, label, color, ink, inClip });
  }
  return out;
}

export type HitPart = 'body' | 'start' | 'end';

export function markerHit(ms: readonly Marker[], vp: Viewport, width: number, duration: number, x: number, y: number): { id: string; part: HitPart } | null {
  const shapes = laneShapes(ms, vp, width, duration, -Infinity, Infinity);
  if (y >= ROW.point.y) {
    let best: LaneShape | null = null;
    for (const s of shapes) {
      if (s.kind !== 'point' || Math.abs(s.x0 - x) > POINT_PX) continue;
      if (!best || Math.abs(s.x0 - x) < Math.abs(best.x0 - x)) best = s;
    }
    return best ? { id: best.id, part: 'body' } : null;
  }
  const kind: MarkerKind = y >= ROW.range.y ? 'range' : 'section';
  for (let i = shapes.length - 1; i >= 0; i--) { // the latest start is drawn on top
    const s = shapes[i];
    if (s.kind !== kind) continue;
    if (kind === 'section') { if (x >= s.x0 - EDGE_PX && x < s.x1) return { id: s.id, part: 'body' }; continue; }
    if (x < s.x0 - EDGE_PX || x > s.x1 + EDGE_PX) continue;
    if (Math.abs(x - s.x1) <= EDGE_PX) return { id: s.id, part: 'end' };
    if (Math.abs(x - s.x0) <= EDGE_PX) return { id: s.id, part: 'start' };
    return { id: s.id, part: 'body' };
  }
  return null;
}

export function draftFor(type: MarkerTypeId, t: number, state: RangeState, tempo: Tempo | null): MarkerDraft {
  if (type === 'section') return { kind: 'section', t, label: 'Section' };
  if (type === 'range') return { kind: 'range', t, end: t + defaultRangeLength(tempo), state };
  return { kind: 'point', t, action: type };
}

const secs = (t: number) => `${t.toFixed(3)} s`;
export const markerTimeText = (m: Marker): string => (m.kind === 'range' ? `${secs(m.t)} - ${secs(m.end)}` : secs(m.t));
```
  `drawMarkers.ts`:
```ts
import type { AnalysisResult } from '../../analysis/types';
import type { Marker } from '../../model/markers';
import type { Tempo } from '../../model/types';
import { sectionRects } from './lanes';
import { laneShapes, ROW } from './markerLane';
import type { Viewport } from './viewport';

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export interface MarkerLaneArgs { markers: readonly Marker[]; vp: Viewport; duration: number; clipStart: number; clipEnd: number; selected: string | null; analysis: AnalysisResult | null; tempo: Tempo | null }

export function drawMarkerLane(c: CanvasRenderingContext2D, w: number, h: number, a: MarkerLaneArgs): void {
  const outline = (x: number, y: number, bw: number, bh: number) => {
    c.save(); c.globalAlpha = 1; c.strokeStyle = cssVar('--color-black'); c.lineWidth = 2;
    c.strokeRect(x + 1, y + 1, Math.max(2, bw - 2), bh - 2); c.restore();
  };
  const band = (x0: number, x1: number, y: number, bh: number, fill: string, ink: string, label: string) => {
    const a0 = Math.max(0, x0), a1 = Math.min(w, x1);
    c.fillStyle = cssVar(fill); c.fillRect(a0, y, Math.max(1, a1 - a0), bh);
    if (a1 - a0 > 30) {
      c.save(); c.beginPath(); c.rect(a0, y, a1 - a0, bh); c.clip();
      c.fillStyle = cssVar(ink); c.fillText(label, a0 + 5, y + bh / 2); c.restore();
    }
    return [a0, a1] as const;
  };
  // suggestion layer: detected section starts, faint, behind the editable section markers
  if (a.analysis) {
    c.globalAlpha = 0.25;
    c.fillStyle = cssVar('--viz-marker-section');
    for (const r of sectionRects(a.analysis.sections, a.tempo, a.duration, a.vp, w)) c.fillRect(Math.round(r.x), ROW.section.y, 1, ROW.section.h);
  }
  c.font = `12px ${cssVar('--font-mono')}`;
  c.textBaseline = 'middle';
  for (const s of laneShapes(a.markers, a.vp, w, a.duration, a.clipStart, a.clipEnd)) {
    c.globalAlpha = s.inClip ? 1 : 0.3;
    const sel = s.id === a.selected;
    if (s.kind === 'section') {
      const [a0, a1] = band(s.x0, s.x1, ROW.section.y, ROW.section.h, s.color, s.ink, s.label);
      c.fillStyle = cssVar(s.ink); c.fillRect(Math.round(s.x0), ROW.section.y, 2, ROW.section.h);
      if (sel) outline(a0, ROW.section.y, a1 - a0, ROW.section.h);
    } else if (s.kind === 'range') {
      const [a0, a1] = band(s.x0, s.x1, ROW.range.y, ROW.range.h, s.color, s.ink, s.label);
      if (sel) outline(a0, ROW.range.y, a1 - a0, ROW.range.h);
    } else {
      const x = Math.round(s.x0);
      c.fillStyle = cssVar(s.color);
      c.fillRect(x - 1, ROW.range.y, 2, h - ROW.range.y);
      c.fillRect(x + 1, ROW.point.y + 2, 9, 8);
      if (sel) outline(x - 4, ROW.point.y, 16, ROW.point.h);
    }
  }
  c.globalAlpha = 1;
}
```
  `MarkersLane.tsx` (read-only for now; Task 9 replaces it):
```tsx
import { useStore } from '../../state/store';
import { drawMarkerLane } from './drawMarkers';
import { LaneCanvas } from './LaneCanvas';
import { MARKER_LANE_H } from './markerLane';
import type { Viewport } from './viewport';

interface Props { width: number; vp: Viewport; clipStart: number; clipEnd: number; duration: number }

export function MarkersLane({ width, vp, clipStart, clipEnd, duration }: Props) {
  const markers = useStore((s) => s.project.markers);
  const tempo = useStore((s) => s.project.tempo);
  const analysis = useStore((s) => s.analysis);
  const args = { markers, vp, duration, clipStart, clipEnd, selected: null, analysis, tempo };
  return (
    <>
      <div className="tl-lab">MARKERS</div>
      <div className="tl-lane tl-lane-markers">
        <LaneCanvas width={width} height={MARKER_LANE_H} draw={(c, w, h) => drawMarkerLane(c, w, h, args)} deps={[markers, vp, duration, clipStart, clipEnd, analysis, tempo]} />
      </div>
    </>
  );
}
```
  `Timeline.tsx`: import `MarkersLane` and render, after the `LANES.map(...)` block and before the stems group:
```tsx
          <div className="tl-lane-row" style={{ display: 'contents' }}>
            <MarkersLane width={width} vp={vp} clipStart={win.start} clipEnd={win.start + win.duration} duration={audio.duration} />
          </div>
```
  `timeline.css` (append): `.tl-lane.tl-lane-markers { height: 56px; cursor: crosshair; touch-action: none; }`
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`, ASCII/CRLF checks. Browser check:** load the synthetic track and wait for analysis; a MARKERS lane appears under HATS, empty, with faint ticks at the detected section starts. Add markers from the console through a temporary `window.__store` hook in `main.tsx` (`__store.getState().updateProject((p) => ({ ...p, markers: [...] }))` with one of each point action, a range and two sections, one point after the clip end) and confirm in a screenshot: coloured flags, a blue labelled range bar, labelled section bands, the out-of-clip flag greyed. Remove the hook and check `git diff` before committing.
- [ ] **Step 5: Commit** `feat: Markers lane drawing`.

---

### Task 9: Markers lane interactions, toolbar and inspector

**Files:**
- Modify: `app/src/ui/timeline/MarkersLane.tsx` (replace), `app/src/ui/shortcuts.ts`, `app/src/ui/timeline/timeline.css`
- Test: `app/tests/shortcuts.test.ts` (extend)

**Interfaces:**
- Consumes: Task 1 edit helpers, `newGestureKey`/`onGestureInterrupt` (Task 3), store `updateProject(fn, { label, key })`, `undo`, `redo`, `history`, `historyButton`, `isTextEntry` (Task 4), Task 8 helpers, `transport.time()`/`transport.seek()`.
- Produces: `ui/shortcuts.ts` `export type MarkerShortcut = 'drop' | 'prev' | 'next' | 'delete' | 'deselect'; export function markerShortcut(e: KeyLike): MarkerShortcut | null;` (M without Ctrl/Cmd/Alt -> drop; `[` prev; `]` next; `Delete` delete; `Escape` deselect; anything with Ctrl or Cmd -> null).

Behaviour (spec "Timeline UI"):
- Toolbar row above the lane: Type select (Flash, Cut, Punch, Next line, Blank, Section, Range), State select only when Range is picked, "Use detected sections" (disabled without detected sections; with existing section markers it asks once inline "Replace your N section markers?" Replace / Keep), a hint, and Undo/Redo buttons with the same counts and tooltips as the header. Everything is disabled while exporting. Buttons blur after a click so Space keeps playing.
- Placing: click on empty lane drops the chosen type at the snapped time (Alt-click: free); dragging across empty lane draws a range of the chosen range state (snapped ends; Alt free) as one undo step "Added range"; `M` drops the chosen type at the playhead (exact time).
- Editing: pointer down on a marker selects it; dragging the body moves it (snapped; Alt free), dragging a range end resizes it; each drag is one undo step (gesture key); a drag starts after 4 px of movement. `Delete` removes the selected marker, `Escape` deselects, `[`/`]` seek to the previous/next marker and select it. Shortcuts are ignored while a text field, select or input has focus or while exporting. An undo during a drag ends the drag first (`onGestureInterrupt`).
- Inspector row under the lane: kind, Action select (points) or State select (ranges) or Label text field (sections, max 40 chars, typing merges into one step via the key `section-label:<id>` and the 500 ms rule), the exact time text, Delete button; "Select a marker to edit it." when none.
- With no audio loaded the Timeline shows its existing empty state, so the lane and toolbar are not available (spec: lane empty, toolbar disabled).

- [ ] **Step 1: Write the failing test** (append to `app/tests/shortcuts.test.ts`, add `markerShortcut` to the import):
```ts
describe('marker shortcuts', () => {
  it('maps M, [, ], Delete and Escape, ignoring Ctrl, Cmd and Alt+M', () => {
    expect(markerShortcut(key('m'))).toBe('drop');
    expect(markerShortcut(key('M', { shiftKey: true }))).toBe('drop');
    expect(markerShortcut(key('m', { altKey: true }))).toBeNull();
    expect(markerShortcut(key('['))).toBe('prev');
    expect(markerShortcut(key(']'))).toBe('next');
    expect(markerShortcut(key('Delete'))).toBe('delete');
    expect(markerShortcut(key('Escape'))).toBe('deselect');
    expect(markerShortcut(key('m', { ctrlKey: true }))).toBeNull();
    expect(markerShortcut(key('Delete', { metaKey: true }))).toBeNull();
    expect(markerShortcut(key('x'))).toBeNull();
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** `ui/shortcuts.ts` (append):
```ts
export type MarkerShortcut = 'drop' | 'prev' | 'next' | 'delete' | 'deselect';

export function markerShortcut(e: KeyLike): MarkerShortcut | null {
  if (e.ctrlKey || e.metaKey) return null;
  if (e.key === 'm' || e.key === 'M') return e.altKey ? null : 'drop';
  if (e.key === '[') return 'prev';
  if (e.key === ']') return 'next';
  if (e.key === 'Delete') return 'delete';
  if (e.key === 'Escape') return 'deselect';
  return null;
}
```
  `MarkersLane.tsx` (full replacement):
```tsx
import { useEffect, useRef, useState } from 'react';
import { transport } from '../../audio/transport';
import {
  addMarker, moveMarker, neighbourMarker, removeMarker, replaceSections, resizeRange, sectionsFromDetected, setRangeSpan, snapToGrid,
  updateMarker, POINT_ACTIONS, RANGE_STATES, SECTION_LABEL_MAX, type Marker, type MarkerCtx, type PointAction, type RangeState,
} from '../../model/markers';
import { newGestureKey, onGestureInterrupt } from '../../state/history';
import { useStore } from '../../state/store';
import { historyButton } from '../historyLabels';
import { isTextEntry, markerShortcut } from '../shortcuts';
import { drawMarkerLane } from './drawMarkers';
import { LaneCanvas } from './LaneCanvas';
import { draftFor, markerHit, markerTimeText, MARKER_LANE_H } from './markerLane';
import { MARKER_TYPES, POINT_LABEL, RANGE_LABEL, typeLabel, type MarkerTypeId } from './markerLabels';
import { xToTime, type Viewport } from './viewport';

const DRAG_PX = 4;
type Drag =
  | { mode: 'move'; id: string; offset: number; x0: number; moved: boolean; key: string }
  | { mode: 'resize'; id: string; edge: 'start' | 'end'; x0: number; moved: boolean; key: string }
  | { mode: 'draw'; t0: number; x0: number; moved: boolean; key: string; id: string | null };

interface Props { width: number; vp: Viewport; clipStart: number; clipEnd: number; duration: number }

const KIND_TEXT: Record<Marker['kind'], string> = { point: 'Point', range: 'Range', section: 'Section' };

export function MarkersLane({ width, vp, clipStart, clipEnd, duration }: Props) {
  const markers = useStore((s) => s.project.markers);
  const tempo = useStore((s) => s.project.tempo);
  const analysis = useStore((s) => s.analysis);
  const exporting = useStore((s) => s.exporting);
  const history = useStore((s) => s.history);
  const updateProject = useStore((s) => s.updateProject);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const [type, setType] = useState<MarkerTypeId>('flash');
  const [rangeState, setRangeState] = useState<RangeState>('breakdown');
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmSections, setConfirmSections] = useState(false);
  const drag = useRef<Drag | null>(null);
  const ctx: MarkerCtx = { tempo, duration };
  const sel = markers.find((m) => m.id === selected) ?? null;
  const selId = sel ? sel.id : '';
  const sectionCount = markers.filter((m) => m.kind === 'section').length;
  const detected = analysis?.sections ?? [];
  const u = historyButton('undo', history), r = historyButton('redo', history);

  // An undo during a drag ends the drag first (the store calls this before it undoes).
  useEffect(() => onGestureInterrupt(() => { drag.current = null; }), []);
  useEffect(() => { if (sectionCount === 0) setConfirmSections(false); }, [sectionCount]);

  const edit = (fn: (ms: Marker[]) => Marker[], label: string, key?: string) =>
    updateProject((p) => { const next = fn(p.markers); return next === p.markers ? p : { ...p, markers: next }; }, { label, key });

  const place = (t: number) => {
    let id: string | null = null;
    updateProject((p) => {
      const res = addMarker(p.markers, draftFor(type, t, rangeState, tempo), ctx);
      id = res.id;
      return { ...p, markers: res.markers };
    }, { label: `Added ${typeLabel(type)}` });
    setSelected(id);
  };

  const copyDetected = () => {
    if (sectionCount > 0 && !confirmSections) { setConfirmSections(true); return; }
    setConfirmSections(false);
    const drafts = sectionsFromDetected(detected, tempo, duration);
    edit((ms) => replaceSections(ms, drafts), 'Used detected sections');
  };

  const local = (e: React.PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const timeAt = (x: number, free: boolean) => { const t = xToTime(x, vp, width); return free ? t : snapToGrid(t, tempo); };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exporting || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = local(e);
    const hit = markerHit(markers, vp, width, duration, x, y);
    const key = newGestureKey();
    if (!hit) { drag.current = { mode: 'draw', t0: xToTime(x, vp, width), x0: x, moved: false, key, id: null }; return; }
    setSelected(hit.id);
    const m = markers.find((k) => k.id === hit.id);
    if (!m) return;
    drag.current = hit.part === 'body'
      ? { mode: 'move', id: m.id, offset: xToTime(x, vp, width) - m.t, x0: x, moved: false, key }
      : { mode: 'resize', id: m.id, edge: hit.part, x0: x, moved: false, key };
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const { x } = local(e);
    if (!d.moved && Math.abs(x - d.x0) < DRAG_PX) return;
    d.moved = true;
    if (d.mode === 'move') {
      const id = d.id, raw = xToTime(x, vp, width) - d.offset;
      const t = e.altKey ? raw : snapToGrid(raw, tempo);
      edit((ms) => moveMarker(ms, id, t, ctx), 'Moved marker', d.key);
    } else if (d.mode === 'resize') {
      const id = d.id, edge = d.edge, t = timeAt(x, e.altKey);
      edit((ms) => resizeRange(ms, id, edge, t, ctx), 'Resized range', d.key);
    } else {
      const a = e.altKey ? d.t0 : snapToGrid(d.t0, tempo), b = timeAt(x, e.altKey);
      const lo = Math.min(a, b), hi = Math.max(a, b);
      if (d.id === null) {
        let id: string | null = null;
        updateProject((p) => {
          const res = addMarker(p.markers, { kind: 'range', t: lo, end: hi, state: rangeState }, ctx);
          id = res.id;
          return { ...p, markers: res.markers };
        }, { label: 'Added range', key: d.key });
        d.id = id;
        setSelected(id);
      } else {
        const id = d.id;
        edit((ms) => setRangeSpan(ms, id, lo, hi, ctx), 'Added range', d.key);
      }
    }
  };

  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (d && d.mode === 'draw' && !d.moved) place(timeAt(d.x0, e.altKey));
  };

  // Re-registered every render so the handler sees the current type, state and selection.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = markerShortcut(e);
      if (!action || isTextEntry(e.target as HTMLElement | null) || useStore.getState().exporting) return;
      e.preventDefault();
      if (action === 'drop') place(transport.time());
      else if (action === 'prev' || action === 'next') {
        const m = neighbourMarker(useStore.getState().project.markers, transport.time(), action === 'prev' ? -1 : 1);
        if (m) { transport.seek(m.t); setSelected(m.id); }
      } else if (action === 'delete') {
        if (selected) { const id = selected; edit((ms) => removeMarker(ms, id), 'Deleted marker'); setSelected(null); }
      } else setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const args = { markers, vp, duration, clipStart, clipEnd, selected, analysis, tempo };
  return (
    <>
      <div className="tl-lab" />
      <div className="tl-mk-bar" role="toolbar" aria-label="Markers">
        <label className="tl-mk-field">
          <span>Type</span>
          <select value={type} disabled={exporting} onChange={(e) => setType(e.target.value as MarkerTypeId)}>
            {MARKER_TYPES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        {type === 'range' && (
          <label className="tl-mk-field">
            <span>State</span>
            <select value={rangeState} disabled={exporting} onChange={(e) => setRangeState(e.target.value as RangeState)}>
              {RANGE_STATES.map((s) => <option key={s} value={s}>{RANGE_LABEL[s]}</option>)}
            </select>
          </label>
        )}
        {confirmSections ? (
          <span className="tl-mk-field" role="group" aria-label="Replace section markers">
            <span>Replace your {sectionCount} section marker{sectionCount === 1 ? '' : 's'}?</span>
            <button className="btn" disabled={exporting} onClick={(e) => { copyDetected(); e.currentTarget.blur(); }}>Replace</button>
            <button className="btn ghost" onClick={(e) => { setConfirmSections(false); e.currentTarget.blur(); }}>Keep</button>
          </span>
        ) : (
          <button className="btn ghost" disabled={exporting || detected.length === 0} onClick={(e) => { copyDetected(); e.currentTarget.blur(); }}>Use detected sections</button>
        )}
        <span className="hint">Click to place{' \u00b7 '}Alt places freely{' \u00b7 '}Drag draws a range{' \u00b7 '}M at playhead{' \u00b7 '}[ ] jump</span>
        <button className="btn ghost" disabled={u.disabled || exporting} title={u.title} onClick={(e) => { undo(); e.currentTarget.blur(); }}>{u.text}</button>
        <button className="btn ghost" disabled={r.disabled || exporting} title={r.title} onClick={(e) => { redo(); e.currentTarget.blur(); }}>{r.text}</button>
      </div>
      <div className="tl-lab">MARKERS</div>
      <div
        className="tl-lane tl-lane-markers"
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
      >
        <LaneCanvas width={width} height={MARKER_LANE_H} draw={(c, w, h) => drawMarkerLane(c, w, h, args)} deps={[markers, vp, duration, clipStart, clipEnd, selected, analysis, tempo]} />
      </div>
      <div className="tl-lab" />
      <div className="tl-mk-insp" aria-label="Selected marker">
        {sel ? (
          <>
            <span className="tl-mk-kind">{KIND_TEXT[sel.kind]}</span>
            {sel.kind === 'point' && (
              <select aria-label="Action" value={sel.action} disabled={exporting} onChange={(e) => edit((ms) => updateMarker(ms, selId, { action: e.target.value as PointAction }), 'Changed marker')}>
                {POINT_ACTIONS.map((a) => <option key={a} value={a}>{POINT_LABEL[a]}</option>)}
              </select>
            )}
            {sel.kind === 'range' && (
              <select aria-label="State" value={sel.state} disabled={exporting} onChange={(e) => edit((ms) => updateMarker(ms, selId, { state: e.target.value as RangeState }), 'Changed range')}>
                {RANGE_STATES.map((s) => <option key={s} value={s}>{RANGE_LABEL[s]}</option>)}
              </select>
            )}
            {sel.kind === 'section' && (
              <input
                type="text" aria-label="Section label" maxLength={SECTION_LABEL_MAX} value={sel.label} disabled={exporting} spellCheck={false}
                onChange={(e) => edit((ms) => updateMarker(ms, selId, { label: e.target.value }), 'Edited section label', `section-label:${selId}`)}
              />
            )}
            <span className="readout">{markerTimeText(sel)}</span>
            <button className="btn ghost" disabled={exporting} onClick={(e) => { edit((ms) => removeMarker(ms, selId), 'Deleted marker'); setSelected(null); e.currentTarget.blur(); }}>Delete</button>
          </>
        ) : <span className="kv">Select a marker to edit it. Delete removes it, Escape deselects.</span>}
      </div>
    </>
  );
}
```
  (If TypeScript narrows `id` to `null` after the `updateProject` callbacks, that is only a type-level view; the assignment happens synchronously inside zustand's `set`. Keep the variable typed `string | null`.)
  `timeline.css` (append):
```css
.tl-mk-bar, .tl-mk-insp { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); font: 400 var(--text-label) var(--font-mono); color: var(--color-grey-400); }
.tl-mk-bar .hint { margin-left: auto; }
.tl-mk-field { display: flex; align-items: center; gap: var(--space-2); }
.tl-mk-bar select, .tl-mk-insp select, .tl-mk-insp input { font: inherit; }
.tl-mk-kind { color: var(--color-black); }
```
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`, ASCII/CRLF checks. Browser check** (synthetic track, analysis done, Clip length Full so every marker is inside the clip):
  1. Type Flash, click the lane at a beat: a flag appears snapped to the beat line (compare with the Beats grid), the inspector shows "Point", Flash and the time; Undo shows "Undo: Added Flash". Alt-click places off the grid.
  2. Seek the transport to the flag (`[`/`]`) and read the preview canvas mean brightness with `getImageData` at the marker and 0.3 s later: brighter at the marker. Repeat for Punch (screenshot shows the zoom) and Blank (text and waveform gone at the marker, back 0.3 s later).
  3. Pick Range, State Breakdown, drag across two bars: one bar labelled Breakdown; play through it and confirm the darkening ramps in and out (screenshots before, at the start + 0.06 s and in the middle). Drag its end: resizes; drag its body: moves; each is one undo step.
  4. Type Cut with Cuts on and the Markers trigger (Background tab, pool of two generated PNGs): the background changes at the Cut flag; the CUTS lane shows a tick there.
  5. "Use detected sections": section bands appear matching the SECTIONS lane; click it again: "Replace your N section markers?" -> Replace. Select a section and rename it; type quickly: one undo step.
  6. M drops at the playhead; Delete removes the selected marker; Escape deselects; typing `m` in the Text tab title does not drop a marker.
  7. Undo/redo across a marker move, a Style tab Darken change and a title edit (header buttons and Ctrl+Z/Ctrl+Y), counts and tooltips correct; start a slow marker drag and press Ctrl+Z mid-drag (keyboard while holding the mouse): the drag ends and the marker returns.
  Take screenshots of the lane and fix visible layout problems. No debugging hooks left.
- [ ] **Step 5: Commit** `feat: place, move, resize and edit markers on the Markers lane`.

---

### Task 10: Docs, checklist and final verification

**Files:**
- Modify: `Docs/superpowers/specs/2026-10-08-phase-3c-1-markers-design.md`, `Docs/manual-test-checklist.md`

- [ ] **Step 1: Add a "Deviations and decisions" section to the spec** (ASCII only, keep its line endings), recording what was built, including: `CutTrigger` (`CutEvery | 'marker'`) so Playback direction cannot use markers; forced Cut markers keep the minimum gap among themselves and push grid or drum cuts closer than the gap aside; the analysis tempo is not an undo step and is rebased into every stored snapshot so undo never brings back the old tempo; the automatic fit/title after Replace audio is not recorded; drags (markers, clip grip, focus pan) are one step each through gesture keys instead of the 500 ms rule; blank fades every layout command (text, waveform and the layout's boxes and lines), not only text and waveform; Blackout lerps the final darken to 1 and a flash still shows above it; Freeze also mutes blank; overlapping ranges blend in start order; `next-line` and the Marker source also work without analysis; `M` drops at the exact playhead time; the existing SECTIONS lane is the detected-sections suggestion layer (plus faint ticks in the Markers lane); without audio the timeline's empty state replaces the lane; anything else the implementers changed. Follow-ups: History dropdown, recipe tuning, multi-select and copy/paste, section looks (3c-2).
- [ ] **Step 2: Add a "Phase 3c-1 (markers and undo/redo)" section to the manual checklist** (Chrome or Edge, a real track such as Get Weird): place each point type and see Flash, Punch, Blank, Next line (with alternate lines set) and Cut (Cuts on, two clips, trigger Markers and also Bar plus a Cut marker) in preview and in an exported 15 s clip at the same frames; draw each range state and judge the ramps (no pops), Blackout with a flash inside, Freeze over Heavy reactions, two overlapping ranges; snapping on and off (Alt) with and without a tempo; markers outside the clip greyed and inert; "Use detected sections" and relabelling; M, [ ], Delete, Escape, ignored while typing; the Marker source mapped to Zoom punch; Undo/Redo counts, tooltips, Ctrl+Z/Ctrl+Shift+Z/Ctrl+Y from every tab; undo back to the saved state clears the unsaved dot; remove a background image then undo past it (notice, no broken background); open a project and replace the audio: history cleared; save, reopen: markers kept; open an old project: no markers, nothing else changed.
- [ ] **Step 3: Final verification.** Run `npx tsc --noEmit`, `npx vitest run`, `npm run build`, the ASCII scan and CRLF checks on every new source file; report real counts. In the browser repeat a short smoke test of Task 9 steps 1, 3, 5 and 7 on the final build. Commit `docs: phase 3c-1 deviations and manual checklist` (only the two docs).

---

## Self-review

**Spec coverage.**
- Data model, sorting, snapping, merge, minimum range length, tempo change does not move markers (times are seconds; nothing re-snaps them): Task 1.
- Loader cleaning, ids, sorting, old files, enum guards, save round trip, schema version unchanged: Task 2 (drafts reuse `buildProjectFile`, so they carry markers).
- Point envelopes, range states and weights, blending, Freeze, priority, next-line counting from the clip start, markers outside the clip inert, blank in the renderer, determinism: Task 5 (recipe numbers in one block, pinned by a test).
- Marker source pulse through attack/release, labels, enum, loader, presets unchanged, meter: Task 6.
- Cuts `marker` trigger, forced cuts when another trigger is used, pure `cutTimes`, planner memo: Task 7.
- Lane drawing (flags by action, labelled range bars and section bands, greyed outside the clip, suggestion layer): Task 8.
- Toolbar (type picker, state dropdown, Use detected sections with one confirmation, Undo/Redo), placing (click, Alt-click, M, drag a range), editing (select, move, resize, Delete, Escape, [ ]), inspector, shortcuts ignored in text fields: Task 9 (with `markerShortcut` and `isTextEntry` tested).
- Undo/redo: stacks, 100 limit, 500 ms merge, no record for unchanged references, not recorded (analysis tempo, audio/stem/media, view state), clearing (open, new track/replace audio; not analysis), dangling media with notice, header counts and tooltips with labels, dirty by reference, undo during a drag: Tasks 3 and 4 (plus gesture keys in Tasks 4 and 9).
- Docs and manual checklist: Task 10.

**Placeholder scan.** Every code step has the code; Task 4's three call-site edits and Task 7's caller edits name the exact expression to change; Task 8's `MarkersLane.tsx` is replaced in full by Task 9 (both versions are given).

**Type consistency.** `markersAt(ms, t, spanOf, from, to)` is defined in Task 1 and called with `envelopeSpan` in Task 5. `MarkerSignals`/`NO_MARKER_SIGNALS` live in `evaluate.ts` (Task 5) and are used by `markerEffects.ts` (Task 5), `signals.ts`/`DirectPanel.tsx` (Task 6). `reactionAt`'s seventh parameter is `marks: MarkerSignals`. `FrameState.blank` is produced by Task 5 and consumed by `scene.ts` in the same task. `EditOpts { label, key, record }` (Task 3) is what `MarkersLane` and the call sites pass (Tasks 4, 9). `History` steps carry optional `label` and `historyButton` reads the top label (Task 4). `CutTrigger` is the type of `Cuts.every`; `triggerTimes` keeps `CutEvery`, and `cutTimes` handles `'marker'` before calling it. `createPlanner`'s seventh argument `markers` matches `buildCutPlan`'s. `MarkerTypeId`, `draftFor`, `markerHit`, `laneShapes`, `ROW`, `MARKER_LANE_H` are produced in Task 8 and consumed in Tasks 8 and 9.
