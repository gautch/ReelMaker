# Lyrics M4: the intensity lane

Status: draft for user review. Date: 2026-11-24. Builds on `2026-11-23-lyrics-mode-design.md` (section 4), the PRD milestone M4, `2026-11-24-lyrics-m3-style-design.md` (the style block and the geometry cache) and the extras pass (the looks now add sparkles, streaks and the flame as intensity grows).

## Intent

A lyric video should be calm most of the time and explode at the right moments. The user marks those moments on a new Intensity lane under the lyric lane: drag across a stretch of the song, give it a level and a fade in and out, and every lyric line in that stretch is drawn at that intensity. Intensity is chosen once per lyric line, when the line appears, and holds while the line shows. That keeps the preview smooth (no 3D rebuild in the middle of a line), and a fade across a verse becomes a build-up from line to line.

Gate (from the PRD): a full song with Extreme moments previews smoothly, and the same picture comes out of an export.

## Decisions made with the user

- Intensity is **per line**, read once when the line appears (not per word, not continuous).
- Set on a **lane of ranges with fades**. No per-line sliders: to give one word its own intensity, split the line (the Lyrics tab already splits at the cursor) and put a range over that line.
- The project's **Intensity slider** on the Text style tab stays, as the base level everything else rises from.
- The extras (sparkles, streak, flame) come with intensity automatically; they are already part of each look's Simple and Extreme values.

## Goals

- `Project.lyrics.intensity`: a list of ranges (start, end, level, fade in, fade out, curve) and a switch "Drive from drops".
- A pure function that gives the intensity of a line from the base level, the ranges and (optionally) the drop markers.
- An Intensity lane on the timeline for Lyrics projects: draw a range, move it, resize it, select it and edit level, fades and curve in a small inspector, delete it. All of it undoable, one drag one undo step.
- The preview and the export draw each line at its computed intensity, and the next line is built ahead at its own intensity (the M3 prebuild).
- The lyric blocks show their resulting intensity so a build-up can be seen across the song.

## Non-goals

- Per-line sliders or any per-line stored intensity.
- Per-word or continuous (within-line) intensity; the reaction dial and kick or beat reactions (they change many times a second and cannot work with one value per line).
- Marker kinds other than the drop range as a source.
- Motion and transitions (M5), and the separate additive layer (M6).

## Anti-goals

- No 3D geometry rebuild while a line is showing: playing never changes the intensity of the line on screen. (Editing a range while the line shows does change it at once; the 20 steps keep that to a rebuild per step crossed.)
- Reel projects and the Reel path are unchanged.
- No second undo system, no second save path.

## How intensity is worked out

1. **Curve of one range.** Inside `[start, end]` the value is `level * ramp`, and 0 outside. The ramp rises from 0 to 1 over the first `fadeIn` seconds of the range and falls from 1 to 0 over the last `fadeOut` seconds, shaped by the range's `curve`: `linear`, `ease-in` (slow start), `ease-out` (slow end), `s-curve` (smooth both ends) or `hard` (jumps straight to 1 and back, fades ignored). Fades never overlap: if `fadeIn + fadeOut` is longer than the range they are scaled down together.
2. **Intensity at a time.** `max(base, every range at that time, 1 if "Drive from drops" is on and a drop marker range covers it)`. Overlapping ranges simply take the highest.
3. **Intensity of a line.** The highest intensity found anywhere during the line's time on screen, `[line.start, line.end]`. A range raises a line to the highest value it reaches while the line is showing, which matches what you see when a range sits over the lyric blocks. (A range that only touches the first instant of a fade-in raises the line only a little: the curve decides.) The line's time on screen is half-open, `[line.start, line.end)`, as in `activeLine`: a range that ends exactly where a line starts does not raise it. Because the curve of a range only rises, stays, then falls, the peak over a line is found exactly from the line's two ends and the points where a range's plateau begins and ends; no sampling is needed.
4. The result is used as the intensity of that line: geometry uses the existing 20 steps (`quantizeIntensity`), colour, glow, sparkles and flame use the exact value, as today.

## Data

- `Project.lyrics.intensity: { ranges: IntensityRange[]; fromDrops: boolean }`, default `{ ranges: [], fromDrops: false }`.
- `IntensityRange: { id: string; start: number; end: number; level: number; fadeIn: number; fadeOut: number; curve: 'linear' | 'ease-in' | 'ease-out' | 's-curve' | 'hard' }`; `level` 0 to 1 (default 1); fades in seconds (default 0.5 each); default curve `s-curve`; ids `i1`, `i2` and so on, with the same unique-id handling as markers and lyric lines.
- The loader validates like the lyric lines: finite numbers, `end > start`, level clamped to 0..1, fades clamped to `>= 0` and scaled down to fit, curve via `oneOf`, at most 500 ranges, sorted by start, unique ids, anything else dropped. A missing block loads the default. No version bump.
- The existing `style.intensity` stays and is shown as "Base intensity".

## Timeline and UI

- A new **Intensity lane** under the Lyrics lane, shown only for Lyrics projects. A range is drawn as a block whose height follows its level, with slanted edges for the fades (a straight step for `hard`).
- Drag on empty lane to draw a new range (level 100%, default fades). Drag a block to move it, drag its edges to resize it. Clicking a block selects it. Edges snap to lyric line starts and ends when within a few pixels (hold Alt for free placement), because the natural thing to do is cover whole lines. One drag is one undo step.
- A small inspector row under the lane for the selected range: Level (slider 0 to 100%), Fade in and Fade out (seconds), Curve (select), Delete. Every edit is one undo step.
- A toolbar tick box "Drive from drops" (off by default), plus the hint text of the other lanes.
- The lane also draws the base level as a thin line across it, so a range below the base is seen to do nothing rather than look broken. The Lyrics lane blocks show the computed intensity of each line as a bar along the bottom of the block (taller is more intense).
- The Text style tab's slider is relabelled "Base intensity" and its help text says what the lane adds.
- Help topic, checklist section.

## Constraints

- The pure intensity maths lives in `app/src/lyrics/intensity.ts` (no DOM, node-tested); the lane's geometry and hit-testing in a pure module like `ui/timeline/lyricsLane.ts`.
- `layerHost.ts` uses the line's computed intensity both for drawing and for building the next line ahead; the project intensity is no longer read directly there.
- Preview and export share the same function, so they match.
- Existing tests, Reel snapshots and the M1 to M3 wedge sweeps keep passing.

## Tests

Unit: one range's curve at its start, end, middle, inside each fade, for each curve, with `hard`, with fades longer than the range (scaled), and with level below 1; overlapping ranges take the highest; the base level is the floor; "Drive from drops" raises lines under a drop marker range and ignores other marker states and point markers, and is ignored when off; the intensity of a line: a range ending exactly at the line's start (touching) does not raise it, a range covering only the end of the line does, a fade across lines gives rising values, a line inside a plateau gets the level, an empty project gives the base for every line; results always lie in 0..1 and are finite for hostile inputs (NaN, negative, reversed ranges); loader (round trip, defaults, clamping, dropping bad ranges, the 500 cap, sorted and unique ids, prototype keys); actions (add, move, resize, set level, set fades, set curve, delete, toggle; each one undo step; no-ops return the same project); lane geometry (blocks and fade shapes for the visible window, hit testing for edges, body and gaps, snapping to line boundaries with and without Alt); the host draws and builds ahead at the line's computed intensity (with fake renderer), and a project with no ranges behaves exactly as before. Browser, by the user: draw a range over a chorus, see the lines in it get more intense, a fade gives a build-up, the sparkles and flame follow, undo each change, the preview plays smoothly through the line changes, and an export matches the preview.

## Calls made by the designer

1. A line takes the peak of the curve over its whole time on screen (not its value at its start).
2. Overlapping ranges take the highest; the base level is the floor.
3. The marker source is a tick box, off by default (detected drops may not match the lyrics), and only `drop` ranges drive it, at level 100%; breakdown and the other states do not.
4. Range edges snap to lyric line boundaries by default; Alt places freely.
5. One curve per range for both fades; default fades 0.5 s, default curve s-curve, default level 100%.
6. At most 500 ranges.
7. The lane shows each line's resulting intensity on the lyric blocks.

8. The base is a floor: a range cannot lower intensity below the base slider. For a calm verse and a hot chorus, set the base low and put ranges over the loud parts. A range's level still matters (a 50% range over a base of 0 gives a medium moment).
9. Drop markers reach the function as the project's whole marker list, filtered inside it; a drop is a hard plateau of 1 over its start and end (its own ramps and minimum lengths are ignored).
10. Drawing a range on the lane follows the marker lane's rules: a drag shorter than a few pixels only deselects, a longer one creates a range at least a quarter beat long (0.15 s without a tempo), copying `markerLane.ts`.
11. A drag or an inspector edit is one undo step through the same gesture-key pattern as `MarkersLane.tsx` and `LyricsTrack.tsx`.
12. A range edited during playback changes the line on screen straight away; the host memoises each line's intensity per project version so it does no work per frame.

## Left to the builder

File layout, how the lane draws its fades, the inspector's exact layout, colours (use the theme tokens of the other lanes), the snap distance, the exact scaling rule for fades longer than the range (any rule that keeps both non-negative and their sum within the length), and how the host looks up the line's intensity cheaply every frame (memoise per line and project version).

## Open items carried on

The additive layer and bloom over bright backgrounds (M6); motion between lines and the text sway (M5); the extras pass minors; the M3 and M2 deferred minors.

## Results (filled in by the builder)

Built on branch `lyrics-m4` (from `lyrics-extras`). `tsc` and `vite build` are clean and the suite passes (the count is in the final message). Calls beyond the design, all in the ledger: a `setRangeSpan` edit (drawing a range by dragging left or right sets both ends at once); the host memoises a line's intensity in a map keyed by line id because it looks up two lines every frame; the new lane and the Lyrics lane get fixed heights that match their canvases (the clipped Lyrics lane from M2 is fixed too) and the timeline height counts both lanes and the control row; the lane's control row holds the Drive from drops box and, for a selected range, Level, Fade in, Fade out, Curve and Delete. Not done: a look in a browser (the Chrome extension was not connected earlier), so drawing, dragging, snapping and the inspector are for the user's check with the checklist.
