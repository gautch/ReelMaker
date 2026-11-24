# Lyrics continuous intensity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or subagent-driven-development) to implement this plan task by task.

**Goal:** A lyric line is drawn at the intensity of the Intensity lane at each moment (so fades and curves ease inside a line), with the geometry for the levels it will pass through built ahead.

**Spec:** `Docs/superpowers/specs/2026-11-24-lyrics-continuous-intensity-design.md`. Branch: `lyrics-m4`. Run from `app/`: `npx tsc --noEmit && npx vitest run --exclude "**/fontsWedges.test.ts" && npx vite build`.

## Global Constraints
- `SHAPE_STEPS = 10` (replaces the 20 steps of `INTENSITY_STEPS`); geometry cache holds 16 entries; build-ahead window 4 s, at most one level per frame.
- The value drawn is `intensityAt(t, base, ranges, markers)`; `lineIntensity` is unchanged and still drives the lyric-block bars.
- Reel and steady lines behave as before.

## Review Focus
1. A line starting inside a fade-in is drawn at rising values frame by frame, not at its peak (Task 2).
2. Build-ahead asks for exactly the levels a line will pass through, in order of need, never twice, one per frame, nothing for Reel or lines no range touches (Task 2).
3. The cache cap holds and never evicts what is on screen (existing GeoCache tests plus Task 1).

### Task 1: Ten shape steps and a larger cache
**Files:** `app/src/lyrics/blend.ts`, `app/src/lyrics/text3d.ts`, `app/tests/lyrics/presetBlend.test.ts`.
- [ ] Failing test: `quantizeIntensity` snaps to tenths (`0.52` gives 0.5, `0.56` gives 0.6, `0.5` stays, clamps below 0 and above 1); export `SHAPE_STEPS = 10`.
- [ ] Set `INTENSITY_STEPS` to 10 (keep the name used by `quantizeIntensity`, add `SHAPE_STEPS` as the exported constant) and `MIN_CACHED = 16` in `text3d.ts`. Run the suite (blend endpoint tests must still pass). Commit.

### Task 2: Draw at the live intensity and build ahead
**Files:** `app/src/lyrics/intensity.ts`, `app/src/lyrics/layerHost.ts`, `app/tests/lyricsIntensity.test.ts`, `app/tests/lyricsLayerHost.test.ts`.
**Interfaces:** `upcomingLevels(lines, from: number, ahead: number, base, data, markers): { line: LyricLine; level: number }[]` in `intensity.ts`: for each line overlapping `[from, from + ahead)` in start order, the distinct shape levels (`quantizeIntensity` of `intensityAt`) the line passes through inside that window (sampled every 0.1 s plus the window ends), each pair listed once, in order of first need.
- [ ] Failing tests (pure): a line on a plateau gives one level; a fade across a line gives the rising levels in order, each once; two lines give their levels line by line; a window that ends before a range starts gives only the base level; a line outside the window is skipped; hostile ranges give finite levels in 0..1.
- [ ] Failing host tests (fake renderer): drawing at times 0, 1, 2, 3 inside a linear fade-in over a long line calls `renderer.draw` with rising values equal to `intensityAt` at those times (not the peak); a line wholly inside a plateau draws the level; a steady line draws the base every frame; an edited range changes the next frame; build-ahead calls `renderer.prebuild(rows, level)` for the levels `upcomingLevels` lists, only for lines within 4 s, at most one call per drawn frame, never the same (line, look, level) twice, again after a look change, and not for a Reel project or a line no range touches beyond its single level.
- [ ] Implement: remove the per-line memo, `activeLineIntensity` and `deps.lineIntensity` from `layerHost.ts` (the existing memo test is replaced by the live-value tests); `draw` uses `intensityAt`; `PREBUILD_AHEAD = 4`; keep the plan list per half-second bucket and project data identity so it is not recomputed every frame. Run suite, `tsc`, `vite build`. Commit.

### Task 3: Docs
**Files:** `Docs/manual-test-checklist.md`, `app/src/help/content.ts`, `Docs/superpowers/specs/2026-11-24-lyrics-continuous-intensity-design.md`.
- [ ] Checklist: a range with a 2 s fade-in over a long line eases in (colour, sparkles and shape); a 10 s fade across several lines builds up; stutter only on step crossings and after an edit or seek; export frame equals preview frame at the same time. Help: the Intensity lane text says the look follows the lane's curve while a line is showing. Results section in the design doc. Run the full suite with sweeps, `vite build`. Commit.
