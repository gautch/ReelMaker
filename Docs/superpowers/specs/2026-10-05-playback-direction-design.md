# Playback direction - design

Status: draft for user review. Date: 2026-10-05.

Follows Phase 3b (Cuts). Origin: `Docs/backlog.md` ("Background video playback direction driven by a Reaction source"). The user chose: flips on events (same trigger list as Cuts), the existing loop crossfade at both ends, speed fixed at 1x.

## Goals

- Reverse and re-forward the background video at chosen moments (beat grid or drum hits), with a minimum gap.
- Preview and export stay frame-identical: the video position is a pure function of `(project, analysis, t)`.
- With Direction off, behaviour is exactly today's.

## Non-goals

Speed changes (slow motion, scratching), a continuous source driving direction (for example Low energy above a threshold), bounce at the ends, per-section directions (arrive with section looks in 3c), images (they ignore direction).

## The rule

The video starts forward at the start of the clip window. Each **flip moment** toggles the direction. Flip moments come from the same trigger list as Cuts: Beat, 2 beats, Bar, 2 bars, 4 bars, Kick, Snare, filtered by a minimum gap.

The video's position is the running total of signed time:

- Split `[origin, t]` at the flip moments. Segments alternate forward, reverse, forward, ... (starting forward at the clip start). `position(t) = sum of (+length for forward segments, -length for reverse segments)`.
- **Keep running** (cuts playback mode): `origin` = clip window start. The position is the same for every clip in the pool.
- **Restart at each cut:** `origin` = the last cut (or the clip start before the first cut); the direction at that moment is the global direction (the number of flips since the clip start, mod 2), so a clip that appears during a reverse stretch starts playing backwards from its beginning. Its position is the signed time since the cut, starting at 0.
- Without cuts the fallback single background uses Keep running.

**Ends of the video.** The signed position feeds the existing loop logic (`media/loop.ts`) in both directions: past the end wraps to the start with the existing 0.5 s crossfade; before the start wraps to the end with the same fade. In reverse, layer time is mapped as `length - (position mod length)` (so the crossfade overlap is symmetrical). Forward playback is unchanged.

Position can be negative (reverse from the start): it is folded into `[0, length)` by the loop mapping.

## Data

`project.direction`:

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `enabled` | boolean | false | off = today's behaviour |
| `every` | same union as `Cuts['every']` | 'bar' | what triggers a flip |
| `minGap` | number (seconds) | 1.0 | flips closer than this to the previous kept flip are dropped |

## Code

- Extract the trigger logic from `cutTimes` into a shared pure function `triggerTimes(every, minGap, analysis, tempo, from, to): number[]` (same rules, same tolerances, same guards: window `from + 1e-9 < t < to - 1e-9`, greedy gap filter starting at `from`, bad tempo returns `[]`). `cutTimes` becomes `cuts.enabled ? triggerTimes(cuts.every, cuts.minGap, ...) : []`. Existing Cuts tests must stay green.
- New `app/src/direction/clock.ts` (pure):
  - `flipTimes(direction, analysis, tempo, from, to)` = `direction.enabled ? triggerTimes(...) : []`.
  - `signedPosition(flips: number[], origin: number, t: number): number` - the running total described above (the direction starts forward at `origin` for this function; callers handle the global direction for Restart by passing an `initialDirection: 1 | -1`).
  - `directionAt(flips, from, t): 1 | -1`.
- `backgroundAt` (cuts/schedule.ts) gains an optional `flips` argument: `layerTime` is replaced by `signedPosition(...)` as above. The result's `layerTime` may be negative or larger than the clip length; the media layer maps it with the loop logic. With no flips, behaviour is unchanged.
- `media/loop.ts`: `loopLayers(t, length, fade)` accepts negative `t` (folds it into the cycle) and a `reverse: boolean` flag so the crossfade mapping is symmetrical; existing forward tests unchanged.
- `media/sources.ts`: `previewLayers(item, layerTime, playing, reverse)` - when `reverse` is true the element is kept paused and seeked to the layer time every frame (browsers cannot play backwards smoothly); `playing` forward behaves as now. `prefetchBackground` handles the direction at the upcoming time. Export (`exportLayers`) already seeks every frame and needs only the new layer time.
- Plan inputs (analysis, tempo, window) are the same as Cuts, so preview and export build the same flip list.

## UI

Background tab, a **Direction** group under Cuts, shown when a video is the selected background or any pool clip is a video:

1. "Flip direction" switch.
2. "Flip every" picker (same options as Cuts) and "Minimum gap" rail slider 0.2 to 4 s, step 0.1.
3. Summary line ("a flip about every 1.7 s") and the same notes as Cuts when the tempo or analysis is missing.
4. A hint: "Reversed sections of long videos may look steppy in the preview; the export is exact."

Timeline: a thin **FLIPS** lane under the CUTS lane (or under SECTIONS if cuts are off) with ticks at the flip moments and a light tint over the reverse stretches. Only shown while Direction is on.

## Performance

- Flip schedule computed once per input change (memoised planner pattern from `cuts/plan.ts`), `signedPosition` is a binary search plus a prefix-sum lookup per frame (precompute cumulative signed lengths per flip).
- Preview: a seek per frame while reversed. Measure on real video and report how it feels (a decision point for whether a short pre-decoded reverse cache is needed later).
- Export: unchanged cost model (one exact seek per frame); the measurement against the 0.21x / 0.45x baselines is part of the checklist.

## Errors and edge cases

- No tempo (grid triggers) or no analysis (drum triggers): no flips, with a note.
- Images ignore direction; a pool mixing images and videos is fine.
- A video shorter than a flip stretch wraps with the crossfade; very short videos in reverse behave the same.
- Removing the last video hides the group but keeps the settings.

## Testing

- Unit: `triggerTimes` extraction keeps all Cuts tests green; `flipTimes`, `signedPosition` (no flips, one flip, several, minimum gap, origin after the first flip), `directionAt`, Keep running vs Restart positions, negative position folding and the reverse crossfade mapping in `loopLayers`, determinism in any evaluation order.
- Export-frame test (like the late-cut regression): a flip landing exactly on a 30 fps frame is reflected on that frame (use the same `+ 1e-6` tolerance).
- Existing tests and snapshots unchanged with Direction off.
- Manual checklist: flips land on the beat grid; reverse looks right in preview and export; no black frames at loop ends in either direction; preview steppiness acceptable on real video; export matches preview at a flip; export time against the baselines.

## Deviations and follow-ups

What was built differs from the design above in these ways.

- `loopLayers(t, length, fade)` takes a signed position and needs no `reverse` flag. Negative positions fold into the cycle, and the crossfade mapping is already symmetrical, so the flag the design called for was unnecessary.
- Position 0 and the reverse seam: every crossing of position 0 fades. When the signed position is between -fade and 0, the frozen first frame is blended with the tail of the clip over the fade length (alpha of the tail = -position / fade), the mirror of the forward wrap, so there is no hard seam. Positions within 1e-6 below 0 (flip-tolerance noise on exact export frames) are snapped to 0 so they show the head, not the end of the video.
- Clock composition: `direction/clock.ts` builds a `DirectionClock` (flip times plus cumulative signed lengths) and `positionAt(clock, t)` returns the signed video position with a binary search per frame. `backgroundAt` and `upcomingBackground` take the clock as an optional argument; with no clock behaviour is unchanged. Keep running uses `positionAt(clock, t)`; Restart uses the position minus the position at the cut, so it can be negative (a clip that appears during a reversed stretch plays backwards from its start).
- `triggerTimes` is shared: the trigger rule was extracted from `cutTimes` into `triggerTimes` in `cuts/schedule.ts`, and `flipTimes` calls it. Cuts and Direction therefore use identical rules, tolerances and guards.
- Direction group visibility: the group shows whenever the bin contains a video (not only when a video is the selected background or a pool clip, as the design said). The summary text comes from `summarizeFlips` in lowercase ("a flip about every 1.7 s") and the panel capitalises it.
- `el.seeking` guard: in reverse preview `sources.ts` skips a new seek while the previous one is still in flight, since restarting a seek every frame stalls the picture. The same guard also affects paused forward scrubbing, which can now lag by up to one seek.
- FLIPS lane: it draws a tint over the reverse stretches plus ticks at the flip moments, both from the same flip list (same token), via `visibleSpans` in `lanes.ts`.
- Module cycle: `cuts/schedule.ts` and `direction/clock.ts` import each other. This is safe because each uses the other only inside functions, never at module load. Optional follow-up: move the shared pieces (`cutIndexAt`, `triggerTimes`) into a leaf module.
- MediaRecorder WebMs import with an infinite duration. This importer issue predates this work and was seen in testing; it is not fixed in the importer, but `loopLayers` guards a non-finite length (a single layer at the non-negative position).
- The FLIPS lane is shown only when Direction is on and the bin contains a video, matching the Direction panel group.

Known minors and follow-ups:

- The hard-loop fallback in `loopLayers` is now bit-identical to the old formula for forward `t` (resolved).
- Reverse flicker on real long-GOP footage is unverified; judge it by hand on real video and record the video length and size.
- Re-check the 0.14 s low reverse sample on a clean MP4: it was measured on a cue-less MediaRecorder WebM with an infinite duration, not at the seam.
- Speed changes (slow motion, scrubbing).
- A continuous source driving direction.
- Bounce at the ends of the clip.
- Per-section direction (Phase 3c).
- A pre-decoded reverse cache, only if the preview turns out to be steppy on real video.
