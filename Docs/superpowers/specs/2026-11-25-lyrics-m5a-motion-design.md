# Lyrics M5a: line motion and transitions

Status: draft for user review. Date: 2026-11-25. Builds on `2026-11-23-lyrics-mode-design.md` (section 5), the PRD milestone M5, and the merged M1 to M4 work. M5 was split with the user: this is step 1, motion of a whole line. Step 2 (M5b) is motion of letters and words: Cascade, Assemble, Light sweep and stagger.

## Intent

Lyric lines should not blink on and off. In a Lyrics project the user picks how a line comes in and goes out from one Transition dropdown, and can open an Advanced section to set the exit separately and tune the timing. The text sway, a small constant wobble hard-coded since M1, becomes a setting.

Gate (from the PRD, for this step): every line-level motion works on all four looks in both ratios, with overlap, in preview and export, and a frame at a given time is identical in both.

## Goals

- One **Transition** dropdown: Instant, Dissolve, Move in, Move out, Push, Slide in, Slide out, Zoom through, Rise, Pop, Flip. Default **Dissolve**.
- An **Advanced** section: separate **Enter** and **Exit** motions (the same list), Duration, Easing, Direction, Overlap, Lead-in and Sway.
- Two lines on screen at once while one leaves and the next enters (the crossover), each at its own intensity from the Intensity lane.
- A motion's look is a pure function of time, so preview, export and a seek agree.
- A **Motion** tab for Lyrics projects, and a small dev gallery to scrub the transitions between two sample lines on each look.

## Non-goals

- Motion of letters or words, stagger by letter or word, Cascade, Assemble and Light sweep (M5b).
- Per-line overrides (one motion setting for the whole project), the reaction dial, new looks.
- Changes to the lanes, the LRC data or the intensity maths.

## Anti-goals

- No `Math.random`, wall clock or frame-count in any motion maths.
- Projects without any motion setting, and Reel projects, behave as before; a Lyrics project from before this milestone loads with the defaults.
- No unbounded growth in GPU resources: at most three lines are drawn at once.

## How motion works

- **Timing.** A line's **enter** runs from `start - leadIn` for `duration` seconds. Its **exit** runs from `end - overlap` for `duration` seconds (so by default it starts when the line ends, and with `overlap` above 0 it starts that much earlier). Between the two the line sits still (plus the sway). With touching lines (the usual LRC), the leaving line exits while the next one enters, which is the crossover. A line shows only while some part of its enter, hold or exit contains the time, so a line is on screen from `start - leadIn` to `end - overlap + duration`. If a line is too short for both, the enter and exit overlap in time and the transforms combine (the exit takes over).
- **A motion** is a pair of functions of progress `p` from 0 to 1 (after easing): `enter(p)` and `exit(p)`, each giving a transform: offset (x, y, z), scale, rotation about x and y, and opacity. Presets: *Instant* (no transform, no overlap needed), *Dissolve* (opacity), *Move in* and *Move out* (travel from or to an edge of the frame, no fade), *Slide in* and *Slide out* (the same with a fade), *Push* (the new line comes in from the Direction side while the old one leaves to the opposite side), *Zoom through* (enters from small and far, leaves growing past the camera while fading), *Rise* (floats up from below with a fade), *Pop* (scales up with a small overshoot), *Flip* (turns about the horizontal axis from edge-on). The Direction setting (left, right, up, down) picks the side for Move, Slide and Push; the others ignore it.
- **Dropdown semantics.** The Transition dropdown sets Enter and Exit together to one matching pair: choosing *Move in* sets Enter to Move in and Exit to Move out, *Slide in* to Slide in and Slide out, and so on (Instant, Dissolve, Push, Zoom through, Rise, Pop and Flip use the same motion for both). Advanced lets Enter and Exit be picked separately from the full list.
- **Easing** (one setting for both): linear, ease-in, ease-out, ease in and out (default), as in the intensity curves.
- **Sway** is a 0 to 100% amount of the existing wobble (default 100%, so nothing changes for existing projects); 0 stops it. It is applied above the line motion.
- **Rendering.** The renderer draws each visible line in its own pass on its own transform and the host composites every pass onto the frame with that line's opacity (canvas opacity, oldest line first, so the entering line is on top). No material is ever transparent, so the four layered shells cannot sort wrongly, and a fade fades everything of the line (bloom included) as one. The camera no longer moves to fit each line: it stays at a fixed distance and each line is scaled to fit the text box (the 84% by 50% rule), so a crossover never zooms either line and the sparkles and streak, which follow the camera view, stay still. The extras (sparkles, streak) are drawn in a pass of their own after the lines. Cost: one extra render pass per visible line (at most three) per frame; the geometry cache and the materials are shared.
- **Intensity.** Each line reads the lane at its own time, clamped to the span it is on screen: a leaving line holds the intensity of its last moment and an entering line starts at the intensity of its first, so a crossover shows the two at their own intensities and neither jumps to the other's. During its hold the line follows the lane as in M4. The extras follow the lane at the current time and are as opaque as the most visible line.
- **Instant and zero duration.** *Instant* has no enter or exit time at all: a line shows exactly from `start - leadIn` to `end - overlap`, which with the defaults is `[start, end)`, the old rule. A duration of 0 on any other motion behaves the same way. Lead-in and Overlap still move the show and hide times.
- **Short lines.** When a line is too short for its enter and exit to fit, the two combine without a pop: opacities and scales multiply, offsets and rotations add.
- **Three-line cap.** If more than three lines would be visible (large overlap or lead-in with short lines) the latest three by start time are drawn; the oldest disappears at once. This is rare and accepted.
- **Build ahead.** The existing look-ahead already builds geometry for lines in the next four seconds; the leaving line keeps its geometry until it is gone.

## Data

`Project.lyrics.motion`: `{ enter: MotionId; exit: MotionId; duration: number; easing: Easing; direction: 'left' | 'right' | 'up' | 'down'; overlap: number; leadIn: number; sway: number }`. Defaults: Dissolve for both, 0.5 s, ease in and out, left, 0 s, 0 s, sway 1. Limits: duration 0 to 3 s, overlap 0 to 3 s, lead-in 0 to 3 s, sway 0 to 1. The loader validates like the other lyrics blocks (unknown ids and easings fall back, numbers are clamped, a missing block loads the defaults, no version bump).

## UI

- A new tab **Motion** (Lyrics projects only, after Text style) with the Transition dropdown (it reads Custom when Advanced has set an Enter and Exit that are not a matching pair), a Show advanced toggle revealing Enter, Exit, Duration, Easing, Direction, Overlap, Lead-in and Sway (hiding it keeps the values), and a Reset button that restores the whole motion block. Every change is one undo step (sliders by drag), like the Text style tab.
- Help topic, checklist section.
- A dev page `#lyrics-motion` showing two sample lines per look with a time slider and Play, so each transition can be scrubbed.

## Constraints

- Pure motion maths in `app/src/lyrics/motion.ts` (no WebGL, node-tested); the renderer reads transforms from it. The host decides which lines are visible and passes each with its transform to the renderer.
- Preview and export use the same code path (the layer host), as now.
- Existing tests, Reel snapshots, the wedge sweeps and the M3 to M4 host tests keep passing; the host tests change where they assumed one line at a time.

## Tests

Unit: every preset's enter ends at the rest transform at `p = 1` and starts hidden or displaced at `p = 0` (Instant has no change), every exit does the opposite, all values finite for `p` outside 0..1 (clamped); the paired dropdown choices; direction flips the offsets; easing curves at 0, 0.5 and 1; the timing: the visible lines at a time for touching lines, lines with gaps, very short lines (enter and exit overlapping), lead-in and overlap values, at most three lines, none for a Reel project or an empty song; opacity is 0 to 1 and never negative; the loader (round trip, defaults, clamping, hostile data); the actions (each setter, no-ops return the same project, one undo step each); the host draws the right lines at the right transforms and intensities at several times across a crossover, and a project with the Instant motion and no lead-in draws exactly as before. Browser, by the user: each transition on each look in both ratios, the crossover of two lines at different intensities, sway at 0 and 100%, seeking into the middle of a transition, an export frame matching the preview frame.

## Calls made by the designer

1. Default Dissolve; the exit starts at the line's end and the enter at its start (lead-in and overlap move them earlier).
2. The Transition dropdown sets matching enter and exit; the separate pickers are in Advanced.
3. One motion setting for the project, no per-line override.
4. The camera is fixed and each line group is scaled to fit, instead of the camera moving per line.
5. Sway is a 0 to 100% amount with 100% as today.
6. At most three lines on screen at once.
7. Fades are done by compositing each line's pass with canvas opacity, not by making materials transparent (so there is no sorting artifact to check and no fallback).
8. A leaving line holds its last intensity, an entering line starts at its first (the lane is read clamped to the line's own span); the extras follow the lane at the current time.
9. Instant, and any duration of 0, have no transition time, so a project with Instant and no lead-in draws exactly as before.
10. Short lines combine enter and exit by multiplying opacity and scale and adding offsets and rotations; a fourth visible line drops the oldest at once.

## Left to the builder

File layout, the exact distances and overshoot curves of each preset (match the feel of the PRD's names; tune on the dev page), the opacity technique after the first-step check, how the three-line cap picks which lines to keep, and the exact Advanced layout.

## Open items carried on

Motion of letters and words and stagger (M5b); green screen, glow on black and the additive layer (M6); Help and FAQ polish and the flag removal (M7); the deferred minors of earlier milestones.

## Results (filled in by the builder)

Built on branch `lyrics-m5a`. `tsc`, `vite build` and the suite pass (the count is in the final message). Calls beyond the design, all in the ledger: Move in and Slide in only animate the way in and Move out and Slide out only the way out (the dropdown pairs them), so a one-way motion takes no time on its other side; the older host tests keep their old meaning through an Instant default in the test helper; the renderer's extras pass runs through the same bloom composer as before and only clears when a look has no sparkles or streak. The gallery is `#lyrics-motion`. Not done: anything in a browser (the Chrome extension was not connected), so the WebGL drawing of the per-line passes, the fixed-camera look, every transition on every look and the preview against export are for the user's check with the gallery and the checklist.

Changed after the first browser check (this replaces the pairing and travel described above): Move in, Slide in and Push looked the same, so Move in now pairs with an Instant exit (the old line just goes), and Slide in and Slide out are a short drift (0.2 of the frame) with a fade. Push is unchanged. The sparkles and streak are drawn before the lines, so they sit behind the words. Holding Alt while dragging on the Lyrics lane leaves a touching neighbour where it is, which opens a gap.
