# Lyrics M4 (the intensity lane) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lyrics projects get an Intensity lane of ranges (level, fades, curve) and an optional "Drive from drops" source; each lyric line is drawn at the highest intensity reached while it shows, in the preview and in export.

**Architecture:** Pure maths and edits (`lyrics/intensity.ts`, `model/intensity.ts`) are node-tested. The data lives in `Project.lyrics.intensity`. `layerHost.ts` asks `lineIntensity` for the line on screen and for the next line it builds ahead. The lane is a pure geometry module plus a React component built like `MarkersLane.tsx` and `LyricsTrack.tsx`.

**Tech Stack:** TypeScript, React, zustand, vitest (from `app/`: `npx tsc --noEmit && npx vitest run --exclude "**/fontsWedges.test.ts" && npx vite build`; run the full suite with the font sweeps once at the end).

**Spec:** `Docs/superpowers/specs/2026-11-24-lyrics-m4-intensity-design.md`. Branch: create `lyrics-m4` from `lyrics-extras` (it carries this design and the extras pass; merge `lyrics-extras` into `master` first).

## Global Constraints

- `MAX_RANGES = 500`, `DEFAULT_FADE = 0.5` s, default level 1, default curve `'s-curve'`. Ranges are kept sorted by `start` with unique ids (`i1`, `i2`, ...).
- Intensity results are always finite and in 0..1. A line's time on screen is half-open `[start, end)`.
- The base level is the existing `style.intensity` and is a floor; ranges and drops can only raise it.
- No 3D rebuild while playing a line: only a project edit changes a line on screen. Geometry keeps the 20 intensity steps (`quantizeIntensity`).
- Reel behaviour and all existing tests stay green. Run `npx vite build` before every task's final commit.

## Review Focus

1. Hostile saved data (NaN, infinite, reversed or zero-length ranges, level above 1, negative fades, unknown curve, 501 ranges, prototype keys): loads safely, never crashes the host or the lane (Task 1 tests).
2. The intensity of a line is always finite and within 0..1, whatever the ranges are: zero-length lines, lines inside a plateau, ranges touching a line's start or end, overlapping ranges, fades longer than the range (Task 1 tests).
3. A range edited while its line is on screen takes effect on the next frame and does not recompute per frame (Task 3 test with a counting stub).
4. Lane gestures at the edges: a drag outside the lane, a drag shorter than the minimum, a range pushed past 0 or the song length, snapping onto a line boundary that equals the other edge, the 500 cap (Task 2 and Task 4 tests).
5. Reel projects and Lyrics projects without ranges draw exactly as before (Task 3 test).

---

### Task 1: Intensity data, maths and loader

**Files:**
- Modify: `app/src/model/lyrics.ts`, `app/src/project/enums.ts`, `app/src/project/load.ts`
- Create: `app/src/lyrics/intensity.ts`
- Test: `app/tests/lyricsIntensity.test.ts`, `app/tests/lyricsProject.test.ts` (append), existing tests that build a `LyricsData` literal (add `intensity: defaultIntensity`)

**Interfaces:**
- Produces in `model/lyrics.ts`: `type IntensityCurve = 'linear' | 'ease-in' | 'ease-out' | 's-curve' | 'hard'`; `interface IntensityRange { id: string; start: number; end: number; level: number; fadeIn: number; fadeOut: number; curve: IntensityCurve }`; `interface IntensityData { ranges: IntensityRange[]; fromDrops: boolean }`; `LyricsData.intensity: IntensityData`; `defaultIntensity: IntensityData`; `MAX_RANGES`, `DEFAULT_FADE`; `newRangeId(): string` and `reseedRangeIds(ranges): void` (counter pattern of `reseedLineIds`).
- Produces in `project/enums.ts`: `INTENSITY_CURVES` with an `Exhaustive` entry.
- Produces in `lyrics/intensity.ts`:
  - `rangeValue(r: IntensityRange, t: number): number`: 0 outside the half-open `[start, end)`, inside `level * ramp`. The ramp rises 0 to 1 over the first `fadeIn` s and falls 1 to 0 over the last `fadeOut` s, shaped by `curve` (`linear` x, `ease-in` x squared, `ease-out` 1 minus (1 minus x) squared, `s-curve` x squared times (3 minus 2x), `hard` always 1). `fadeIn` and `fadeOut` are clamped to at least 0 and scaled down together when their sum exceeds the length. Non-finite fields make the range count as 0 everywhere.
  - `intensityAt(t: number, base: number, data: IntensityData, markers: readonly Marker[]): number`: the highest of `base`, every range at `t`, and 1 when `data.fromDrops` and a marker with `kind === 'range'` and `state === 'drop'` covers `t` (half-open); clamped to 0..1; non-finite `base` counts as 0.
  - `lineIntensity(line: { start: number; end: number }, base: number, data: IntensityData, markers: readonly Marker[]): number`: the highest value the same function reaches anywhere in `[line.start, line.end)`. It is found exactly, not by sampling: for each range overlapping the line (`r.start < line.end && r.end > line.start`), take the largest ramp value at the overlap's two ends and at the points where the plateau begins and ends (`r.start + fadeIn`, `r.end - fadeOut`, each clipped into the overlap), using the closed-interval value inside the range so a `hard` range that ends inside the line counts at its level; a drop marker overlapping the line gives 1; an empty or reversed line (`end <= start`) is evaluated at `line.start` only.
- Loader: `lyricsIntensity(v: unknown): IntensityData` in `load.ts`, called from `lyrics()`: ranges need finite `start >= 0` and `end > start`, `level` clamped to 0..1 (non-finite: dropped), `fadeIn`/`fadeOut` clamped to `>= 0` (non-finite: `DEFAULT_FADE`) and scaled to fit, `curve` via `oneOf` (default `'s-curve'`), ids regenerated when missing or duplicated, sorted by start, at most `MAX_RANGES`; `fromDrops` via `bool`. `reseedRangeIds` is called.

- [ ] **Step 1: Failing tests** in `lyricsIntensity.test.ts` (with a small `range(...)` builder): `rangeValue` is 0 before the start and at the end, `level` in the middle of a plateau, 0 at the start with a fade-in and `level` once the fade-in is done, for each curve at the half point of a fade (`linear` 0.5, `ease-in` 0.25, `ease-out` 0.75, `s-curve` 0.5, `hard` 1 at the very start); fades longer than the range are scaled so the value never exceeds `level` and never goes negative; `level` 0.5 scales everything; NaN fields give 0. `intensityAt`: base is the floor (no range gives the base), overlapping ranges take the highest, base above a range's level wins, drops raise to 1 only when `fromDrops` is on and only for `state: 'drop'` ranges (not `breakdown`, not point markers), a drop covers `[t, end)`. `lineIntensity`: no ranges gives the base for every line; a range covering the whole line gives its plateau level; a range ending exactly at the line's start gives the base; a range starting exactly at the line's end gives the base; a range covering only the end of the line raises it to the range's value at the line's end side peak (for a `hard` range its level); a line inside a fade-in gets the value at the line's end; a line spanning a whole plateau gets `level`; a fade across three consecutive lines gives strictly rising values; a zero-length or reversed line does not throw and gives a value in 0..1; with ten hostile ranges (NaN, Infinity, negative, reversed) every result is finite and within 0..1; results never exceed 1 even with `base: 5` or `level: 9`. In `lyricsProject.test.ts`: a project with ranges and `fromDrops` round trips; a missing block gives the default; ranges with bad numbers are dropped or clamped as listed; 501 ranges load as 500; reversed or zero-length ranges are dropped; a range's fades longer than its length load scaled to fit; duplicate ids become unique; the result is sorted; `JSON.parse('{"__proto__":{"x":1}}')` as the block loads the default.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsIntensity.test.ts tests/lyricsProject.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the types, enums, `intensity.ts` and the loader.
- [ ] **Step 4:** Run the whole suite without the sweeps, `tsc`, `vite build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: intensity ranges, the line intensity maths and loader validation`.

### Task 2: Range edits (pure)

**Files:**
- Create: `app/src/model/intensity.ts`, `app/tests/intensityEdit.test.ts`

**Interfaces:**
- Consumes: `IntensityRange`, `MAX_RANGES`, `DEFAULT_FADE`, `newRangeId` (Task 1); `quarterBeat` and `Tempo` from `model/markers` and `model/types`.
- Produces in `model/intensity.ts` (`ctx: { tempo: Tempo | null; duration: number }`; every function returns the same array when nothing changes and a new sorted array otherwise):
  - `minRangeLength(ctx): number` (`quarterBeat(ctx.tempo)`).
  - `addRange(ranges, start: number, end: number, ctx): { ranges: IntensityRange[]; id: string | null }`: orders the two times, clamps them into `[0, ctx.duration]`, enforces the minimum length (extending the end, or moving the start back when at the song's end), gives defaults (level 1, `DEFAULT_FADE` each, `'s-curve'`), `id: null` and the same array at `MAX_RANGES` or when no non-empty range fits.
  - `moveRange(ranges, id, start, ctx)`: keeps the length, clamps into `[0, duration]`.
  - `resizeRange(ranges, id, edge: 'start' | 'end', t, ctx)`: clamps into `[0, duration]` and keeps at least the minimum length (the dragged edge stops at the other edge plus or minus the minimum).
  - `updateRange(ranges, id, patch: Partial<Pick<IntensityRange, 'level' | 'fadeIn' | 'fadeOut' | 'curve'>>)`: clamps `level` to 0..1, fades to `>= 0`, ignores non-finite numbers and unknown curves, and does not scale the fades (that happens at evaluation).
  - `removeRange(ranges, id)`.
  - `snapToLines(t: number, lines: readonly { start: number; end: number }[], distance: number): number`: the nearest line start or end within `distance` seconds of `t`, else `t`.

- [ ] **Step 1: Failing tests** in `intensityEdit.test.ts`: `addRange` orders reversed times, clamps below 0 and past the duration, applies the minimum length at the song's end and for a tiny drag, uses a quarter beat with a tempo and 0.15 s without, sets the defaults, sorts the result, returns `id: null` and the same array at 500 ranges and for a zero-length song; `moveRange` keeps the length and stops at 0 and at the duration; `resizeRange` start edge cannot pass the end minus the minimum, end edge cannot go below the start plus the minimum, both clamp to the song; `updateRange` clamps level 5 to 1 and -1 to 0, ignores NaN and `'wobble'`, changes only the given fields; every function returns the identical array for an unknown id or an unchanged value; `removeRange`; `snapToLines` snaps to the nearest of a start and an end, ignores lines farther than the distance, returns `t` for no lines, and picks the nearer when two are in range.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/intensityEdit.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `model/intensity.ts`.
- [ ] **Step 4:** Run the file, then `tsc`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: pure edits for intensity ranges`.

### Task 3: Draw lines at their intensity

**Files:**
- Modify: `app/src/lyrics/layerHost.ts`, `app/tests/lyricsLayerHost.test.ts`
- Test: `app/tests/lyricsLayerHost.test.ts` (extend)

**Interfaces:**
- Consumes: `lineIntensity` (Task 1), `activeLine` (M2).
- Produces: `layerHost.ts` exports `activeLineIntensity(project: Project, line: LyricLine): number` (`lineIntensity(line, project.lyrics.style.intensity, project.lyrics.intensity, project.markers)`), and the host uses it for the line it draws (`renderer.draw(rows, intensity, t)`) and for the next line it builds ahead (`renderer.prebuild(rows, intensity)`). It keeps one memo per (line id, `project.lyrics.intensity` reference, `project.markers` reference, `style.intensity`) so nothing is recomputed per frame while those are unchanged. The "built ahead" mark also includes the next line's intensity, so a changed range builds it again.

- [ ] **Step 1: Failing tests** in `lyricsLayerHost.test.ts` (use the file's `project(...)` helper, extending it to accept `intensity` data and `markers`): with a range of level 0.8 over a line, `renderer.draw` receives 0.8 for that line and the base for a line outside it; the next line is built ahead with its own computed intensity, not the current line's; changing the range (a new project object) while the line is showing makes the next `draw` use the new value without creating a renderer; the memo: with a counting wrapper around `lineIntensity` (module mock or an injected dependency in `deps`), 100 draws of the same line with unchanged data compute it once; a project with no ranges and `fromDrops` off draws exactly the base intensity (the old behaviour); `fromDrops` on with a drop marker over the line draws at 1; a Reel project still draws nothing.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsLayerHost.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Keep `activeRows` for the rows and add the line lookup beside it; for the injected counter use an optional `deps.lineIntensity` defaulting to the real function.
- [ ] **Step 4:** Run the whole suite without the sweeps, `tsc`, `vite build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: draw each lyric line at its intensity`.

### Task 4: The Intensity lane

**Files:**
- Create: `app/src/ui/timeline/intensityLane.ts`, `app/src/ui/timeline/IntensityTrack.tsx`, `app/src/ui/timeline/intensityActions.ts`, `app/tests/intensityLane.test.ts`
- Modify: `app/src/ui/timeline/Timeline.tsx` (mount under the Lyrics lane for Lyrics projects), `app/src/ui/timeline/timelineFit.ts` (the lane heights of the Lyrics lane, the Intensity lane and its inspector row are counted when the project is a Lyrics project, so nothing is clipped or overflows), `app/src/ui/timeline/timeline.css`

**Interfaces:**
- Consumes: Task 1 and 2 functions, `rangeValue`, `lineIntensity`, `Viewport`, `timeToX`, `xToTime`, `newGestureKey`, `onGestureInterrupt`, `LaneCanvas`.
- Produces in `intensityLane.ts` (pure): `INTENSITY_LANE_H = 44`, `EDGE_PX = 5`, `DRAW_MIN_PX = 4`, `SNAP_PX = 8`; `rangeShapes(ranges, vp, width, laneH): { id: string; x0: number; x1: number; path: number[] }[]` (visible ranges only; `path` is the filled outline of the value curve across the block as x, y pairs, sampled finely enough to show fades and a straight step for `hard`, with y following `level * ramp` from the bottom of the lane); `rangeHit(shapes, x): { id: string; part: 'start' | 'end' | 'body' } | null` (edges within `EDGE_PX`, the nearer edge wins on a narrow block, the later range on top); `snapTime(t, lines, vp, width, alt: boolean): number` (no snap with Alt, else `snapToLines` with `SNAP_PX` converted to seconds); `baseY(base, laneH): number`.
- Produces in `intensityActions.ts`: `addIntensityRange`, `moveIntensityRange`, `resizeIntensityRange`, `updateIntensityRange`, `removeIntensityRange` and `setFromDrops(p, on)`, each `(p: Project, ...) => Project` wrapping the Task 2 functions on `p.lyrics.intensity`, returning `p` when nothing changes.
- Component: a lane under the Lyrics lane (label `INTENSITY`) drawing the ranges (theme colours as the other lanes, the selected one outlined) and the base level as a thin line across; drag on empty lane draws a range (a drag shorter than `DRAW_MIN_PX` only deselects), drag a body moves it, drag an edge resizes it, edges snap to lyric line boundaries unless Alt is held; all gestures use `newGestureKey()` and `updateProject(fn, { label, key })`, end on `onGestureInterrupt`, and are ignored while exporting. Under the lane a one-row inspector for the selected range (Level slider 0 to 100%, Fade in and Fade out in seconds, Curve select, Delete) where each edit is one undo step (use `runLyricsDrag` from `ui/panels/lyricsActions` for the slider and number fields), a tick box `Drive from drops` (off by default) and the hint text. Delete or Backspace with a range selected and no text field focused removes it.

- [ ] **Step 1: Failing tests** in `intensityLane.test.ts`: `rangeShapes` returns only ranges overlapping the window, with x mapped from the viewport and a path whose heights follow `rangeValue` (zero at the start of a fade-in, full at the plateau, a vertical step for `hard`, lower plateau for `level` 0.5); `rangeHit` finds the start edge, end edge and body, prefers the nearer edge on a narrow block, returns null in a gap and picks the later range where two overlap; `snapTime` snaps to a line boundary within `SNAP_PX`, not beyond it, and returns the time unchanged with Alt; `baseY` is the bottom for 0 and the top for 1. Actions: each wraps its pure function on `p.lyrics.intensity`, returns the same project for no-ops, and one undo step each through the real store (drive `useStore.getState().updateProject` with a gesture key and assert `history.past.length` and `undo()` restoring the previous `lyrics.intensity`); `setFromDrops` toggles only that flag. A timelineFit test: the content height for a Lyrics project is larger than for a Reel project by the two lanes and the inspector row.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/intensityLane.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the pure module and actions first, then the component, the mount and the layout counts. Make the lane's CSS box the same height as its canvas (the earlier Lyrics lane is clipped because its canvas is 40 px in a 34 or 28 px box): size the new lane's box with `INTENSITY_LANE_H`, and fix `LyricsTrack` the same way if it is a one-line change.
- [ ] **Step 4:** Run the whole suite without the sweeps, `tsc`, `vite build`. Then `npm run dev` and, if a browser is available to you, draw a range, move and resize it, undo, and check the console; if no browser is available say so in the ledger (the user checks).
- [ ] **Step 5:** Commit `feat: the Intensity lane`.

### Task 5: Show each line's intensity, labels, Help and results

**Files:**
- Modify: `app/src/ui/timeline/LyricsTrack.tsx` (and its pure `lyricsLane.ts` if the bar maths belongs there), `app/src/ui/panels/TextStylePanel.tsx` (the slider label becomes `Base intensity`), `app/src/help/content.ts`, `app/tests/helpContent.test.ts` (only if its checks require it), `Docs/manual-test-checklist.md`, `Docs/superpowers/specs/2026-11-24-lyrics-m4-intensity-design.md`
- Test: `app/tests/lyricsLane.test.ts` (extend)

**Interfaces:**
- Consumes: `lineIntensity` (Task 1).
- Produces in `lyricsLane.ts`: `laneBlocks` gains an `intensity: number` per block when given the project's base, intensity data and markers (a new optional argument; without it the field is 0), and `LyricsTrack` draws a bar along the bottom of each block with height proportional to it (a faint bar at 0).

- [ ] **Step 1: Failing tests** in `lyricsLane.test.ts`: `laneBlocks(lines, vp, width, { base, data, markers })` sets each block's `intensity` from `lineIntensity` (a range over one line raises only that block; the base shows on the others); without the extra argument the existing tests are unchanged.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsLane.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement, then relabel the Text style slider to `Base intensity` (keep the hint text and add one sentence that ranges on the Intensity lane add to it); add a Help topic paragraph (plain ASCII) to the Lyrics tab or Text style topic describing the Intensity lane (drag to draw, edges snap to lines, Level and Fades, Drive from drops, the base is the floor, split a line to give one phrase its own intensity); make `helpAccuracy` and `helpContent` tests pass.
- [ ] **Step 4:** Add a checklist section `Lyrics M4 (intensity lane)` to `Docs/manual-test-checklist.md`: draw a range over a chorus and see its lines get more intense (letters, sparkles, flame); a fade across a verse builds up line by line; a range below the base does nothing and the base line shows why; Level and Fade fields and Curve each change the result; edges snap to lyric lines and Alt places freely; drag, resize and delete are one undo step each; Drive from drops raises lines under a drop marker range and is off by default; split a line and give one half its own range; the preview plays smoothly across the line changes of a song with ranges; export 9:16 and 16:9 and compare with the preview; save and reopen keeps the ranges; Reel unchanged. Append a `Results` section to the design doc with the test count and the calls made beyond the design.
- [ ] **Step 5:** Run the whole suite including the sweeps (`npx vitest run`, a few minutes), `tsc`, `vite build`. Commit `feat: show line intensity, labels, Help and checklist for Lyrics M4`. Then stop: the gate (a full song with Extreme moments previews smoothly and exports the same) is the user's check.
