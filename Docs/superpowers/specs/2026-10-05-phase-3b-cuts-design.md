# Phase 3b: Cuts - design

Status: draft for user review. Date: 2026-10-05.

Phase 3 (Direction) sub-phases: 3a Reactivity (merged), **3b Cuts (this spec)**, 3c Markers and section looks, 3d Editing detections. Playback direction driven by a Reaction source (see `Docs/backlog.md`) is a separate small sub-phase after 3b; it is deliberately not part of this spec.

## Goals

- Cut between a pool of the user's background clips (images and video) on the beat grid or on drum hits.
- Hard cuts only, with a minimum gap so fast hits cannot strobe.
- Order: sequence or seeded shuffle.
- Playback of each clip: **Keep running** (default; clip time follows the song clock) or **Restart at each cut**.
- Preview and export stay frame-identical: the clip on screen and its time are pure functions of `(project, analysis, t)`.
- With cuts off, behaviour is exactly today's single background.

## Non-goals (3b)

Playback direction, crossfade or flash transitions, markers as a trigger (markers arrive in 3c), editing individual cuts, a Cut dial in the Direct tab, per-clip dwell weights.

## Data

`project.cuts`:

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `enabled` | boolean | false | off = today's single background |
| `pool` | string[] | [] | media ids, in the order added; this is the sequence order |
| `every` | 'beat' \| '2beats' \| 'bar' \| '2bars' \| '4bars' \| 'kick' \| 'snare' | 'bar' | what triggers a cut |
| `minGap` | number (seconds) | 1.0 | cuts closer than this to the previous kept cut are dropped |
| `order` | 'sequence' \| 'shuffle' | 'sequence' | |
| `seed` | number | 1 | shuffle seed; "Re-shuffle" picks a new one |
| `playback` | 'running' \| 'restart' | 'running' | clip time rule |

`project.background.mediaId` stays: it is the single background when cuts are off and the fallback when the pool is empty or has one item.

## Cut schedule (pure)

`cuts/schedule.ts`:

- `cutTimes(cuts, analysis, tempo, clipStart, clipEnd): number[]`
  - Grid options use the beat grid from `Tempo` (beat = 60/bpm, bar = 4 beats, offset = beat 1 of a bar). `kick` and `snare` use the detected hits of that lane.
  - Candidates are in `(clipStart, clipEnd)`. Greedy `minGap` filter: keep a candidate if it is at least `minGap` after the last kept cut (the clip start counts as the first "cut").
  - Grid options need a tempo; drum options need analysis. If the needed input is missing the schedule is empty.
- `cutIndexAt(times: number[], t: number): number`: number of cuts at or before `t` (binary search).
- `poolOrder(pool, order, seed, lap): string[]`: for `sequence` the pool as is; for `shuffle` a deterministic shuffle of the pool using a seeded generator (mulberry32) keyed by `seed` and the lap number, so each lap through the pool is a different but fixed order. Avoid repeating the same clip back to back across a lap boundary.
- `clipAtTime(...)` returns `{ mediaId, layerTime }`:
  - Let `n = cutIndexAt(times, t)`. The clip is entry `n mod pool.length` of lap `floor(n / pool.length)`.
  - `running`: `layerTime = clipT` (time since the start of the clip window, the song clock).
  - `restart`: `layerTime = t - lastCutTime` (the clip start for `n = 0`).
  - A pool with fewer than two usable items (missing media is dropped) returns the fallback `background.mediaId` with `layerTime = clipT`.
- Short videos loop with the existing crossfade loop (`media/loop.ts`) in both modes; images ignore `layerTime`.

## Rendering and performance

- `frameState` gains `backgroundId: string | null` and `backgroundTime: number`; `previewLayers` / `exportLayers` take the item and the layer time they are told to show instead of choosing a single item themselves. Crop focus is project-level (`resolve.ts` uses `project.background.focus`) and shared by all pool clips; the Preview focus drag and the Tight-crop warning use the selected item's dimensions, not the on-screen clip's. The per-ratio override stays whole-background.
- Preview: only the on-screen clip plays; other pool clips are paused. The next clip is pre-seeked about 0.5 s before its cut to the time it will need. If a seek is not ready at the cut, the previous frame holds instead of flashing black.
- Export: the existing exact per-frame seek. The only extra cost is a seek into a different file on cut frames.
- Analysis is captured once per export (as in 3a); the schedule is computed once per export and per preview when inputs change, not per frame.

## UI

Background tab, a **Cuts** group below the media bin:

1. "Cut with clips" switch (off by default).
2. Bin tiles show a pool corner toggle while cuts are on; clicking the corner adds or removes the clip, clicking the tile still selects it for tags, in/out and crop focus. Pool tiles show their order number.
3. "Cut every" picker: Beat, 2 beats, Bar, 2 bars, 4 bars, Kick, Snare.
4. "Minimum gap" rail slider, 0.2 to 4 s, step 0.1, default 1.0.
5. "Order": Sequence or Shuffle, with a Re-shuffle button when Shuffle is on.
6. "Playback": Keep running or Restart at each cut, with a one-line hint.
7. Summary line, for example "8 clips, a cut about every 2.1 s", computed from the schedule.
8. With cuts on and fewer than two pool clips: "Add at least two clips to the pool."
9. Drum triggers without analysis, or grid triggers without a tempo, show a short note and behave as no cuts.

Timeline: a thin **CUTS** lane under the section bands with ticks at the cut moments; view only.

## Errors and edge cases

- Removing a media item removes it from the pool (store action).
- Pool order numbers stay contiguous after removals.
- Re-analyze changes drum hits: the schedule updates with the new analysis.
- A video shorter than the gap loops (existing behaviour); an image holds.

## Testing

- Unit: `cutTimes` (grid math at several BPMs and offsets, drum hits, `minGap` greedy filter, window boundaries, missing tempo/analysis), `cutIndexAt`, `poolOrder` (sequence, shuffle determinism per seed and lap, no back-to-back repeat at lap boundaries), `clipAtTime` (running vs restart, empty and single pool, missing media fallback), determinism in any evaluation order.
- Existing tests and layout snapshots unchanged with cuts off.
- Manual checklist additions: cuts land on the beat grid at 140 BPM; no strobing at the minimum gap; Keep running vs Restart both look right; the preview hitch at a cut is small; export matches preview at a cut; an export with an 8-clip pool and Heavy reactions: record time against the 0.21x / 0.45x baselines.

## Deviations and follow-ups

What was built differs from the design above in these ways.

- **Pure functions, not frameState fields.** `backgroundAt(plan, fallbackId, playback, frame)` and `upcomingBackground(plan, playback, frame, lookahead)` in `src/cuts/schedule.ts` are separate pure functions called by the preview and by export. They are not fields on `frameState`. With an empty plan, `backgroundAt` returns the single background and `clipT` unchanged.
- **Memoised planner.** `createPlanner()` in `src/cuts/plan.ts` returns a function that rebuilds the cut plan only when its inputs change (cuts, usable pool derived from the media bin, analysis, tempo, clip window). The preview creates one planner; export builds the plan once per export, so every ratio cuts on the same frames.
- **Shuffle algorithm.** Each lap is a Fisher-Yates shuffle of the usable pool driven by mulberry32 seeded with `seed * 7919 + lap`. At a lap boundary, if the first clip of the new lap equals the last clip of the previous lap, the first two entries of the new lap are swapped, so there is no back-to-back repeat. Sequence order is the pool order repeated.
- **Hold previous frame (preview only).** In `previewLayers` (`src/media/sources.ts`), when the newly selected video has an element that is not ready (readyState below 2) and differs from the last shown item, the previous item's layers are returned for at most 500 ms instead of flashing black. This also applies when the user switches the single background with cuts off. Export is unaffected (it awaits `frameAt`). `releaseMedia` clears the hold if the held item is removed.
- **Pre-seek.** `prefetchBackground` pre-seeks the element the loop would use at the upcoming cut when a cut is within 0.5 s (`PREFETCH_LOOKAHEAD` in `Preview.tsx`); images are preloaded. It only seeks a paused element that is more than 50 ms off. `pauseOthers(activeId)` pauses every video source except the displayed one so only the on-screen clip decodes.
- **Cuts settings hidden while off.** In the Background tab only the "Cut with clips" switch shows while it is off; the pool toggles, Cut every, Minimum gap, Order, Playback and summary appear only when it is on.
- **Plan test arithmetic correction.** One snare test case in the implementation plan had wrong arithmetic. The test as built uses a minimum gap of 0.5 s for that case, and its expected cut times follow the greedy filter with that gap.

### Known minors and follow-ups (not fixed in 3b)

Resolved in the final review fix wave:

- `cutIndexAt` now compares with a 1e-6 tolerance, so an export frame sampled one ulp below an exact cut time shows the new clip on that frame.
- `cutTimes` returns no cuts unless the grid period is finite and positive, and stops candidates at the clip end with a 1e-9 tolerance.
- Chained holds are capped: the hold clock starts only when a hold run begins.
- Stale hold state is cleared when an export ends (`resetPreviewHold()`), and export bitmaps are closed (`clearExportCache()`); export bitmaps are decoded with a short edge of at most 1920 px to bound memory.
- Prefetch is skipped when the upcoming clip is the one already shown.
- The planner returns the empty plan at once when cuts are off.
- Pool toggles now have per-clip aria-labels ("Add <name> to cut pool"), and the "No cuts" summary is hidden while a NOTE line shows. (The toggles are still 20 px square.)

Still open:

- Focus is shared by all pool clips; per-clip focus and using the on-screen clip for the drag and the tight-crop warning is a follow-up.
- Prefetch only pre-seeks the first loop layer.
- The per-ratio override still applies to the whole background (it is not per clip).
- Playback direction (reverse and ping-pong) is the next sub-phase; see Docs/backlog.md.
- Transitions other than a hard cut.
- Markers as a trigger for cuts (3c).
- Editing individual cuts (moving or deleting single cuts).
- **Still to be verified by the user** with the manual checklist: the preview hitch at a cut, and that export matches the preview at a cut. These have not been measured in automated tests.
