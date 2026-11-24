# Lyrics M5a (line motion and transitions) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lyric lines enter and leave with a chosen motion (Instant, Dissolve, Move in/out, Slide in/out, Push, Zoom through, Rise, Pop, Flip), with a crossover of two lines, timing tweaks and a sway setting, identical in preview and export.

**Architecture:** Pure motion maths (`lyrics/motion.ts`) decides which lines are visible and each one's transform. The renderer draws one line per pass (fixed camera, per-line scale) and the layer host composites each pass onto the frame with that line's opacity, then draws the sparkles in a pass of their own. The motion settings live in `Project.lyrics.motion` and are edited on a new Motion tab.

**Tech Stack:** TypeScript, React, zustand, three.js, vitest (from `app/`: `npx tsc --noEmit && npx vitest run --exclude "**/fontsWedges.test.ts" && npx vite build`; the font sweeps run once at the end).

**Spec:** `Docs/superpowers/specs/2026-11-25-lyrics-m5a-motion-design.md`. Branch: create `lyrics-m5a` from `master`.

## Global Constraints

- `MotionId = 'instant' | 'dissolve' | 'move-in' | 'move-out' | 'slide-in' | 'slide-out' | 'push' | 'zoom-through' | 'rise' | 'pop' | 'flip'`; `Easing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out'`; `Direction = 'left' | 'right' | 'up' | 'down'`.
- Motion defaults: enter and exit `'dissolve'`, duration 0.5, easing `'ease-in-out'`, direction `'left'`, overlap 0, leadIn 0, sway 1. Limits: duration, overlap and leadIn 0 to 3 s; sway 0 to 1.
- At most 3 lines are drawn at once (the latest three by start time). All motion is a pure function of time: no `Math.random`, no clocks (the existing guard test over `app/src/lyrics` covers the new files).
- Instant, and any duration of 0, have no transition time: a line shows exactly `[start - leadIn, end - overlap)`; with the defaults a project with Instant draws exactly as before M5a.
- Each line reads the Intensity lane at its own time clamped to `[line.start, line.end)`; the extras read it at the current time.
- Reel projects are unchanged. Run `npx vite build` before every task's final commit.

## Review Focus

1. A Lyrics project whose motion is Instant with lead-in 0, overlap 0 and sway 1 draws the same lines at the same moments as the code before this milestone (host test against the old rule: `activeLine`) (Task 4).
2. Any time, including a seek into the middle of a transition, far before the first line, negative and huge: finite transforms and the same answer on every call (Task 1).
3. Very short lines, zero-length lines, duration 0, huge lead-in or overlap, four overlapping lines: valid windows, at most three lines, nothing NaN, no pop at the combine of a short line's enter and exit (Task 1).
4. Compositing leaves the canvas state as it found it: `globalAlpha` restored, and the Blank-marker fade multiplies with each line's opacity (Task 4).
5. Hostile saved motion data (NaN, unknown ids, out-of-range numbers, prototype keys) loads safely (Task 2).

---

### Task 1: Motion maths

**Files:**
- Create: `app/src/lyrics/motion.ts`, `app/tests/lyricsMotion.test.ts`

**Interfaces:**
- Produces in `motion.ts`:
  - the types above, `MOTION_IDS` and `EASINGS` and `DIRECTIONS` (readonly arrays), `MotionSettings { enter: MotionId; exit: MotionId; duration: number; easing: Easing; direction: Direction; overlap: number; leadIn: number; sway: number }`, `defaultMotion: MotionSettings`.
  - `interface LineTransform { x: number; y: number; z: number; scale: number; rotX: number; rotY: number; opacity: number }` (x and y are fractions of the visible width and height at the text plane, z a fraction of the visible height toward the camera, rotations in radians) and `REST: LineTransform` (zero offsets and rotations, scale 1, opacity 1).
  - `MOTION_LABELS: Record<MotionId, string>` (`Instant`, `Dissolve`, `Move in`, `Move out`, `Slide in`, `Slide out`, `Push`, `Zoom through`, `Rise`, `Pop`, `Flip`) and `TRANSITIONS: { id: string; label: string; enter: MotionId; exit: MotionId }[]`, the dropdown's pairs: Instant/Instant, Dissolve/Dissolve, Move in/Move out, Slide in/Slide out, Push/Push, Zoom through/Zoom through, Rise/Rise, Pop/Pop, Flip/Flip (labels `Instant`, `Dissolve`, `Move in`, `Slide in`, `Push`, `Zoom through`, `Rise`, `Pop`, `Flip`); `transitionIdFor(enter, exit): string` (the matching pair's id or `'custom'`).
  - `ease(easing: Easing, x: number): number` (clamps `x` to 0..1; linear x, ease-in x squared, ease-out 1 minus (1 minus x) squared, ease-in-out smoothstep).
  - `enterTransform(id: MotionId, p: number, direction: Direction): LineTransform` and `exitTransform(id, p, direction)`, `p` already eased 0..1: the enter is fully hidden or displaced at `p = 0` and exactly `REST` at `p = 1`; the exit is `REST` at `p = 0` and hidden or displaced at `p = 1`. *Instant* is always `REST`. *Dissolve*: opacity only. *Move in* travels in from the Direction edge (offset 0.6 of the view, no fade); *Move out* the mirror image to the opposite edge; *Slide in/out* the same with opacity; *Push*: the enter comes from the Direction side and the exit leaves to the opposite side, both with the same offset size, no fade; *Zoom through*: enter scale 0.4 and z negative (far) rising to REST with opacity; exit grows to scale 2.5 and moves toward the camera while the opacity falls to 0; *Rise*: y offset from -0.25 with opacity; *Pop*: scale from 0 with an overshoot to about 1.12 before settling at 1, opacity reaching 1 early (exit: shrinks to 0); *Flip*: rotX from 90 degrees to 0 with opacity. Exact distances and curves are the builder's to tune; the endpoint rules above are what the tests pin.
  - `showWindow(line: { start: number; end: number }, m: MotionSettings): { from: number; to: number }`: `enterDur` is 0 when `enter` is `'instant'` or `duration` is 0, else `duration`; `exitDur` likewise for `exit`; `from = start - leadIn`; `exitStart = end - overlap`; `to = exitStart + exitDur` when `exitDur > 0`, else `exitStart` (half-open `[from, to)`); when `to <= from` the window is empty.
  - `visibleLines<L extends { start: number; end: number }>(lines: readonly L[], t: number, m: MotionSettings, limit = 3): { line: L; transform: LineTransform }[]`: the lines whose window contains `t`, the latest `limit` by start time kept, oldest first; each transform is `combine(enterTransform(enter, ease(easing, enterP), direction), exitTransform(exit, ease(easing, exitP), direction))` with `enterP = enterDur > 0 ? clamp01((t - from) / enterDur) : 1` and `exitP = exitDur > 0 ? clamp01((t - exitStart) / exitDur) : 0`; `combine` multiplies opacity and scale and adds offsets and rotations. Non-finite `t` or `m` fields give `[]`.
  - `intensityTime(line, t): number` = `t` clamped into `[line.start, line.end - 1e-6]` (or `line.start` when the line is empty).

- [ ] **Step 1: Failing tests** in `lyricsMotion.test.ts`: every non-Instant `enterTransform` is not `REST` at `p = 0` (hidden or displaced) and deep-equals `REST` at `p = 1` for all four directions; every `exitTransform` is `REST` at `p = 0` and not `REST` at `p = 1`; Instant is `REST` for all `p`; Dissolve changes only opacity; Slide in has opacity and offset, Move in has offset without opacity; Push's enter and exit offsets point to opposite sides for each direction and `direction` flips the sign or axis (left/right, up/down) for Move, Slide and Push but not for Dissolve, Zoom through, Rise, Pop or Flip; Pop overshoots above scale 1 for some `p` in (0,1); every transform field is finite for `p` of -3, 0, 0.5, 1, 7, NaN (NaN treated as 0) and `opacity` stays within 0..1; `ease` is 0 at 0, 1 at 1 and monotonic for all four easings and clamps outside; `TRANSITIONS` has the nine entries and `transitionIdFor` returns their ids and `'custom'` for a mixed pair; `showWindow`: defaults give `[start, end + 0.5)` for Dissolve and `[start, end)` for Instant, lead-in 1 starts 1 s earlier, overlap 1 ends the line 1 s earlier (the exit starts at `end - 1`), duration 0 behaves like Instant, a window with `to <= from` is empty; `visibleLines`: with Instant and defaults it returns exactly the one line `activeLine` would for a sorted non-overlapping list at many times (same ids), with touching Dissolve lines both are visible during the 0.5 s after the boundary (the leaving line's opacity falls while the entering one's rises, summing near 1 for linear easing), a gap between lines shows nothing outside the windows, a short line (0.2 s) with 0.5 s Dissolve has a combined opacity that is continuous (no jump across 0.001 s steps over its whole window) and never above 1, four overlapping lines return only the latest three, `t` of -100, 1e9, NaN and `Infinity` give `[]` or finite results, and two calls with the same inputs give deep-equal results; `intensityTime` clamps below, inside and above a line and handles a zero-length line.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsMotion.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `motion.ts`.
- [ ] **Step 4:** Run the test and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: pure line motion maths`.

### Task 2: Motion data, loader and actions

**Files:**
- Modify: `app/src/model/lyrics.ts`, `app/src/project/enums.ts`, `app/src/project/load.ts`, existing tests that build a `LyricsData` literal
- Create: `app/src/ui/panels/motionActions.ts`
- Test: `app/tests/lyricsProject.test.ts` (append), `app/tests/motionActions.test.ts`

**Interfaces:**
- Consumes: `MotionSettings`, `defaultMotion`, `MOTION_IDS`, `EASINGS`, `DIRECTIONS`, `TRANSITIONS`, `transitionIdFor` (Task 1).
- Produces: `LyricsData.motion: MotionSettings` (`defaultLyrics.motion = defaultMotion`); `enums.ts` gets `Exhaustive` entries for the three unions; `lyricsMotion(v: unknown): MotionSettings` in `load.ts` (ids and easing and direction via `oneOf` with the defaults, numbers clamped to the limits, non-finite numbers give the default, a non-object gives `defaultMotion`, prototype keys ignored), called from `lyrics()`.
- Produces in `motionActions.ts` (each `(p: Project, ...) => Project`, returning `p` when nothing changes): `setTransition(p, id: string)` (sets enter and exit from `TRANSITIONS`; `'custom'` or an unknown id is a no-op), `setEnter(p, id)`, `setExit(p, id)`, `setDuration(p, v)`, `setEasing(p, e)`, `setDirection(p, d)`, `setOverlap(p, v)`, `setLeadIn(p, v)`, `setSway(p, v)` (numbers clamped, NaN ignored), `resetMotion(p)` (the whole block to `defaultMotion`).

- [ ] **Step 1: Failing tests:** `lyricsProject.test.ts`: a motion block round trips; a missing block loads `defaultMotion`; unknown ids, easings and directions fall back; `duration: 9` loads as 3, `-1` as 0, `NaN` as the default 0.5; `sway: 4` loads as 1; `{ "__proto__": {...} }` and a string load the defaults. `motionActions.test.ts`: `setTransition(p, 'slide-in')` sets enter `slide-in` and exit `slide-out`; `'dissolve'` sets both to dissolve; `'custom'` and `'nope'` return the same project; `setEnter` then `transitionIdFor` gives `'custom'` for a mixed pair; each numeric setter clamps (duration 9 to 3, overlap -2 to 0, sway 2 to 1) and ignores NaN; each setter returns the same project for an unchanged value; `resetMotion` restores the defaults and returns the same project when already default; each action is one undo step through the real store (drive `runLyricsEdit`, assert `history.past.length` grows by one and `undo()` restores the previous `lyrics.motion`).
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsProject.test.ts tests/motionActions.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the data, enums, loader and actions; fix the literals in existing tests (`motion: defaultMotion`).
- [ ] **Step 4:** Run the whole suite without the sweeps, `tsc`, `vite build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: motion settings in the project with loader validation and actions`.

### Task 3: Fixed camera and one pass per line (renderer)

**Files:**
- Modify: `app/src/lyrics/fit.ts`, `app/src/lyrics/text3d.ts`, `app/src/lyrics/composite.ts`
- Test: `app/tests/lyricsFit.test.ts`, `app/tests/lyricsComposite.test.ts`

**Interfaces:**
- Produces in `fit.ts`: `fitScale(o: { w: number; h: number; view: { w: number; h: number } }): number`, the scale that fits a block of `w` by `h` ems into the box on a frame whose visible size at the text plane is `view`: `min(BOX.w * view.w / w, BOX.h * view.h / h, BOX.em * view.h)` (the last term is the one-em cap; blocks with zero width or height use only the terms that apply; the result is finite and positive). `fitDistance` is removed.
- Produces in `composite.ts`: `drawTextLayer(ctx, canvas, width?, height?, opacity = 1)`: inside `save`/`restore` it multiplies the context's current `globalAlpha` by `opacity` (clamped 0..1) before the `drawImage`, so the caller's alpha (the Blank-marker fade) still applies.
- Produces in `text3d.ts`: `TextRenderer.draw` is replaced by `drawLine(rows: string[], intensity: number, t: number, transform: LineTransform, sway: number): void` (clears the canvas, shows only the text group and draws it; no rows clears and returns) and `drawExtras(intensity: number, t: number, preset visibility from the look): void` (clears and draws only the sparkles and streak). The camera sits at a fixed distance chosen so the visible height at the text plane is `REFERENCE_VIEW_H = 4`; each `drawLine` sets the text group's scale to `fitScale(block, view) * transform.scale`, its position to `(transform.x * view.w, transform.y * view.h, transform.z * view.h)`, its rotation to `sway * (the existing sway angles)` plus `(transform.rotX, transform.rotY, 0)`. The extras use the fixed `view` for `extrasLayout`. `prebuild`, `configure` and `dispose` are unchanged; the sway angles keep their formulas (`sin(t * 0.37 + 1) * 0.05`, `sin(t * 0.55) * 0.2`). `LineTransform` is imported from `motion.ts`.

- [ ] **Step 1: Failing tests:** `lyricsFit.test.ts` is rewritten for `fitScale`: a wide block is limited by `BOX.w`, a tall one by `BOX.h`, a short word by the em cap (one em is at most `BOX.em` of the view height), the result scales linearly with the view, zero and NaN inputs give a finite positive number. `lyricsComposite.test.ts` with a fake context: `drawTextLayer(ctx, canvas, 100, 50, 0.5)` calls `drawImage` with `globalAlpha` equal to the starting alpha times 0.5 and leaves `globalAlpha` as it was afterwards; opacity above 1 or below 0 is clamped; with starting alpha 0.4 and opacity 0.5 the draw alpha is 0.2; with no opacity argument the old behaviour (alpha unchanged).
- [ ] **Step 2:** Run those two files. Expected: FAIL.
- [ ] **Step 3:** Implement `fitScale`, `drawTextLayer`'s opacity and the renderer split. Keep one `rebuild` path for the geometry and the existing cache; the per-line scale replaces the camera distance. The extras' per-frame update moves into `drawExtras`.
- [ ] **Step 4:** Run the whole suite without the sweeps, `tsc`, `vite build`. The host still calls the old `draw`: update `layerHost.ts` minimally to call `drawLine` with `REST` and sway 1 for the one active line and `drawExtras` after it, so the build and the existing host tests stay green (Task 4 replaces this). Expected: PASS.
- [ ] **Step 5:** Commit `feat: fixed camera with per-line scale and one render pass per line`.

### Task 4: The host draws the visible lines

**Files:**
- Modify: `app/src/lyrics/layerHost.ts`, `app/tests/lyricsLayerHost.test.ts`

**Interfaces:**
- Consumes: `visibleLines`, `intensityTime`, `MotionSettings` (Task 1); `Project.lyrics.motion` (Task 2); `drawLine`, `drawExtras`, `drawTextLayer(..., opacity)` (Task 3); `intensityAt` (M4).
- Behaviour: each frame `visibleLines(p.lyrics.lines, t, p.lyrics.motion)` gives the lines and transforms; for each, oldest first: rows from `wrapRows`, intensity `intensityAt(intensityTime(line, t), base, ranges, markers)`, `renderer.drawLine(rows, intensity, t, transform, motion.sway)` and `drawTextLayer(ctx, renderer.canvas, w, h, transform.opacity)`; skip lines with no rows. Then, when at least one line was drawn, `renderer.drawExtras(intensityAt(t, ...), t)` and `drawTextLayer(ctx, renderer.canvas, w, h, maxOpacity)` where `maxOpacity` is the highest line opacity. The build-ahead plan (`upcomingLevels`) is unchanged; lines still visible while leaving keep their geometry in the cache. Reel projects, no lines and no renderer draw nothing, as before.

- [ ] **Step 1: Failing tests** (fake renderer exposing `drawLine`, `drawExtras`, `prebuild`, `configure`, `dispose`, and a fake context recording `globalAlpha` at each `drawImage`): with `motion` set to Instant, lead-in 0, overlap 0, sway 1, for many times across a project the set of lines drawn equals the set the old rule drew (`activeLine`), one `drawLine` per frame and the extras after it (Review Focus 1); with the default Dissolve and two touching lines, a time 0.25 s after the boundary draws both lines (the leaving one first), each composited with its own opacity (the draw alphas are the transforms' opacities multiplied by the caller's starting alpha) and then the extras with the larger of the two; each line gets the intensity of the lane at its own time clamped to its span (a leaving line over a range that ends at the boundary keeps the range's last value while the entering line starts at its own first value); sway is passed through (0 gives 0); a Blank-marker style starting alpha of 0.5 halves every composite; no rows (a blank-text line) skip that line only; a Reel project and a gap with Instant draw nothing and call neither `drawLine` nor `drawExtras`; `globalAlpha` after the frame equals the starting alpha; an edited motion setting takes effect on the next frame without a new renderer; four overlapping short lines draw only three.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsLayerHost.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the host change.
- [ ] **Step 4:** Run the whole suite without the sweeps, `tsc`, `vite build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: draw every visible line with its motion and a crossover`.

### Task 5: The Motion tab

**Files:**
- Create: `app/src/ui/panels/MotionPanel.tsx`
- Modify: `app/src/state/store.ts` (`TabId` gains `'motion'`), `app/src/ui/tabs.tsx`, `app/src/ui/Shell.tsx` (the tab shows for Lyrics projects like `textstyle`), `app/src/help/types.ts`, `app/src/help/content.ts`, `app/tests/helpContent.test.ts` (its hard-coded topic list)

**Interfaces:**
- Consumes: `TRANSITIONS`, `MOTION_IDS`, `MOTION_LABELS`, `EASINGS`, `DIRECTIONS`, `transitionIdFor` (Task 1); the actions of Task 2; `runLyricsEdit` and `runLyricsDrag` (M2/M3); `RailSlider`.
- Panel: a `Transition` select over `TRANSITIONS` plus a `Custom` option shown when `transitionIdFor(enter, exit)` is `'custom'`; a `Show advanced` toggle (local state, values kept when hidden) revealing `Enter` and `Exit` selects (all motions), `Duration`, `Overlap`, `Lead-in` (RailSliders 0 to 3 s in 0.1 steps, formatted as seconds), `Easing` select (labels Linear, Ease in, Ease out, Ease in and out), `Direction` select (Left, Right, Up, Down) and `Sway` (RailSlider 0 to 100%); a `Reset` button disabled while the motion equals the defaults. Selects use `runLyricsEdit` (one step per change), sliders `runLyricsDrag`. Tab label `Motion`, placed after `Text style`.
- Help: a `Motion tab` topic (plain ASCII) and `'motion'` in `HELP_TAB_IDS` after `'textstyle'`; update the hard-coded list in `helpContent.test.ts`.

- [ ] **Step 1: Failing test:** extend `helpContent.test.ts`'s expected topic list (the test fails until the topic and tab id exist); the Motion tab is shown for a Lyrics project and hidden for a Reel project (`Shell` tab filter) is covered by the existing pattern; no new pure logic beyond Task 2.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/helpContent.test.ts tests/helpAccuracy.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the panel, tab wiring and Help topic (no apostrophes inside single-quoted strings).
- [ ] **Step 4:** Run the whole suite without the sweeps, `tsc`, `vite build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: the Motion tab`.

### Task 6: Motion gallery, checklist and results

**Files:**
- Create: `app/src/dev/LyricsMotion.tsx`
- Modify: `app/src/App.tsx` (route `#lyrics-motion`), `Docs/manual-test-checklist.md`, `Docs/superpowers/specs/2026-11-25-lyrics-m5a-motion-design.md`

- [ ] **Step 1:** A dev page that, for the selected look and transition (selects) and a time slider (0 to 6 s) with Play, draws two sample lines (`"Hello world"` 0 to 3 s and `"Next line here"` 3 to 6 s) through the real `createLyricsLayer` onto a 2D canvas at 9:16 and 16:9 side by side, using a project object built in the page (kind lyrics, the two lines, the chosen look and motion). Reuse the gallery's renderer disposal pattern.
- [ ] **Step 2:** Checklist section `Lyrics M5a (motion)`: for each of the eleven motions on each of the four looks in both ratios, scrub the gallery through a crossover and check the entering and leaving lines move as the Help describes and nothing flickers; Direction changes the side for Move, Slide and Push; Easing changes the feel; Overlap starts the exit earlier and Lead-in starts the enter earlier; Sway 0 stops the wobble and 100% matches the old look; a Lyrics project from before M5a looks the same with Instant and different (a dissolve) with the new default; the crossover of two lines at different Intensity lane levels shows each at its own level; the sparkles stay still while lines move; seek into the middle of a transition in the real preview and export a frame at the same time and compare; a very short line does not pop; a Blank marker fades both lines; Reel unchanged. Append a `Results` section to the design doc with the test count and the calls made beyond the design.
- [ ] **Step 3:** Run the whole suite including the sweeps (`npx vitest run`, a few minutes), `tsc`, `vite build`. Commit `feat: motion gallery, checklist and results for Lyrics M5a`. Then stop: the gate (every motion on all four looks in both ratios, preview equals export) is the user's check using the gallery and the checklist.
