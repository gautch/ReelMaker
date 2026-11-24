# Lyrics intensity: easing inside a line

Status: draft for user review. Date: 2026-11-24. A follow-up to `2026-11-24-lyrics-m4-intensity-design.md`, which fixed intensity once per line. Testing M4 in the browser showed what that means: with a 0.5 s fade-in and lines several seconds long, a line inside a range is at full intensity the moment it appears, so the easing curve looks like an on/off switch.

## Intent

The fades and curves on the Intensity lane should be seen. While a lyric line is on screen its intensity follows the lane's curve over time: a line that starts in a fade-in eases up through it, one that ends in a fade-out eases down. Shape (depth and bevel), colour, glow, sparkles, streak and flame all follow, so the whole look eases, as the user asked ("option 3").

## Decision made with the user

- Intensity is **continuous in time** inside a line (the earlier per-line choice is replaced). The user chose this knowing that the 3D shape has to be rebuilt as intensity changes, which can make the preview stutter; export is exact and unaffected by the stutter.

## Goals

- The host draws each frame at `intensityAt(t)` (the base level, ranges and drops at that moment), not at the peak over the line.
- Preview and export still draw the same frame for the same time (the value is a pure function of time).
- Keep the preview as smooth as possible: shape levels are coarse and the geometry for the levels a line will pass through is built ahead, one level per frame, before the line needs them.
- Lines that never change intensity (no range touches them) behave and cost exactly as before.

## Non-goals

- A worker that builds geometry off the main thread (the real fix for preview stutter; a later step if the stutter is unacceptable).
- Changes to ranges, the lane, the data or the loader. The peak-over-the-line value (`lineIntensity`) stays: it still drives the bar on each lyric block.
- Per-word intensity, reaction dials.

## Anti-goals

- No changes to the Reel path or to how a line with a steady intensity is drawn.
- No unbounded memory: the geometry cache has a fixed cap.

## How it works

- **Value.** `draw` asks `intensityAt(t, base, ranges, markers)` every frame, and passes it to the renderer. Colour, glow, sparkles, streak and flame use the exact value as today.
- **Shape steps.** The shape is built for the nearest of 10 levels (`SHAPE_STEPS = 10`: 0, 0.1 ... 1). A static line therefore snaps to the nearest tenth (it was a twentieth), which is not visible; an easing line rebuilds its shape at most nine times over a full 0 to 1 fade.
- **Building ahead.** For a line starting within `PREBUILD_AHEAD` (raised from 1 s to 4 s), the host works out which shape levels the line will pass through (it samples the intensity over the line's time on screen every 0.1 s) and asks the renderer to build the missing ones, at most one per frame, nearest-needed first, so the build happens while the previous line is showing and not at the moment a level is first needed. Levels already cached are skipped. A line that is already on screen and needs a level that is not ready builds it on demand (the unavoidable hitch).
- **Cache.** The geometry cache holds up to 16 entries (it held 4) so a line's levels fit; entries in use are never evicted, the oldest go first. This raises memory use for easing lines only.
- **Export** builds on demand with no budget, exactly, frame by frame.

## Constraints

- `lineIntensity` and the lane bars are unchanged. The host's memo of a line's peak is removed (the value now changes with time); `intensityAt` is cheap (at most 500 ranges per frame).
- All wedge and font sweeps, Reel snapshots and existing tests keep passing; tests that expected the peak value to be drawn are changed to expect the value at the drawn time.

## Tests

Unit (node, fake renderer): a line starting inside a fade-in is drawn at the value of the curve at each time (rising frame by frame), not at its peak; a line wholly inside a plateau is drawn at the level; a steady line (no ranges) is drawn at the base every frame; the drops source follows time; an edit during playback changes the next frame; the shape level is the nearest tenth of the live value; building ahead asks for exactly the levels the line will pass through, starts 4 s before the line, builds at most one level per frame and nothing twice, and does nothing for Reel projects or when no range touches the line; the cache cap holds 16 and never evicts what is on screen. Browser, by the user: a range with a fade-in over a long line eases in (the colour and sparkles and the shape), a long fade across several lines builds up, playback stutters rarely and only on step crossings, and an export frame matches the preview frame at the same time.

## Calls made by the designer

1. Ten shape levels while easing (and for all lines), rather than twenty.
2. Build ahead from 4 s before a line, one level per frame; a worker is left for later if the preview still stutters.
3. A cache of 16 geometry entries.

## Known limit

The preview can still stutter when a line needs a shape level that was not built ahead, for example right after you edit a range or seek into the middle of a fade. A worker would remove it.

## Results (filled in by the builder)

Built on branch `lyrics-m4`. `tsc`, `vite build` and the suite pass (the count is in the final message). The geometry now has ten levels instead of twenty and the cache holds 16 entries. The host draws at the live intensity and builds the levels of the coming four seconds ahead, one per frame, for the line on screen as well as the next ones (the design said "a line starting within 4 s"; including the current line is what lets a fade inside it be ready). The lyric-block bars still show each line's peak. Not done: any look in a browser, and the stutter is unmeasured; the checklist asks the user to note how often it happens.
