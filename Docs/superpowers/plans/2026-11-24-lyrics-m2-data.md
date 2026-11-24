# Lyrics M2 (lyrics data, LRC, lyric lane) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A user can start a Lyrics project, import an LRC file, see and retime the lines on a timeline lane, edit text, split and merge in a panel, undo every edit, save, reopen and export back to LRC with the same timing; the preview shows the current line as plain text.

**Architecture:** Pure model and LRC code in `app/src/model/lyrics.ts` and `app/src/lyrics/lrc.ts` (node-testable, no DOM). Lyrics data lives on `Project` (`kind`, `lyrics`) and is edited only through `updateProject` with labels. A separate Lyrics layout family draws title/artist and the current line through the existing layout path; `renderFrame` is not touched.

**Tech Stack:** TypeScript, React, zustand store, vitest (run from `app/`: `npx tsc --noEmit && npx vitest run`).

**Spec:** `Docs/superpowers/specs/2026-11-24-lyrics-m2-data-design.md` (parent: `Docs/superpowers/specs/2026-11-23-lyrics-mode-design.md`). Branch: create `lyrics-m2` from `master`.

## Global Constraints

- `Project.kind: 'reel' | 'lyrics'`, default `'reel'`. `CURRENT_VERSION` stays 1; no migration code.
- Reel behaviour is unchanged: existing tests and layout snapshots pass untouched, `renderer/renderFrame.ts` is not modified, the `layouts` export in `layouts/registry.ts` stays the Reel list.
- `Project.lyrics` is always present (empty for Reel projects) so no code needs an optional check: `{ lines: [], titlePlacement: 'bottom-left' }`.
- `MAX_HOLD = 6` s, `MIN_GAP = 0.05` s, `MIN_LINE = 0.1` s, `ROUND_TRIP_EPS = 0.01` s, all exported from `model/lyrics.ts`.
- `titlePlacement`: `'bottom-left' | 'bottom-centre' | 'top' | 'none'`.
- Every user edit of lyrics is one undo step: one `updateProject(fn, { label })` per action, and one gesture key per drag (`newGestureKey()` from `state/history`).
- LRC files are standalone; the project never embeds them. Import replaces all lines in one undo step, with a confirm only when lines exist. No clamping of times to the audio length.
- Edits that change a line's text (text edit, split, merge) drop its `words`; words are only produced at import (M5 re-estimates).

## Review Focus

1. Empty LRC, or only metadata or blank lines: import gives zero lines and no throw (Task 3 test).
2. Lines with identical start times, and unsorted LRC input: output sorted, stable, ids unique (Task 3 test).
3. Retime drag past a neighbour or below `MIN_LINE`: clamps, never reorders or inverts (Task 2 test).
4. Switching kind and back keeps lyrics data, resets layout to that kind's default, and loading a file with a Reel layout id in a Lyrics project falls back to the Lyrics default (Task 4 tests).
5. Active line at the playhead before the first line, in a gap, at an exact boundary, after the last (Task 2 test).

---

### Task 1: Remove the spike

**Files:**
- Delete: `app/src/lyrics/spike/` (all four files), `app/lyricspike.html`, `app/tests/lyrics/schedule.test.ts`
- Modify: `app/src/lyrics/text3d.ts` (remove the `debug` field and its uses at the render and dispose-adjacent sites)

**Interfaces:**
- Produces: `createText3D` result without `debug`; everything else in `lyrics/` unchanged (`blend.ts`, `composite.ts`, `fonts.ts`, `geometry.ts`, `opentype.d.ts`, `presets/`).

- [ ] **Step 1:** Delete the files above with `git rm`; in `text3d.ts` remove `debug` from the returned type and object and make `draw()` use the plain `layer`/`wireframe`/`noBloom`/`finish` behaviour as if all were off (always `m.visible = true`, no wireframe, bloom when `cfg.fx.bloom > 0`, no `finish()`).
- [ ] **Step 2:** Run `cd app && npx tsc --noEmit && npx vitest run`. Expected: tsc clean, all tests pass (count drops by the deleted `schedule.test.ts` only). If tsc reports a remaining import of `spike/`, remove it.
- [ ] **Step 3:** Commit `chore: remove the M1 spike page and debug switches`.

### Task 2: Lyrics model and pure edits

**Files:**
- Create: `app/src/model/lyrics.ts`, `app/tests/lyricsModel.test.ts`

**Interfaces:**
- Produces (all in `model/lyrics.ts`):
  - `type WordSource = 'lrc' | 'enhanced' | 'estimated'`; `interface LyricWord { start: number; end: number; text: string; source: WordSource }`
  - `interface LyricLine { id: string; start: number; end: number; text: string; words?: LyricWord[] }`
  - `type TitlePlacement`; `interface LyricsData { lines: LyricLine[]; titlePlacement: TitlePlacement }`; `const defaultLyrics: LyricsData`
  - constants `MAX_HOLD, MIN_GAP, MIN_LINE, ROUND_TRIP_EPS`
  - `newLineId(): string` and `reseedLineIds(lines: readonly LyricLine[]): void` (counter pattern of `reseedMarkerIds` in `model/markers.ts`)
  - `estimateWords(text: string, start: number, end: number): LyricWord[]` (source `'estimated'`; word share of the time is proportional to its syllable weight, a vowel-group count with a minimum of 1)
  - `activeLine(lines: readonly LyricLine[], t: number): LyricLine | null` (line with `start <= t < end`; later line wins at a shared boundary)
  - `retimeLine(lines, id, patch: { start?: number; end?: number }, mode: 'edge' | 'move'): LyricLine[]` (`'move'` shifts both ends, keeping length)
  - `setLineText(lines, id, text): LyricLine[]`, `splitLine(lines, id, charIndex): LyricLine[]`, `mergeLine(lines, id): LyricLine[]` (with the next line), `addLine(lines, t): { lines: LyricLine[]; id: string }`, `removeLine(lines, id): LyricLine[]`. All return a new sorted array and the same array when nothing changes.

- [ ] **Step 1: Failing tests** in `lyricsModel.test.ts`: `activeLine` (before first line gives null; in a gap null; at `end` of A equal to `start` of B gives B; after last null); `retimeLine` edge drag cannot cross the neighbour (leaves `MIN_GAP`) and cannot shrink a line below `MIN_LINE`; `'move'` keeps length and stops at neighbours; `splitLine` at char 5 of `"hello world"` over 0..10 s gives `"hello"` 0..5/11*10 and `" world"` trimmed to `"world"` ending 10, ids differ, words dropped; split at 0 or at the end returns the same array; `mergeLine` joins texts with one space, start of first, end of second, drops words, last line returns same array; `addLine` at t places a line `MIN_LINE`..`MAX_HOLD` long clamped before the next start; `estimateWords("hello world", 0, 10)` gives two words whose times cover 0..10 contiguously with source `'estimated'`, and `estimateWords("", 0, 1)` is `[]`.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsModel.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `model/lyrics.ts` to the interfaces above. Keep all functions pure, no DOM.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit `feat: lyrics model and pure line edits`.

### Task 3: LRC parser and writer

**Files:**
- Create: `app/src/lyrics/lrc.ts`, `app/tests/lrc.test.ts`

**Interfaces:**
- Consumes: `LyricLine`, `LyricWord`, `MAX_HOLD`, `ROUND_TRIP_EPS`, `estimateWords`, `newLineId` from Task 2.
- Produces: `parseLrc(text: string): { lines: LyricLine[]; warnings: string[] }` and `writeLrc(lines: readonly LyricLine[]): string`.

- [ ] **Step 1: Failing tests** in `lrc.test.ts`:
  - standard: `"[00:12.50]Hello\n[00:15.00]World"` gives two lines starting 12.5 and 15, first `end` 15 and second `end` 21 (a line ends at `min(next.start, start + MAX_HOLD)`, the last line at `start + MAX_HOLD`).
  - `[mm:ss]`, `[mm:ss.xxx]`, and `[m:ss.x]` forms parse; multiple stamps `"[00:10.00][00:30.00]Chorus"` give two lines with the same text, sorted.
  - `[offset:500]` shifts every time by +0.5 s (LRC offset is milliseconds, positive means lyrics appear later); `[ar:..]`, `[ti:..]` and other metadata lines produce no line and no warning.
  - a stamp with blank text, `"[00:20.00]"`, makes no line and sets the previous line's `end` to 20 when that is earlier than its capped end.
  - enhanced: `"[00:10.00]<00:10.00>Hel<00:10.50>lo <00:11.00>world"` is not required to split mid-word; use `"[00:10.00]<00:10.00>Hello <00:11.00>world"` and expect two words with source `'enhanced'`, times 10 to 11 and 11 to the line end, and `text` of the line `"Hello world"`.
  - plain line without word stamps gets `words` from `estimateWords` (source `'estimated'`).
  - malformed: `"garbage"`, `"[xx:yy]foo"`, `"[00:99.00]"` add warnings, no throw, no line; empty string and metadata-only input give `{ lines: [], warnings: [] }`.
  - identical starts and unsorted input: output sorted by start, stable for ties, ids unique.
  - round trip: for a mixed fixture (standard, a gap line, an enhanced line), `parseLrc(writeLrc(parseLrc(src).lines)).lines` has the same `start`, `end`, `text` per line within `ROUND_TRIP_EPS`.
  - writer: emits `[mm:ss.xx]text` per line; emits a blank-text stamp at `end` after a line whose `end` is more than `ROUND_TRIP_EPS` before the next start, and after the last line; enhanced `<mm:ss.xx>` stamps only for lines that have any non-`'estimated'` word.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lrc.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `lyrics/lrc.ts`. Input line endings `\n` or `\r\n`; strip a leading BOM. Time format `mm:ss.xx` (minutes can exceed 59).
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit `feat: LRC parser and writer`.

### Task 4: Project data, layout ids, load, history labels

**Files:**
- Modify: `app/src/model/types.ts` (add `ProjectKind`, split `LayoutId`, add fields and defaults), `app/src/project/enums.ts`, `app/src/project/load.ts`, `app/src/state/history.ts` (labels), `app/src/model/types.ts` `defaultProject`
- Test: `app/tests/lyricsProject.test.ts`

**Interfaces:**
- Consumes: `LyricsData`, `defaultLyrics`, `LyricLine` from Task 2.
- Produces:
  - `type ProjectKind = 'reel' | 'lyrics'`; `type ReelLayoutId` (the current ten ids); `type LyricsLayoutId = 'lyrics-plain' | 'lyrics-rule'`; `type LayoutId = ReelLayoutId | LyricsLayoutId`.
  - `Project.kind: ProjectKind`, `Project.lyrics: LyricsData`; `defaultProject.kind = 'reel'`, `defaultProject.lyrics = defaultLyrics`.
  - `defaultLayoutFor(kind: ProjectKind): LayoutId` in `model/types.ts` (`'spec-sheet'` for reel, `'lyrics-plain'` for lyrics).
  - `enums.ts`: `LAYOUT_IDS` stays the Reel list (now `satisfies readonly ReelLayoutId[]`), new `LYRICS_LAYOUT_IDS`, `PROJECT_KINDS`, `TITLE_PLACEMENTS`, with `Exhaustive` entries added to `ENUMS_EXHAUSTIVE` (grow the tuple).
  - `load.ts`: `kind` validated first; `layoutId` validated with `oneOf` against `LAYOUT_IDS` for reel or `LYRICS_LAYOUT_IDS` for lyrics, falling back to `defaultLayoutFor(kind)`; `lyrics` loader: lines need finite `start`, `end` > `start`, string `text` (max 500 chars), at most 2000 lines, each line's `words` optional and validated like lines (max 200 words, `source` via `oneOf`), ids regenerated when missing or duplicated, lines sorted, `reseedLineIds` called; `titlePlacement` via `oneOf`.
  - `history.ts`: `TOP_LABELS` gets `kind: 'Changed project type'`, `lyrics: 'Edited lyrics'`.

- [ ] **Step 1: Failing tests** in `lyricsProject.test.ts` (use the existing project load/save entry points as `tests/` for markers do, e.g. mirror a markers round-trip test; find it with `grep -rl "markers" app/tests`): a Lyrics project with two lines (one with words) round-trips through save and load unchanged; a file with no `kind` loads as `'reel'` with empty lyrics; `kind: 'lyrics'` with `layoutId: 'poster'` loads with `'lyrics-plain'`; `kind: 'reel'` with `layoutId: 'lyrics-rule'` loads with `'spec-sheet'`; invalid lines (end before start, non-string text, 3000 lines) are dropped or capped without throwing; duplicate ids are made unique; `defaultLabel('lyrics')` is `'Edited lyrics'`.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsProject.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the types, enums, loader and labels. `getLayout` in `layouts/registry.ts` is changed in Task 5, so until then `tsc` will flag the wider `LayoutId` at `getLayout(project.layoutId)`: make `getLayout` accept `LayoutId` and fall back to `specSheet` (already how it behaves).
- [ ] **Step 4:** Run `cd app && npx tsc --noEmit && npx vitest run`. Expected: all pass, Reel layout snapshots unchanged.
- [ ] **Step 5:** Commit `feat: project kind and lyrics data with load validation`.

### Task 5: Lyrics layouts and the plain-text preview line

**Files:**
- Create: `app/src/layouts/lyricsLayouts.ts`, `app/tests/lyricsLayouts.test.ts`
- Modify: `app/src/layouts/types.ts` (add `lyrics?: { line: string | null; placement: TitlePlacement }` to `LayoutInput`), `app/src/layouts/registry.ts`, `app/src/renderer/scene.ts`

**Interfaces:**
- Consumes: `activeLine`, `TitlePlacement`, `Project.lyrics` (Tasks 2 and 4); `FrameState.t` is absolute song time (`engine/frameState.ts`: `clipT = t - clipStart`).
- Produces: `lyricsPlain`, `lyricsRule: LayoutDef` (ids `'lyrics-plain'`, `'lyrics-rule'`, labels `'Plain'` and `'Accent rule'`); `registry.ts` exports `lyricsLayouts: LayoutDef[]`, `layoutsFor(kind: ProjectKind): LayoutDef[]`, and `getLayout` finds in both lists; `layouts` stays the Reel list only.
- Both layouts draw: the title and artist (from `i.text`) as a small block per `placement` (`'bottom-left'`, `'bottom-centre'`, `'top'`; nothing for `'none'`), and when `i.lyrics?.line` is non-null that line as plain centred text in the middle of the frame, wrapped to the content box (use `fitTitle` and `contentBox` from `layouts/helpers`). `lyrics-rule` adds a thin accent-coloured line above the title block. The 3D layer replaces the plain line in M3.
- `scene.ts`: when `project.kind === 'lyrics'`, pass `lyrics: { line: activeLine(project.lyrics.lines, fs.t)?.text ?? null, placement: project.lyrics.titlePlacement }`.

- [ ] **Step 1: Failing tests** in `lyricsLayouts.test.ts` (look at `tests/layouts.test.ts` for how a `LayoutInput` is built and reuse its helper): for each of the two layouts and each placement, the draw commands contain the title and artist text unless placement is `'none'`, in which case neither appears; with `line: 'Hello world'` the commands contain that text, with `line: null` they do not; the title block sits in the left half for `'bottom-left'`, is centred for `'bottom-centre'`, and has a smaller y than the lyric line for `'top'`; `buildLayoutCommands` on a Lyrics project at a `FrameState` whose `t` is inside a line includes that line's text and at a `t` before the first line does not; `layouts` (Reel list) has still the ten original ids and `layoutsFor('lyrics')` returns exactly the two.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsLayouts.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Follow `layouts/minimal.ts` for how commands are built (`T(...)`, `unit`, `contentBox`).
- [ ] **Step 4:** Run `cd app && npx tsc --noEmit && npx vitest run`. Expected: pass, including `layouts.snapshot.test.ts` untouched.
- [ ] **Step 5:** Commit `feat: Lyrics layouts with title and artist placement and a plain preview line`.

### Task 6: Lyrics tab, kind switch, LRC import and export

**Files:**
- Create: `app/src/ui/panels/LyricsPanel.tsx`, `app/src/ui/panels/lyricsActions.ts`, `app/tests/lyricsActions.test.ts`
- Modify: `app/src/state/store.ts` (`TabId` gains `'lyrics'`), `app/src/ui/tabs.tsx`, `app/src/ui/Shell.tsx` (tab list filtered by kind), `app/src/ui/panels/LayoutPanel.tsx` (use `layoutsFor(kind)`), `app/src/ui/ProjectBar.tsx` (Reel/Lyrics switch), `app/src/project/pickers.ts` (`pickLrc`), `app/src/project/files.ts` (reuse the save helper for `.lrc`)

**Interfaces:**
- Consumes: Tasks 2 to 5.
- Produces (pure, in `lyricsActions.ts`, each returns a `Project`; the panel wraps each in one `updateProject(fn, { label })`):
  - `setKind(p: Project, kind: ProjectKind): Project` (sets `kind`, sets `layoutId` to `defaultLayoutFor(kind)` when the kind changes, keeps `lyrics`)
  - `importLines(p: Project, lines: LyricLine[]): Project`, `setPlacement(p, v: TitlePlacement)`, plus wrappers over the Task 2 edits taking `(p, id, ...)`.
  - `pickLrc(): Promise<{ text: string; name: string } | null | undefined>` (same contract as the other pickers: `null` cancelled, `undefined` unsupported), and an `.lrc` export that reuses the project save helper in `project/files.ts`, named from the track name via `safeFileStem`.
- Panel: Import LRC, Export LRC (disabled with no lines), a `titlePlacement` select, and a list with one row per line: start time (editable `mm:ss.xx` text, parsed on blur or Enter, invalid input reverts), a text field, Split (at the field's cursor), Merge with next, Delete; plus Add line at the playhead. Import with existing lines shows an inline confirm (pattern of `ProjectBar`'s `confirming`). Import shows the parser's warning count in a notice (use the `NoticeBar` mechanism). Each text field commits on blur or Enter as one step (`label: 'Edited lyric'`), not per keystroke.
- Tab labelled `Lyrics`, shown only when `project.kind === 'lyrics'`; if the active tab is `'lyrics'` when the kind switches to reel, the tab falls back to the first tab. The project bar switch is a two-option control `Reel | Lyrics`, labelled `Project type`.

- [ ] **Step 1: Failing tests** in `lyricsActions.test.ts` for the pure functions: `setKind` reel to lyrics sets `layoutId: 'lyrics-plain'` and keeps lyrics lines; lyrics to reel sets `'spec-sheet'` and keeps lyrics lines; `setKind` with the same kind returns the same object; `importLines` replaces all lines; `splitLine` wrapper at the cursor index; one `updateProject` call per action (drive the real store with `useStore.getState().updateProject` and assert `history.past.length` grows by exactly 1 per action and `undo()` restores the previous `project.lyrics`).
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsActions.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the actions, then the panel, tab wiring, `LayoutPanel` and `ProjectBar` changes. `LayoutPanel` must keep showing exactly the Reel layouts for Reel projects.
- [ ] **Step 4:** Run `cd app && npx tsc --noEmit && npx vitest run`. Expected: pass. Then run the app (`npm run dev` in `app/`), create a Lyrics project, import a small `.lrc`, and confirm the preview shows the current line and the list edits work. Do not assert on visuals; the user does the browser gate (Task 8).
- [ ] **Step 5:** Commit `feat: Lyrics tab with LRC import/export and kind switch`.

### Task 7: Lyric lane with retime drag

**Files:**
- Create: `app/src/ui/timeline/LyricsLane.tsx`, `app/src/ui/timeline/lyricsLane.ts`, `app/tests/lyricsLane.test.ts`
- Modify: `app/src/ui/timeline/Timeline.tsx` (render the lane under the markers lane when `project.kind === 'lyrics'`)

**Interfaces:**
- Consumes: `retimeLine`, `LyricLine`, `Viewport`, `timeToX`/`xToTime` (`timeline/viewport.ts`), `newGestureKey`, `LaneCanvas`.
- Produces (pure, in `lyricsLane.ts`):
  - `LYRICS_LANE_H = 40`, `EDGE_PX = 5`
  - `laneBlocks(lines, vp, width): { id: string; x0: number; x1: number; text: string }[]` (only blocks overlapping the viewport, `x1 - x0` at least 2 px)
  - `hitBlock(blocks, x): { id: string; part: 'left' | 'right' | 'body' } | null`
  - `dragPatch(part, startT: number, grabT: number, nowT: number, line: LyricLine): { mode: 'edge' | 'move'; patch: { start?: number; end?: number } }`
- Lane behaviour: blocks drawn over the lane background with the line text clipped to the block width; the block under the playhead's active line is highlighted; dragging a left or right edge calls `retimeLine(..., 'edge')`, dragging the body `'move'`; the whole drag shares one `newGestureKey()` and uses `updateProject(fn, { label: 'Retimed lyric', key })` so it undoes as one step, following the drag handling in `MarkersLane.tsx`; a drag shorter than 4 px does nothing; clicking a block (no drag) seeks the transport to its start. `onGestureInterrupt` cancels as in the markers lane.

- [ ] **Step 1: Failing tests** in `lyricsLane.test.ts`: `laneBlocks` returns only lines overlapping the viewport and maps x correctly; `hitBlock` returns `'left'` within `EDGE_PX` of a block's left edge, `'right'` near the right edge, `'body'` between, null in a gap; for blocks narrower than `2 * EDGE_PX` the body wins in the middle; `dragPatch` for `'left'` returns `{ mode: 'edge', patch: { start } }` at the pointer time, for `'body'` returns `{ mode: 'move', ... }` shifted by `nowT - grabT`.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsLane.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the pure file first, then `LyricsLane.tsx` and the `Timeline.tsx` mount (pass the same `width`, `vp` as the markers lane gets). Reel projects must render no extra lane.
- [ ] **Step 4:** Run `cd app && npx tsc --noEmit && npx vitest run`. Expected: pass. Also run the app and drag a block to check it moves and one Ctrl+Z restores it.
- [ ] **Step 5:** Commit `feat: lyric lane with retime drag`.

### Task 8: Docs, checklist and the user's gate

**Files:**
- Modify: `Docs/manual-test-checklist.md` (new "Lyrics M2" section), `Docs/superpowers/specs/2026-11-24-lyrics-m2-data-design.md` (a short "Results" section at the end)

- [ ] **Step 1:** Add checklist items: switch to Lyrics in the project bar; import a real LRC; lines appear in lane and list; edit text, split, merge, add, delete; drag a block and a block edge; each is one Ctrl+Z; switch to Reel and back keeps lines; save, reopen, lines identical; export LRC and import it again, timings equal; title/artist placement options including none; Reel project shows no Lyrics tab or lane and its layouts and export are unchanged.
- [ ] **Step 2:** Run the whole suite and tsc, record the test count in the spec's Results section.
- [ ] **Step 3:** Commit `docs: Lyrics M2 checklist and results`. Then stop: the gate (a real LRC round-trips, in the browser) is the user's check; list the checklist for them.
