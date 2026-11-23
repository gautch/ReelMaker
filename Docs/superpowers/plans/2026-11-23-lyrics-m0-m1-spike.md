# Lyrics Mode M0 and M1 (release tag and integration spike) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tag a stable Reel Maker release (M0), then prove that a Three.js 3D text layer can be composited into Reel Maker's existing frame path and exported through `encodeClip` at both ratios at an acceptable speed (M1). Output: a measured go or no-go, not a feature.

**Architecture:** A throwaway-quality but isolated spike under `app/src/lyrics/` with its own page (`lyricspike.html`), following the existing `spike.html` pattern. Three.js draws one lyric line to its own `OffscreenCanvas` with a transparent clear; `renderFrame` is untouched except for an optional extra layer step; the spike calls the existing `encodeClip` through a `drawFrame` callback. No project schema, UI or `frameState` changes in this plan. Spec: `Docs/superpowers/specs/2026-11-23-lyrics-mode-design.md`. Prototype to port from: `Docs/lyrics-prototype/main.js` (Three.js r187; presets, shells, environment, gradients, fire shader).

**Tech Stack:** Vite 5, React, TypeScript (strict, noUnusedLocals), zustand, vitest 2 (test environment is `node`). New runtime dependencies, allowed for this plan only: `three` (r187 or the nearest installed release) and `opentype.js`.

## Global Constraints

- Work in `D:\ClaudeCoWork\MusicVideoTool 2\app`. Windows + Git Bash; source files use CRLF line endings (match the file you edit; new files CRLF).
- Node is v20.10: do not upgrade Vite, Vitest, TypeScript or the React plugin. Add only `three`, `@types/three` (dev) and `opentype.js`; nothing else.
- Reel behaviour must be unchanged: the existing tests and layout snapshots stay green and unchanged; `renderFrame` output with no lyric layer is byte-identical to today's; the spike page is a separate Vite input and is not linked from the app UI.
- Everything the spike draws is a pure function of time `t` (frame n at `t = n / fps`): no `Date.now`, no `performance.now` in drawing, no `Math.random` (use a seeded generator).
- Source files are ASCII only (use `\u` escapes). Verify with a python byte scan; `grep -P` does not work in this shell. Do not run `tsc -b`; use `npx tsc --noEmit`.
- Never copy, commit or upload anything from `Docs/Sample Tracks/`. The untracked `Docs/Josh-Update-Ideas.md` is the user's own file: never add or commit it.
- Commit messages end with the trailer line exactly: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Commit your own work; do not leave anything staged.
- The measured numbers in this plan are targets, not facts: record what you actually measure, with the GPU name from `adapter.info` or the WebGL debug renderer string, in the report.

---

### Task 0: M0, tag a stable Reel Maker release

**Files:** none changed (git only), unless the checklist finds a bug.

- [ ] **Step 1: Check the tree.** `git status` shows only the untracked `Docs/Josh-Update-Ideas.md` and the two new Lyrics docs (`specs/2026-11-23-lyrics-mode-design.md`, this plan) and `Docs/lyrics-prototype/`. If anything else is modified, stop and report.
- [ ] **Step 2: Run the gates.** `npx tsc --noEmit`, the full vitest suite, `npm run build`. All must pass; record the test count.
- [ ] **Step 3: Run the manual checklist** (`Docs/manual-test-checklist.md`) on a real song, both ratios, with a video background. Record anything that fails; do not start Task 1 with an open failure. (This step needs the user in a browser; if you cannot run it, say so and ask the user to confirm it was done.)
- [ ] **Step 4: Tag.** After the user confirms: `git tag -a reel-maker-v1.0 -m "Reel Maker before Lyrics mode"`. Do not push.
- [ ] **Step 5: Commit the Lyrics docs** `docs: Lyrics mode design, M0/M1 plan and prototype`, adding only the three paths named in Step 1.

---

### Task 1: Dependencies, spike page and a Three.js text layer on an OffscreenCanvas

**Files:**
- Create: `app/lyricspike.html`, `app/src/lyrics/spike/main.ts`, `app/src/lyrics/text3d.ts`, `app/src/lyrics/fonts.ts`, `app/src/lyrics/presets/gold.ts`
- Modify: `app/package.json` (dependencies), `app/vite.config.ts` (add `lyricspike: 'lyricspike.html'` to `rollupOptions.input`)
- Test: `app/tests/lyrics/presetBlend.test.ts`

Read first: `spike.html` and `src/spike/main.ts` (page pattern), `Docs/lyrics-prototype/main.js` (the `L(...)` layer helper, `PRESETS.gold`, `lerpObj`, `makeEnv`, the patched `MeshPhysicalMaterial`, geometry cache) and `ttfloader_local.js` (the stock `TTFLoader` imports opentype.js from a CDN and fails on restricted pages; use the local copy that imports `opentype.js` from npm).

- [ ] **Step 1: Write failing tests** for the pure parts only (vitest runs in `node`, so no WebGL): `blendPreset(gold, t)` returns exactly `simple` at 0 and `extreme` at 1, numbers and `#RRGGBB` colours interpolate linearly at 0.5, `quantizeIntensity(t)` snaps to 20 steps and clamps to 0..1, and the two parameter sets have identical shape (same keys at every depth). Run, expect FAIL.
- [ ] **Step 2: Implement** `presets/gold.ts` (port `PRESETS.gold` with its `simple` and `extreme` sets and colour roles) and `blendPreset`/`quantizeIntensity` as pure functions in `text3d.ts` (or a sibling `blend.ts`). Run, expect PASS.
- [ ] **Step 3: Implement the renderer** in `text3d.ts`: `createTextRenderer({ width, height })` creates its own `OffscreenCanvas`, a `WebGLRenderer` with `alpha: true`, `premultipliedAlpha: true`, `preserveDrawingBuffer: false`, `setClearColor(0x000000, 0)`, NeutralToneMapping, the studio environment (`makeEnv`), the stacked shell meshes, bloom (`UnrealBloomPass`, threshold 1.0) only when `fx.bloom > 0`, and returns `{ canvas, draw(text, intensity, t), dispose() }`. `draw` rebuilds geometry only when the text or the quantized intensity step changes (cache per step), updates colours, metalness, roughness and glow continuously, and renders one frame. Seeded randomness only; time comes from the argument. Load the font through `fonts.ts` (woff from the existing `@fontsource` packages through the local opentype loader; pick one chunky face already installed, or add one `@fontsource` face and say which).
- [ ] **Step 4: Build the page.** `lyricspike.html` shows a canvas, a text input (default "HOLD ON"), an intensity slider and a Run button. The live view calls `draw(text, intensity, t)` with a manual time slider (no `requestAnimationFrame` clock inside `draw`).
- [ ] **Step 5: Run `npx tsc --noEmit`, the full suite, `npm run build`. Browser check** at `http://127.0.0.1:5173/lyricspike.html`: Gold looks like the prototype at intensity 0 and 1 (compare with `Docs/lyrics-prototype` screenshots if present). If WebGL is unavailable in an `OffscreenCanvas` here, stop and report: that is a gate failure.
- [ ] **Step 6: Commit** `feat: lyrics spike page and Three.js text layer on an OffscreenCanvas`.

---

### Task 2: Composite the layer into the 2D frame without halos

**Files:**
- Modify: `app/src/renderer/renderFrame.ts` (optional extra layer parameter only), `app/src/lyrics/spike/main.ts`
- Create: `app/src/lyrics/composite.ts`
- Test: `app/tests/renderFrame.test.ts` (extend: no layer means identical output)

Read first: `renderer/renderFrame.ts` (draw order: fill `#0A0A0A`, background layers, darken, flash, layout commands) and `renderer/commands.ts`.

- [ ] **Step 1: Write a failing test.** `renderFrame(ctx, w, h, fs, layers, cmds)` with the new optional seventh argument omitted draws the same commands in the same order as today (use the existing recording-context pattern from the current tests). With a `lyricLayer: { draw(ctx): void }` it is called exactly once, after flash and before the layout commands. Run, expect FAIL.
- [ ] **Step 2: Implement.** Add `lyricLayer?: { draw(ctx: OffscreenCanvasRenderingContext2D, w: number, h: number): void }` as an optional last parameter; call it between the flash step and `executeCommands`. `composite.ts` provides `drawTextLayer(ctx, canvas)` using `ctx.drawImage(canvas, 0, 0)` with `globalCompositeOperation = 'source-over'`.
- [ ] **Step 3: Halo check.** In the spike page add a "Halo test": render the Gold Extreme line over (a) a white background and (b) a mid-grey background, read back pixels along the outer edge of the glyphs, and report the mean luminance of the edge ring. A dark fringe on white, or a bright fringe on grey, beyond 5 percent of the expected value counts as a halo. If a halo appears, try in order: `premultipliedAlpha` false on the WebGL context; un-premultiply before `drawImage`; render the 3D layer opaque on the keyed colour instead. Record which setting gave a clean edge.
- [ ] **Step 4: Run `npx tsc --noEmit`, the full suite (layout snapshots unchanged), `npm run build`.**
- [ ] **Step 5: Commit** `feat: optional lyric layer step in renderFrame`.

---

### Task 3: Export both ratios through encodeClip and measure

**Files:**
- Modify: `app/src/lyrics/spike/main.ts`
- No changes to `export/encode.ts` in this task; if a bitrate option proves necessary, report it instead.

Read first: `export/encode.ts` (`drawFrame(ctx, tSec, index)` is called once per frame in order and awaited; H.264 High at 12 Mbps, 16 Mbps at 60 fps; `fastStart: false` for the stream target), `export/exportProject.ts` (how `drawFrame` composes background, then `renderFrame`), `spike/main.ts`.

- [ ] **Step 1: Implement the exporter in the spike page.** A "Run export" button builds a 60 s synthetic song (reuse `syntheticAudio` from `spike/main.ts`), a list of eight lyric lines with times, and an intensity schedule that ramps 0 to 1 and back every 10 s. `drawFrame(ctx, tSec)` fills a flat background, then calls `renderFrame(..., lyricLayer)` where the layer calls `renderer.draw(lineAt(tSec), intensityAt(tSec), tSec)` and `drawTextLayer`. Choose ratio (1920x1080 or 1080x1920), fps (30 or 60) and background (`image`, `green #00FF00`, `black`) from controls. Create one renderer per ratio and `dispose()` it afterwards.
- [ ] **Step 2: Measure.** For each of 16:9 and 9:16 at 30 fps, run the 60 s export three times and record: total seconds, ratio to clip length, median and 95th percentile of time per frame split into (a) Three.js draw, (b) `drawImage`, (c) `VideoFrame` plus encode wait (use `performance.now()` around each in the spike page only, never inside code the export uses in production), and peak JS heap if available. Also run one 60 fps 16:9 pass. Repeat with intensity pinned at 0 and pinned at 1 to separate Simple from Extreme cost.
- [ ] **Step 3: Verify the files.** Open each MP4 in the browser and in a second player (VLC or similar): length equals 60 s, audio is in sync (the synthetic audio has a click every second; check the click matches the line change), the text edges are clean on all three backgrounds, and a frame at the same `t` rendered in the page matches the frame in the file (compare one decoded frame to a canvas render of the same `t`; allow encoder noise, but the layout and text colours must match).
- [ ] **Step 4: Determinism check.** Export the same 10 s twice; decode frames 0, 150 and 299 from each file and confirm they are identical to within encoder noise (mean absolute difference under 1 per channel). Any difference larger than that means something reads a clock or random source: find it.
- [ ] **Step 5: Green screen check.** Export 10 s on `#00FF00` with bloom reduced; open it in DaVinci Resolve or Premiere Pro (user's machine; if you cannot, ask the user to run the keyer test and report). Record whether a standard chroma key leaves a green fringe on the rims.
- [ ] **Step 6: WebM alpha probe.** Check `VideoEncoder.isConfigSupported({ codec: 'vp09.00.10.08', width: 1920, height: 1080, alpha: 'keep' })` and, if supported, encode 3 s with alpha from the transparent canvas through a `VideoFrame` created with `alpha: 'keep'`; report support and whether the four target editors accept the file. This is a probe only; do not build an export path.
- [ ] **Step 7: Commit** `test: lyrics export spike measurements`.

---

### Task 4: Report and gate decision

**Files:** Create `Docs/superpowers/specs/2026-11-23-lyrics-m1-spike-results.md` (same layout as the other spec files: Status, numbered sections, Deviations and decisions).

- [ ] **Step 1: Write the results.** A table of the measurements from Task 3 (GPU, resolution, fps, Simple and Extreme, seconds per frame split, ratio to clip length), the halo result and the setting that fixed it, the determinism result, the green screen result, the WebM alpha result, and the list of Reel Maker seams actually touched.
- [ ] **Step 2: Decide against the gate** (from the PRD): both files play and are in sync; no edge halos; full-song export no slower than about 2x the song length on the user's GPU (RX 6600 class), extrapolated from the 60 s runs (a 3.5 minute song at the measured ratio); two exports of the same input match. State PASS, or FAIL with the single measured cause. On FAIL, the options are, in order: a lower-resolution 3D layer upscaled, fewer shells or no bloom on most frames, geometry cache by intensity step already in place (check hit rate), or a headless render path. Do not start M2 on a FAIL.
- [ ] **Step 3: Update the PRD's milestone note** only if the result changes the plan; otherwise leave it alone. Do not edit the Claude doc from here; list what should change.
- [ ] **Step 4: Commit** `docs: Lyrics M1 spike results`.
