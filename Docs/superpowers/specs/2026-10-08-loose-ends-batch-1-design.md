# Loose ends, batch 1 - design

Status: approved scope, written for the record. Date: 2026-10-08.

The user chose items 1 to 4 from the loose-ends list after Phase 4 (stems) was merged. Decisions made with the user: video seek cost gets the cheap fix now (measure real footage later, the bigger WebCodecs decode path only if a real render is slow); the text nudge becomes a new dial. `Docs/Josh-Update-Ideas.md` is the user's own idea list for later and is not part of this work.

## 1. Energy curves lead the drum hits (items: reaction timing)

The low, mid and high energy curves (`analysis/energy.ts`) are smoothed with a centred 80 ms moving average and indexed at the window centre, while drum hits are timed with the onset convention (`onsetTime`, the end of the first window that contains the onset). A rise therefore shows about 40-50 ms before the matching hit. Fix: smooth causally (trailing window) and set `t0` to the onset convention so a Low-energy mapping peaks with the kick instead of ahead of it. Same for the stem level curves (`analysis/level.ts`) so Bass level lines up with the drum lane. Acceptance: on a synthetic kick track the time of the low-energy peak is within about 20 ms of the kick hit time (it was 40-50 ms early).

## 2. Text swap counts bars from the clip start

`reactionAt` counts bars from `tempo.offset` in song time, so a clip that does not start at the song's first bar can open on an alternate line. Fix: count bars (and kicks) from the clip start, so the first bar of every clip shows the title and then steps. `reactionAt` gains a `clipStart` argument (default 0, so existing callers and tests are unchanged); `frameState` passes the clip window start. Acceptance: for any clip start, the title shows for the first bar (or the first counted kick) and the line changes on the following bar lines.

## 3. Waveform response also changes thickness

The Waveform response dial currently only scales bar height. It will also scale thickness: bar width, line width and dot radius grow by half the dial's gain increase (for example gain 2 gives 1.5x thickness), clamped so shapes stay inside their box. `LayoutInput.waveform` gains `thickness` (default 1); `waveformCmds` takes it; every layout passes it through. With no reaction nothing changes (thickness 1).

## 4. Text nudge dial

A sixth dial, `textNudge`, in the Direct tab ("Text nudge"): on its mapped source the text block lifts up by a few percent of the frame height and eases back. `DialId` gains `'textNudge'`; `DIAL_SCALE.textNudge = 0.03` and `DIAL_LIMIT.textNudge = 0.05` (fractions of the frame height); `FrameState.textNudge` is the clamped fraction; layouts shift the block they position (the one placed with `positionY`, together with the elements that move with it) up by `nudge * height`; waveform and background are unaffected. Existing presets are unchanged (the dial starts with no mappings); the loader and enum exhaustiveness guards accept the new dial.

## 5. Video background seek cost (cheap fix)

Each export frame over a video background seeks the video element, which decodes from the previous keyframe (10-92 ms per seek with sparse keyframes). When the export frame rate is higher than the footage's, consecutive frames fall inside the same source frame. Fix: measure the source frame rate when a video is imported (`MediaItem.sourceFps`, measured while the page is visible by briefly playing the muted video and reading two consecutive `requestVideoFrameCallback` media times; `null` when it cannot be measured, for example in a hidden tab or a timeout), and in `VideoSource.frameAt` remember the last source frame index per element slot (`idx = floor(mediaTime * sourceFps + 1e-6)`); skip the seek when the index is unchanged and the element is not seeking and is ready (`readyState >= 2`). Unknown fps means always seek, as today. The remembered index is cleared by `dispose()` and whenever preview code moves the element (`syncPreview`, `prefetchBackground`). Acceptance: a fake-element test shows 1 seek per 2 frames for a 60 fps export over 30 fps footage, a seek on every frame for 30 over 30 and for unknown fps, and a re-seek after a preview move; export output for images and for 30-over-30 video is unchanged. The larger fix (decoding video directly with WebCodecs) stays a documented follow-up, to be done only if a real render over real footage is measured slow.

## Testing

Unit tests per item as above; all existing tests unchanged and green; browser checks for the Direct tab card and the preview; the manual checklist gains: Low energy to Zoom lands on the kick, a clip starting mid-song begins on the title, Waveform response thickens bars, Text nudge lifts text on a kick, a 60 fps export over 30 fps footage is faster than before.
