# Phase 3c-1: Markers and undo/redo - design

Status: draft for user review. Date: 2026-10-08.

Phase 3 (Direction) sub-phases: 3a Reactivity (merged), 3b Cuts (merged), playback direction (merged), **3c-1 Markers and undo/redo (this spec)**, 3c-2 Section looks, 3d Editing detected hits. Phase 4 (save, long renders, stems) is already merged. The PRD sections this builds on: "Timeline and marker editor", "Section looks" and "Priority, lowest to highest".

The user's scope decisions: all three marker types (point, range, section) arrive in this phase; range markers use named states, not free-form dial editing; point markers use a fixed list of named actions; detected sections are copied into the project on demand; undo/redo covers every project edit. Section looks (what a section changes about the picture) are 3c-2; section markers here only give editable, labelled bands.

## Goals

- Place, move, resize, relabel and delete markers on a Markers lane under the existing timeline lanes, with beat snapping and keyboard shortcuts.
- Point markers fire one-shot effects (flash, cut, punch, next line, blank). Range markers hold a named state across a time range. Section markers label parts of the song.
- A "Marker" reaction source in the Direct tab and a "Markers" cut trigger.
- Undo and redo for every project edit.
- Preview and export stay identical: every effect is a pure function of (project, analysis, t).

## Non-goals

Free-form dial overrides in ranges, section looks and blending between them (3c-2), editing detected hits or tuning detection (3d), multi-select, copy and paste of markers, marker-driven playback direction, undoing audio, stem or media file operations.

## Data model

`Project.markers: Marker[]`, saved with the project file. Times are absolute song seconds, not clip-relative. A marker outside the current clip window does nothing and is drawn greyed out.

```ts
type PointAction = 'flash' | 'cut' | 'punch' | 'next-line' | 'blank';
type RangeState = 'breakdown' | 'drop' | 'blackout' | 'freeze' | 'spotlight'
  | 'fade-to-black' | 'fade-from-black' | 'fade-to-white' | 'fade-from-white' // fades added after user testing
  | 'hold-black' | 'hold-white'; // holds added after user testing
type Marker =
  | { id: string; kind: 'point'; t: number; action: PointAction }
  | { id: string; kind: 'range'; t: number; end: number; state: RangeState }
  | { id: string; kind: 'section'; t: number; label: string };
```

The list is kept sorted by `t` (ties by id). `model/markers.ts` holds the types, the enum arrays used by the loader's exhaustiveness guards, sorting, `snapToGrid(t, tempo)`, `addMarker`, `moveMarker`, `resizeRange`, `removeMarker`, and `markersAt(markers, t)`, which returns the active ranges and the point markers whose envelopes are still running.

Snapping: with a tempo, to the nearest beat (Alt held places freely); without one, markers are free. Markers closer than 1 ms to another marker of the same kind are merged on placement. A range is clamped to a minimum length of a quarter beat (0.15 s without a tempo). Changing the tempo never moves markers.

## Effects on the picture

All effects are computed in `reaction/markerEffects.ts` from `markersAt` and fed into `frameState`. They never read state outside (project, analysis, t).

Point markers (envelope from the marker time, `u` = seconds since the marker):
- `flash`: adds to the Flash dial, linear decay over 0.25 s from 0.6.
- `punch`: adds to Zoom, ease-out decay over 0.3 s from the Zoom limit.
- `blank`: `FrameState.blank` goes to 1 immediately, then fades to 0 over 0.3 s. The renderer multiplies text and waveform alpha by `1 - blank`.
- `next-line`: the text swap index increases by one for every `next-line` marker at or before `t` (and at or after the clip start), on top of the current text swap mode.
- `cut`: a hard cut at the marker time when Cuts is enabled (see Cuts below).

Range states: weight `w(t)` ramps 0 to 1 over a quarter beat after the start and 1 to 0 over a quarter beat before the end (0.15 s without a tempo), so there are no pops. Each state is a recipe applied to the base dials with that weight:

| State | Recipe |
| --- | --- |
| Breakdown | Darken +0.25, waveform gain x0.5, text size x0.9 |
| Drop | Darken -0.15, zoom +0.04, text size x1.1 |
| Blackout | Darken forced to 1 |
| Freeze | All reaction mappings and point envelopes off (only static dials remain) |
| Spotlight | Darken +0.2, text size x1.2, waveform gain x1.3 |
| Fade to black (added after user testing) | Final darken lerps to 1 by progress `p` |
| Fade from black (added after user testing) | Final darken lerps from 1 to the final darken by `p` (exactly 1 at the start) |
| Fade to white (added after user testing) | White overlay amount `p`, reaching pure white (1) at the end |
| Fade from white (added after user testing) | White overlay amount `1 - p` (exactly 1 at the start) |
| Hold black (added after user testing) | Final darken forced to 1 for the whole range, no edge ramp |
| Hold white (added after user testing) | White overlay 1 for the whole range, no edge ramp |

The four fades were added after user testing. They use progress `p = clamp((t - start) / (end - start), 0, 1)` across the whole range instead of the quarter-beat edge ramp, so they are at full strength for the whole range and do nothing outside it (ranges are half-open, so the range is off again from its end time). The white overlay is the same layer as Flash: it is drawn over the darken overlay and under the text and waveform, it may exceed the Flash dial limit up to 1, and it combines with the flash by max (not sum). Text and waveform keep drawing on top, as with Blackout; white text on a full white fade is not legible, by design. Fades are look states like Blackout: Freeze does not mute them, and with overlapping ranges the later start still wins (a later Freeze range blends the fade out as it ramps in). Hold black and Hold white (also added after user testing) snap on at the start and off at the end with no ramp (inside means start <= t < end), so Fade to black, Hold black, Fade from black (or the white versions) back to back are continuous at both joins; Blackout keeps its quarter-beat ramp. Holds follow the same rules as fades. A fade only moves the darkness (black) or the white overlay; the look of a range it sits inside (Drop, Freeze, Blackout and so on) is untouched. Fades use absolute song time: a fade that starts before the clip window enters mid-fade, and one that ends after the clip is cut off mid-fade.

The numbers are first guesses to be tuned during user testing; they live in one table in `markerEffects.ts`. Overlapping ranges: the later start wins while they overlap.

Priority, lowest to highest: base dials (static dials and ratio overrides), then the range state, then reaction mappings, then point-marker envelopes. Freeze removes the mapping and envelope layers while it is active. Section markers have no effect on the picture in this phase.

## Direct tab and cuts

- A new reaction source `marker`: a short pulse (value 1 for 50 ms, then 0) at every point marker, whatever its action. It is evaluated through the existing stateless attack/release machinery, so mapping it to any dial works like any other source. `SignalSource` and its labels, enum guards, loader and presets are extended; existing presets do not use it.
- Cuts gets a trigger option `marker`. The schedule includes the times of the `cut` point markers inside the clip (subject to the minimum gap); `cut` markers also force a cut when the trigger is another event, as long as Cuts is enabled. `cutTimes` stays a pure function.

## Timeline UI

A Markers lane under the existing lanes shares the timeline's zoom, scroll and playhead.

- Drawing: point markers are flags coloured by action, ranges are bars labelled with the state, sections are labelled bands. Markers outside the clip are greyed out.
- Toolbar: a type picker (Flash, Cut, Punch, Next line, Blank, Section, Range), a state dropdown shown when Range is picked, a "Use detected sections" button, and Undo and Redo buttons (also in the header so they work from any tab).
- Placing: click in the lane to drop the chosen type (snapped), Alt-click to place freely, `M` to drop at the playhead, drag across the lane to draw a range.
- Editing: click selects; drag moves; ranges resize from either end; `Delete` removes the selected marker; `Escape` deselects; `[` and `]` jump to the previous and next marker.
- Inspector: a strip under the lane for the selected marker with its type or state, the section label (text field), its exact time and a Delete button.
- "Use detected sections" copies `analysis.sections` into section markers (replacing existing section markers after a single confirmation if there are any). Detected sections stay drawn as the suggestion layer; copied ones are the editable ones.
- Keyboard shortcuts are ignored while a text field or input has focus. `Ctrl+Z` undoes, `Ctrl+Shift+Z` and `Ctrl+Y` redo.

## Undo and redo

`state/history.ts` keeps a stack of past `Project` objects (the project is immutable, so snapshots are cheap) and a redo stack. Limit 100 steps.

- Every `updateProject`, `setOverride`, `clearOverride` and user `setTempo` pushes the previous project. Edits to the same field within 500 ms merge into one step (slider drags, typing). Changes that do not change the project reference are not recorded.
- Not recorded: the tempo written by analysis, audio, stem and media file operations, view state (ratio, grid, tab, lane mutes).
- Opening a project, starting a new track and replacing the audio clear the history. A fresh analysis does not.
- Undo after a media item was removed keeps the project but drops references to media that are no longer in the session (background id, cut pool entries) and shows a notice.
- The Undo and Redo buttons in the header show the step counts ("Undo 12", "Redo 3") and grey out at zero. Each step may carry a short label ("Moved marker", "Edited title", "Changed Darken") set by the edit that made it; the button tooltip shows "Undo: <label>" when there is one and plain "Undo" otherwise. A history list to jump to any step is a follow-up.
- The dirty indicator compares the project to the saved baseline by reference, so undoing back to the saved project is clean again.

## Project file

Schema version 1 is unchanged; `markers` is an optional field. The loader (`sanitizeProject`) drops markers with an unknown kind, action or state, a non-finite or negative time, or a range whose end is not after its start, clamps the rest, regenerates missing or duplicate ids, and sorts the list. Old files with no markers load as an empty list. `enums.ts` gains guards for `PointAction`, `RangeState` and the marker kinds.

## Errors and edge cases

- Hand-edited or corrupt marker data never blocks opening a project (see the loader above).
- A tempo change does not move markers; they are in seconds.
- Ranges dragged past each other are allowed; the later start wins in the overlap.
- With no audio loaded the lane is empty and the toolbar is disabled.
- Undo while a drag is in progress ends the drag first, then undoes the previous step.

## Testing

- Unit: `markersAt`, snapping, merge and clamp rules, envelope shapes, range weights and blending, recipe application and priority including Freeze and overlapping ranges, `next-line` counting with the clip start, the `marker` source pulse, cut times with markers, loader cleaning and round-trip, history push, merge, limit, redo clearing and the clearing rules, undo with dangling media.
- Determinism: `frameState` with markers is identical for the same (project, analysis, t); a snapshot of one frame per effect.
- Browser (me): on a synthetic track place each marker type, verify the flash, punch, blank, a range fading in and out, a cut, section bands and "Use detected sections", then undo and redo across marker, dial and text edits.
- Manual checklist for the user, added to `Docs/manual-test-checklist.md`.

## Follow-ups

- Section looks and blending between sections (3c-2); per-section playback direction.
- Editing detected hits and re-detection controls (3d).
- Multi-select and copy and paste of markers; markers as a cut-count or direction trigger.
- A History dropdown listing all steps with names, to jump to any point.
- Tuning of the recipe numbers after user testing.

## Deviations and decisions

What was built, and where it differs from the sections above.

- `CutTrigger` (`CutEvery | 'marker'`) is the type of `Cuts.every`. `Direction.every` keeps `CutEvery`, so Playback direction cannot use markers (a saved `marker` there loads as `bar`).
- Forced Cut markers keep the minimum gap among themselves. Grid or drum cuts closer than the gap to a forced cut are pushed aside. A forced Cut marker closer than the minimum gap to the clip start is dropped silently.
- The analysis tempo is not an undo step. It is rebased into every stored snapshot, so undo never brings back an old tempo. A tempo the user edits is a step ("Changed tempo"), and the "user edited" flag travels with each step.
- The automatic fit and title update after Replace audio is not recorded.
- Drags (markers, the clip grip, the focus pan) are one undo step each through gesture keys, instead of the 500 ms merge rule. Undo or redo during a drag ends the drag first.
- Separate one-off marker operations (place, delete, change Action or State, time edit, Use detected sections) are separate undo steps: each takes a fresh key, so two quick edits never merge. Only typing (a section label, text fields) merges within 500 ms.
- Native Ctrl+Z inside a text field is the browser's own text undo, not the app's. The app shortcut is ignored there, and the browser's change is recorded as a new edit (the Undo count can go up). This is accepted.
- Undo and redo do not restore audio, stems or media files. A snapshot that points at media that is no longer loaded is cleaned and a notice is shown (for example after removing a background image and undoing past it).
- Blank fades every layout command (text, waveform and the layout's boxes and lines), not only text and waveform.
- Blackout lerps the final darken to 1 by the range weight; a Flash still shows above it.
- Freeze also mutes Blank. Freeze multiplies the reaction mappings and the point envelopes (Flash, Punch) by `1 - weight`. It does not mute the next-line (text swap) count: a Next line marker inside a Freeze range still swaps the text.
- Drop plus a Punch marker clamps at the zoom limit (`DIAL_LIMIT.zoom` applies after the range and the envelope are added).
- Overlapping ranges blend in start order; the later start wins where it is fully in.
- `next-line` and the Marker reaction source also work without analysis.
- `M` drops a marker at the exact playhead time (no snapping).
- The existing SECTIONS lane is the detected-sections suggestion layer, plus faint ticks in the Markers lane. "Use detected sections" copies them to section markers; a second use asks "Replace your N section markers?" (Replace is disabled when nothing was detected). Without audio the timeline's empty state replaces the lane.
- Inspector: the time is an editable field (Enter or blur commits, Escape cancels; one step "Moved marker"). The edit goes to the marker that was focused, and focusing and blurring without a change records nothing.
- At most 2000 markers (`MAX_MARKERS`) are allowed: placing beyond it is refused with the notice "Marker limit reached". Drawing a range that starts within 1 ms of an existing range selects that range instead of merging.
- Marker shortcuts are ignored while the Relink dialog is open and while exporting.
- The planner's default `markers` is a shared constant (not a fresh array) so the memo still hits for callers that omit markers.
- A selected Punch flag (black) gets a red outline so it stays visible; band labels are truncated with an ellipsis.

Follow-ups added: a History dropdown listing steps by name, tuning the recipe numbers after user testing, multi-select and copy and paste of markers, section looks and blending between sections (3c-2).
