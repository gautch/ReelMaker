# Lyrics M2: lyrics data, LRC, lyric lane

Status: draft for user review. Date: 2026-11-24. Builds on `2026-11-23-lyrics-mode-design.md` (sections 2 and 3) and the PRD milestone M2. M1 (the 3D spike) is merged; this milestone adds no 3D text.

## Intent

A user can start a Lyrics project, import an LRC file for their song, see the lyric lines on the timeline, fix the timing and wording, undo any edit, save, reopen, and export the lines back to LRC with the same timing. The preview shows the current line as plain text so timing can be checked by eye. The 3D look comes in M3.

Gate (from the PRD): unit tests pass, and a real LRC file round-trips (import, save, reopen, export gives the same timing).

## Goals

- `Project.kind: 'reel' | 'lyrics'` and `Project.lyrics` holding the lines.
- A pure LRC parser (standard, optional enhanced, malformed input, estimated word times) and an LRC writer.
- A lyric lane on the timeline, and a lyrics panel to edit text, split and merge.
- Every edit is one undo step through `updateProject` with a label.
- A Lyrics layout family that draws title and artist and leaves the middle of the frame free.

## Non-goals

- No 3D text, styles, presets, intensity, motion or compositing exports (M3 to M6).
- No migration and no version bump. The app is not public and old Reel files do not need to be kept working, but the loader already fills defaults for missing fields, so an old file simply loads as `kind: 'reel'`. Leave `CURRENT_VERSION` alone and write no migration code. (Calls 5.)
- No double-click editing on lane blocks (a later addition that needs no data change).
- No word-level editing UI. Word times are stored and estimated but only line times are edited.

## Anti-goals

- Reel projects must not change behaviour. Reel layouts, panels and export stay as they are for `kind: 'reel'`; `renderFrame` is not changed.
- Do not make a second undo system or a second save path.

## Approaches

Lane editing scope (the one real choice; the data model and parser follow the spec):

- **A. Full lane editing:** drag edges, double-click to edit text, split and merge on the lane. Most interaction code, matches the PRD wording most literally.
- **B. Lane to view and retime, list to edit (chosen by the user):** the lane shows lines as blocks and lets you drag them to retime. Text edits, split and merge happen in a lyrics panel, one row per line.
- **C. Import-only:** lane displays, nothing editable. Smallest, but leaves "inline editing" from the PRD undone.

Layouts in a Lyrics project: **(1, chosen)** only Lyrics layouts are offered, because every Reel layout places its own text in the middle of the frame where lyrics go. The alternative, offering all layouts, was rejected as mostly broken combinations.

## Data

- `Project.kind` defaults to `'reel'`.
- `Project.lyrics` exists for Lyrics projects: `lines: { id, start, end, text, words?: { start, end, text, source: 'lrc' | 'enhanced' | 'estimated' }[] }[]`. Line ids are stable so lane blocks and panel rows keep identity through edits.
- Only the line data is M2. `style`, `motion`, `intensity` and `exportBackground` from the main design arrive in their own milestones, added as optional fields then.
- Project save and load carry `kind` and `lyrics`. A loaded Lyrics project that has no lines is valid (empty lane).
- Lines are kept sorted by `start`. `end` is always stored. On LRC import it is set to the next line's start capped by a maximum hold (default 6 s, a builder-tunable constant), or to a blank-text timestamp if there is one. After that it is only changed by the user (dragging the right edge, or split and merge). There is no "locked" flag. (Call 1.)
- `Project.lyrics.titlePlacement: 'bottom-left' | 'bottom-centre' | 'top' | 'none'`, default `'bottom-left'`. It is the only layout setting M2 adds and is read by the Lyrics layouts. (Call 4.)

## LRC

- Parser input is text; output is lines plus a list of warnings (ignored or malformed lines), never a throw.
- Standard: `[mm:ss.xx]text`, also `[mm:ss]` and three-digit fractions, multiple timestamps on one line (the same text at several times), metadata tags (`[ar:]`, `[ti:]`, `[offset:]`) read and applied or ignored sensibly (the `offset` tag shifts all times; ar and ti may prefill the project's artist and title if those are still at their defaults, builder's call).
- Enhanced: `<mm:ss.xx>` word timestamps inside a line give `words[]` with source `enhanced`.
- Words without times are estimated across the line by syllable weighting (source `estimated`); words with times are `lrc` or `enhanced` as parsed.
- Blank-text timestamp lines set the previous line's `end` to that time and make no lyric line.
- The writer outputs standard LRC with line timestamps, and enhanced word timestamps only for lines whose words are not all estimated. It writes a blank-text `[mm:ss.xx]` line after a line whenever its `end` is more than 10 ms before the next line's start (and after the last line), so ends survive the round trip. Round trip gate: parse, write, parse gives the same starts and ends to 10 ms. (Call 2.)
- LRC files are standalone files, imported and exported with the same pickers as the other project files; the project saves `lyrics.lines` itself and never embeds the LRC. Import replaces the lines as one labelled undo step, with a confirm only if lines already exist. Times are not clamped to the audio length: a line past the end simply is not shown by the lane. (Calls 6 and 7.)

## UI

- **Creating:** a Reel/Lyrics switch in the project bar sets `kind`. Switching from Reel to Lyrics keeps the audio and clip; switching back keeps the lyrics data in the project but hides the lane and panel. Builder decides the exact control and whether it sits behind the existing dev flag.
- **Lyric lane** (new file beside `MarkersLane.tsx`): blocks per line over the waveform, with the line text clipped to the block. Drag a block's left or right edge to retime; dragging the body moves it. Blocks cannot cross the neighbour's edge in a way that reorders lines; overlapping is clamped to a minimum gap of 0.05 s (builder's constant). One drag is one undo step.
- **Lyrics tab** (new tab, shown only for Lyrics projects): Import LRC and Export LRC buttons, and a list with one row per line: start time, text field, and split and merge buttons. Split cuts the line at the text cursor and divides the time in proportion to character count. Merge joins a line with the next. Delete and add-line are included. Each action is one labelled undo step.
- **Preview:** the current line (the one whose start is at or before the playhead and whose end is after it) drawn as plain 2D text in the middle of the frame by the Lyrics layout. This is explicitly temporary and is replaced by the 3D layer in M3.
- **Layouts:** `layoutId` stays the one field. Switching Reel to Lyrics sets it to the default Lyrics layout, and switching back sets the default Reel layout (the earlier Reel choice is not remembered). The loader validates `layoutId` against the list for the project's `kind` and falls back to that kind's default. (Call 3.) The Lyrics tab is shown by `kind`. (Call 8.) A new Lyrics layout family. Title and artist go in a small block with a placement option: bottom-left, bottom-centre, top, none. Two layouts to start (builder's call on the second; one with a thin rule or accent line, one plain). Registered separately from the Reel list, and only offered when `kind === 'lyrics'`. Existing Reel layout code is untouched.

## Constraints

- The Reel path, its layouts' snapshot tests, and `renderFrame`'s no-layer behaviour must stay unchanged (existing tests must pass).
- LRC parsing and the writer are pure functions in `app/src/lyrics/` with no DOM.
- First task of M2: delete `app/src/lyrics/spike/` and the spike's debug switches in `text3d.ts` (they are throwaway). Keep `text3d.ts`, `geometry.ts` and their tests; they are M3 inputs.

## Tests

Unit: parser (standard, multiple timestamps, offset tag, three-digit fractions, malformed lines, blank lines as gaps, enhanced words, missing word times estimated, sorted output, end-of-line rules), writer, round trip, split and merge maths (times, text, ids), retime clamping, save and load of `kind` and `lyrics`, active-line lookup at the playhead (before first line, in a gap, at a boundary, after the last). UI: one undo step per edit, Reel project shows no lyric lane and no Lyrics tab, Lyrics project shows only Lyrics layouts. Browser, by the user: import a real LRC, edit, undo, save, reopen, export, compare timing.

## Left to the builder

File layout inside `app/src/lyrics/`, the syllable-weighting heuristic (a simple vowel-group counter is fine), exact constants, how the lane is drawn (canvas like the other lanes), the project-bar control, and whether ar and ti tags prefill title and artist.

## Builder-check calls (settled by the designer, not by the user)

1. `end` is stored and changed only by the user after import; no flag. 2. The writer emits a blank line wherever `end` is before the next start. 3. One `layoutId`; switching kind resets it to that kind's default; the loader validates per kind. 4. `titlePlacement` lives in `Project.lyrics`. 5. No version bump. 6. LRC is a standalone file; import replaces, as one undo step. 7. No clamping to audio length. 8. The tab follows `kind`.

## Open items carried from M1 (not M2 work)

Bloom additive layer, geometry cache cap, back-layer corner tips check by eye, whether to keep `MIN_SEGMENT`, and a notice for characters the font lacks. These are for M3 onward.

## Results (filled in by the builder)

Built on branch `lyrics-m2`. Unit and integration tests: 1382 passing, `tsc` and `vite build` clean. Reel layout snapshots and `renderFrame` are untouched. Calls the builder made beyond this design (all in the ledger): retimeLine lets lines touch their neighbours (no forced gap); `[offset:N]` positive makes lyrics appear sooner (the usual LRC player convention); enhanced word stamps are read only on lines with a single timestamp; a Lyrics help topic and tab id were added because the Help requires one topic per tab; the lane has no active-line highlight yet. The browser gate (a real LRC importing, editing, saving, reopening and exporting with the same timing) is for the user, using the new checklist section.
