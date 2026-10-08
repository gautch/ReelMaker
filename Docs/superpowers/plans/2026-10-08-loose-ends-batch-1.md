# Loose Ends Batch 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix four loose ends from the earlier phases: energy curves that lead the drum hits, text swap counting from the song instead of the clip, waveform response that only changes height, and the video-background seek cost; plus a new Text nudge dial.

**Architecture:** Small, independent changes in existing modules (`analysis/energy.ts`, `analysis/level.ts`, `reaction/evaluate.ts`, `renderer/waveform.ts` and the layouts, `media/sources.ts`), plus one new dial that threads through the model, loader enums, frame state, layouts and the Direct tab. Spec: `Docs/superpowers/specs/2026-10-08-loose-ends-batch-1-design.md`.

**Tech Stack:** Vite 5, React, TypeScript (strict, noUnusedLocals), zustand, vitest 2 (test environment is `node`).

## Global Constraints

- Work in `D:\ClaudeCoWork\MusicVideoTool 2\app`. Windows + Git Bash; source files use CRLF line endings (match the file you edit; new files CRLF).
- Node is v20.10: do not upgrade Vite, Vitest, TypeScript or the React plugin. No new dependencies.
- Behaviour with no reaction mappings, no stems and image backgrounds must be unchanged: the existing 781 tests and layout snapshots stay green and unchanged (new optional parameters have defaults that reproduce today's behaviour).
- Preview and export stay frame-identical: everything is a pure function of `(project, analysis, t)`; export output for unchanged inputs must not change.
- Project files are untrusted input: the new dial id goes through the loader enums with the compile-time exhaustiveness guards in `project/enums.ts`.
- Source files are ASCII only (use `\u` escapes in JSX text). Verify with a python byte scan; `grep -P` does not work in this shell. Do not run `tsc -b`; use `npx tsc --noEmit`.
- Never copy, commit or upload anything from `Docs/Sample Tracks/`. The untracked `Docs/Josh-Update-Ideas.md` is the user's own file: never add or commit it.
- Commit messages end with the trailer line exactly: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Commit your own work; do not leave anything staged.

---

### Task 1: Energy and level curves line up with the drum hits

**Files:**
- Modify: `app/src/analysis/energy.ts`, `app/src/analysis/level.ts`
- Test: `app/tests/analysis/energy.test.ts` (extend), `app/tests/stems.test.ts` (extend if the level convention changes)

Spec section 1. Read `energy.ts`, `level.ts`, `analysis/dsp/spectrum.ts` (`onsetTime`, `ONSET_DELAY_SAMPLES`, `FRAME`, `HOP`), `reaction/signals.ts` (`curveAt`) and the existing energy tests first.

- [ ] **Step 1: Write a failing measurement test.** Using `tests/helpers/synth.ts` (`drumPattern`, 120 BPM, offset 0, snare and hat on): compute the spectrum and the hits (`pickHits`), build the energy (`buildEnergy`) and for each of the first 20 detected kicks find the time of the maximum of `energy.low` within +/-150 ms of the kick (convert indices with `t = t0 + i / rate`). Assert the median offset (peak time minus kick time) is within +/-0.02 s. Run it against the current code first and record the measured median in your report (the review measured about -0.04 to -0.05 s). Add the equivalent assertion for `buildLevel` on a synthetic loud-quiet-loud tone: the level rise happens within 0.03 s of the true step time.
- [ ] **Step 2: Run it, expect FAIL** (median about -0.04).
- [ ] **Step 3: Implement.** In `buildEnergy` replace the centred moving average by a trailing (causal) one of about 80 ms (`before = win - 1`, `after = 0`; keep the prefix-sum implementation) and set `t0` to the onset convention (`ONSET_DELAY_SAMPLES / sampleRate`, so energy index i is on the same time axis as `onsetTime(spec, i)`). Apply the same trailing smoothing to `buildLevel` (its `t0` convention: the time at the END of the 50 ms window, `window / sampleRate`, so a level rise is not early). Keep everything else (percentile normalisation, flat guard, determinism). Update the existing tests that pinned the old `t0` values to the new conventions (document each change in your report), but do not weaken any assertion about ranges or determinism.
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, the full suite, `npm run build`.** If the sample tracks exist and `npm run analyze:samples` still runs, run it and confirm hit metrics did not change (they do not depend on energy).
- [ ] **Step 5: Commit** `fix: energy and level curves use trailing smoothing on the onset time axis`.

---

### Task 2: Text swap counts from the clip start

**Files:**
- Modify: `app/src/reaction/evaluate.ts`, `app/src/engine/frameState.ts`
- Test: `app/tests/reactionEvaluate.test.ts` (extend)

Spec section 2. Read `evaluate.ts` (`swapCount`, `reactionAt`) and `frameState.ts`.

- [ ] **Step 1: Write failing tests.** `reactionAt(reaction, analysis, tempo, alternateCount, t, clipStart = 0)`: with 120 BPM (bar 2 s) and `clipStart = 3` (a clip that starts mid-song), `textSwap: 'bar'`, 2 alternates: at `t = 3.0` and `t = 4.9` the index is 0 (title), at `t = 5.0` it is 1, at `t = 7.0` it is 2, at `t = 9.0` it wraps to 0; `'2bars'` steps every 4 s from the clip start; `'kick'` counts only kicks at or after `clipStart` (kick hits before the clip start are ignored; the 0.4 s minimum gap rule still applies); with `clipStart` omitted the existing assertions give exactly the old results. The clip start used by callers is the bar-snapped window start, but `reactionAt` itself just counts from the number it is given.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** `swapCount` takes `clipStart`: bars = `max(0, floor((t - clipStart) / barLength(bpm)))` (the clip start is bar-snapped when a tempo exists; without a tempo `'bar'`/`'2bars'` stay inactive as today); kick counting starts at hits with `h.t >= clipStart`. `frameState` passes `w.start` (the clip window start) as the new argument. Nothing else changes.
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, the full suite, `npm run build`.**
- [ ] **Step 5: Commit** `fix: text swap counts bars and kicks from the clip start`.

---

### Task 3: Waveform response changes thickness too

**Files:**
- Modify: `app/src/renderer/waveform.ts`, `app/src/layouts/types.ts`, `app/src/renderer/scene.ts`, every layout that calls `waveformCmds` (`captionBox`, `editorial`, `headline`, `letterbox`, `minimal`, `poster`, `specSheet`, `vinyl`, `waveformCard`)
- Test: `app/tests/waveform.test.ts` (extend), `app/tests/reactionFrame.test.ts` or `app/tests/layouts.test.ts` (extend)

Spec section 3. Read `waveform.ts` fully (styles: bars, mirror, oscilloscope, dots, radial), `layouts/types.ts`, `scene.ts`, the layouts' `waveformCmds` calls.

- [ ] **Step 1: Write failing tests.** `waveformCmds(style, box, columns, progress, colors, thickness = 1)`: for each style with `thickness 2` versus `1`: bars/mirror rect width is larger (but never exceeds the slot pitch so neighbours do not overlap: clamp `barW <= pitch * 0.95`), oscilloscope path `lineWidth` is larger, dots circle radius is larger (clamped to `sp * 0.48`), radial line width is larger (clamped to the arc pitch); with `thickness 1` (and with the argument omitted) the output is deep-equal to today's output for every style; all produced coordinates stay inside the box for thickness 2 (allow the half line width). In `scene.test`/frame tests: `buildLayoutCommands` passes `thickness = 1 + (waveGain - 1) * 0.5` (gain 2 gives 1.5, gain 1 gives 1) into the layout input, and with gain 1 the commands equal today's.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** Add `thickness?: number` (default 1) to `waveformCmds` and to `LayoutInput.waveform`; compute widths/radii with it as in the tests; every layout passes `i.waveform.thickness` as the last argument; `scene.ts` computes `thickness` from `fs.waveGain` and passes it in the waveform input. Layout snapshots must stay unchanged (thickness 1).
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, the full suite, `npm run build`.**
- [ ] **Step 5: Commit** `feat: waveform response also changes bar and line thickness`.

---

### Task 4: Text nudge dial

**Files:**
- Modify: `app/src/model/types.ts` (`DialId`), `app/src/project/enums.ts` and `load.ts` (dial lists and guards), `app/src/reaction/evaluate.ts` (`DIAL_SCALE`, `DIAL_LIMIT`, `ZERO_MODULATION`, sums), `app/src/engine/frameState.ts`, `app/src/renderer/scene.ts`, `app/src/layouts/types.ts` and the layouts (and `layouts/helpers.ts` if the shared positioning helper is the right place), `app/src/ui/panels/direct/labels.ts`, `DialCard.tsx`/`DirectPanel.tsx` (meter and card), presets unchanged
- Test: `app/tests/reactionEvaluate.test.ts`, `app/tests/reactionFrame.test.ts`, `app/tests/layouts.test.ts`, `app/tests/directLabels.test.ts`, `app/tests/projectLoad.test.ts` (extend each)

Spec section 4. Read `evaluate.ts`, `frameState.ts`, `scene.ts`, `layouts/helpers.ts` (`positionY`, `shiftCmds`, `unit`), every layout's use of `positionY`/`shiftCmds`, `ui/panels/direct/*`, `project/enums.ts` (exhaustiveness guards) and `load.ts` (how mapping `dial` is validated).

- [ ] **Step 1: Write failing tests.** Model/loader: a mapping with `dial: 'textNudge'` survives `sanitizeProject`; the exhaustiveness guard list includes it (the compile-time check fails if it is missing). Engine: `DIAL_SCALE.textNudge === 0.03`, `DIAL_LIMIT.textNudge === 0.05`; a kick-driven `textNudge` mapping gives a positive delta on a kick frame and a smaller one 0.3 s later; `ZERO_MODULATION` includes the key (0); `frameState(...).textNudge` is the clamped fraction (0 with no analysis). Layouts: for every layout, rendering with `nudge = 0.04` produces the layout's text commands with a smaller `y` than with `nudge = 0` by about `0.04 * height` (assert on the first `text` command: `y0 - y1` within 1 px of `0.04 * height`), the waveform commands (identify them by rendering with `waveform.style 'none'` vs `'bars'` or by comparing a layout that has only the text block) are unchanged, and with `nudge = 0` the output equals today's (layout snapshots unchanged). UI: `DIALS` gains `{ id: 'textNudge', label: 'Text nudge' }` last; the labels test expects the new order (`darken, flash, zoom, textScale, waveGain, textNudge`).
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** Add `'textNudge'` to `DialId` and everywhere the exhaustiveness guards and records require; `FrameState.textNudge` (fraction, clamped 0..`DIAL_LIMIT.textNudge`); `LayoutInput.nudge` (fraction, default 0) set by `scene.ts`; each layout lifts the block it positions by `nudge * height` (the elements that move together with the text block, for example the bracket frame in Spec Sheet or the box in Caption Box, move with it; the waveform stays where it is only if the layout draws it independently of the text block, otherwise it moves with the block: choose per layout what looks coherent and say what you chose in the report; Letterbox, which ignores Position, nudges its bar text only or does nothing: say which). Add the Direct tab card (meter works through the existing per-dial machinery: check `DirectPanel`'s meter normalisation uses `DIAL_SCALE`).
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, the full suite, `npm run build`. Browser check** (dev server at `http://127.0.0.1:5173/`; if blank or down: stop the process on port 5173, delete `app/node_modules/.vite`, run `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` in the background from `D:\ClaudeCoWork\MusicVideoTool 2\app` and wait about 10 s; use the Browser tools `mcp__Claude_Browser__*`; take screenshots to wake a hidden pane): load a synthetic 60 s 140 BPM WAV (generate in page JS and set on the file input via `DataTransfer` + `change`), open Direct, confirm the sixth card "Text nudge", map Kick to it with Amount 1, play or seek to a kick and confirm the text block sits higher at the kick than between kicks (compare the preview canvas text position via screenshots or `getImageData` rows). No debugging hooks left in the code.
- [ ] **Step 5: Commit** `feat: Text nudge dial`.

---

### Task 5: Skip redundant video seeks in export

**Files:**
- Modify: `app/src/media/mediaTypes.ts`, `app/src/media/import.ts`, `app/src/media/sources.ts`
- Test: `app/tests/mediaSeek.test.ts` (extend), `app/tests/mediaImport.test.ts` or a new `app/tests/sourceFps.test.ts`

Spec section 5. Read `media/import.ts` (`importFiles`, `loadVideo`), `media/sources.ts` (`VideoSource`, `frameAt`, `seekTo`, `syncPreview`, `prefetchBackground`, `dispose`, `mediaTimeFor`), `tests/mediaSeek.test.ts`, `src/export/exportProject.ts` (how `exportLayers` is used). The earlier review warned that `requestVideoFrameCallback` does not fire in hidden tabs and may not fire for detached elements: the measurement must therefore be best effort with a timeout and must return `null` rather than hang.

- [ ] **Step 1: Write failing tests.** (a) A pure helper `sourceFpsFromMediaTimes(times: number[]): number | null`: from at least 3 consecutive presented media times take the median positive delta and return `round(1 / delta)` clamped to 1..240 when the deltas are consistent (all within 20 % of the median), otherwise `null`; fewer than 3 times or non-increasing times give `null`. (b) `VideoSource.frameAt` with a fake element (the style used by `tests/mediaSeek.test.ts`): `sourceFps = 30`: asking for frames at 60 fps (`t = i / 60`) results in about half as many `currentTime` assignments as frames (exactly one per new source frame index `floor(t * 30 + 1e-6)`), at 30 fps one per frame, `sourceFps = null` one per frame (today's behaviour), a backwards time always seeks, a seek in between by `syncPreview` or `prefetchBackground` (the preview path) forces a re-seek on the next `frameAt`, an element that is `seeking` or has `readyState < 2` is never skipped, and `dispose()` clears the memory. (c) `importFiles` for a video stores `sourceFps` on the item (use the existing stubs; `null` when the stub cannot measure) and images have none.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** `MediaItem.sourceFps?: number | null`. In `import.ts` after the video loads (`loadVideo`), if the page is visible (`document.visibilityState === 'visible'`) and `HTMLVideoElement.prototype.requestVideoFrameCallback` exists, play the muted video briefly from a few tenths of a second in, collect up to 6 presented `mediaTime`s through `requestVideoFrameCallback` with a 1.5 s overall timeout, pause, return `sourceFpsFromMediaTimes(times)`; any error or timeout gives `null`; the import result must not be delayed by more than about 1.5 s per video and must restore the element state. In `VideoSource`, keep `lastIdx: [number | null, number | null]` per slot: in `frameAt`, for each layer compute the media time as today; when `item.sourceFps` is a positive number compute `idx = Math.floor(mediaTime * sourceFps + 1e-6)`; skip `seekTo` when `idx === lastIdx[slot]` and `!el.seeking` and `el.readyState >= 2`, otherwise seek and set `lastIdx[slot] = idx`; reset both entries to `null` in `dispose()`, in `syncPreview` and in `prefetchBackground` (any preview-side movement of the element) and whenever `s.item` is replaced by a different item object with a different file. Export output for `sourceFps = null` must be identical to today's. Do not touch `exportLayers`' public signature.
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, the full suite, `npm run build`. Browser check:** use `soak.html` or the real app with a generated 30 fps WebM (MediaRecorder driven by `setInterval`; set the Out point if the importer reports Infinity); export (or the soak page) at 60 fps with a video background and confirm from the soak page's per-frame timings (or a counter you add temporarily and remove) that seeks dropped to about half and the export still looks right (the moving square advances smoothly). Report the before/after ms per frame if you can measure it. No debugging hooks left in the code.
- [ ] **Step 5: Commit** `feat: skip redundant video seeks when the export frame is inside the shown source frame`.

---

### Task 6: Docs and final verification

**Files:**
- Modify: `Docs/superpowers/specs/2026-10-08-loose-ends-batch-1-design.md`, `Docs/manual-test-checklist.md`

- [ ] **Step 1: Add a "Deviations and measurements" section to the spec** (ASCII only, keep its line-ending style): the measured energy offset before and after (Task 1 report), the final `t0` conventions for energy and level, what each layout does for the nudge (Task 4 report), the measured seek reduction (Task 5 report), anything else the implementers changed. Follow-ups: the WebCodecs decode path if a real render is slow, per-layout nudge tuning, thickness limits per style.
- [ ] **Step 2: Add a "Loose ends batch 1" section to the manual checklist:** map Low energy to Zoom and confirm the punch lands with the kick (not before); a clip that starts mid-song begins on the title and swaps on the following bars; Waveform response now thickens the bars/line/dots as well as raising them; Text nudge: map Kick to it and see the text lift and settle; export a 60 fps clip over 30 fps footage with a video background and compare the render time with before (previous: about 2x slower than image backgrounds for sparse keyframes).
- [ ] **Step 3: Run** `npx tsc --noEmit`, `npx vitest run`, `npm run build` and the ASCII scan; report real counts. Commit `docs: loose ends batch 1 deviations and manual checklist`.
