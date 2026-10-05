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

- `frameState` gains `backgroundId: string | null` and `backgroundTime: number`; `previewLayers` / `exportLayers` take the item and the layer time they are told to show instead of choosing a single item themselves. Crop focus stays per media item, as today; the per-ratio override stays whole-background.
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
