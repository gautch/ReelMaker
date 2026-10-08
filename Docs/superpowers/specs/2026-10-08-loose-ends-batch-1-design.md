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

## Deviations and measurements

Written after implementation (Tasks 1 to 5). Where this section differs from the sections above, this section is what was built.

### 1. Energy and level timing

- Smoothing is a trailing (causal) 40 ms average, not the 80 ms first planned. `buildEnergy` sets `t0 = ONSET_DELAY_SAMPLES / sampleRate` (the onset convention); `buildLevel` sets `t0 = window / sampleRate` (end of its 50 ms window).
- Measured on the synthetic kick track, median offset against the detected kick (peak / rising edge, seconds): old centred 80 ms +0.017 / -0.029; trailing 80 ms +0.070 / +0.023; trailing 60 ms +0.046 / +0.012; trailing 40 ms (chosen) +0.023 / 0.000; trailing 20 ms +0.023 / 0.000. Level step response: -0.035 s before the fix (rose early), +0.010 s after.
- The "peak within 20 ms" acceptance could not be met literally: the raw log-energy peak itself sits about 0.023 s after the onset frame. The rising edge is the alignment measure (it no longer shows before the hit), and the tests assert peak in [0, 0.03] s and edge in [-0.01, 0.02] s. The old measured -40..-50 ms peak offset was not reproduced (the clipped curve has a plateau); the early rise showed on the edge.
- `npm run analyze:samples` gave identical precision, recall and BPM before and after. One failure exists in both runs and is not from this work: Shut The Whole World Out reads 146.8 BPM against 148.

### 2. Clip-relative bars

- `reactionAt` and `swapCount` take `clipStart = 0`; bars are `max(0, floor((t - clipStart) / barLength))` and kicks before `clipStart` are skipped (the 0.4 s gap is kept). A kick within 50 ms of `clipStart` (either side) is the opening kick: it keeps the title and starts the 0.4 s gap but is not counted, so a bar-snapped clip start on a downbeat kick does not flash the title for 0-1 frames. `frameState` passes the window start.
- Bars are now counted from `clipStart` instead of `tempo.offset`. The result is identical when the offset is 0 or the clip start is bar-snapped. The Direct tab meter loop passes the same clip start (the clip window start) for consistency.

### 3. Waveform thickness

- `scene.ts` passes `thickness = 1 + (waveGain - 1) * 0.5`; all 9 layouts pass it through (`LayoutInput.waveform.thickness`, optional, default 1).
- Clamps: bar and mirror width to 0.95 of the bar pitch; dot radius to 0.48 of the spacing; radial line width to the larger of the base width and the arc pitch. Wider bars stay centred on their thickness-1 slot (clamped inside the box). Layout snapshots are unchanged.

### 4. Text nudge

- Built as specified (`DIAL_SCALE.textNudge = 0.03`, `DIAL_LIMIT.textNudge = 0.05`, `FrameState.textNudge` clamped to 0..0.05, `LayoutInput.nudge`). Helpers `nudgePx` and `shiftBlock` in `layouts/helpers.ts`. The Direct tab card needed no UI code beyond the `DIALS` entry.
- The spec said the waveform is unaffected; that holds except where it lives inside what is lifted. Per layout:
  - Poster, Headline, Editorial: text lifts; the waveform stays.
  - Minimal: title and rule lift; the waveform and the meta line under it stay (with waveform "none", everything lifts).
  - Vinyl 16:9: text column lifts; record and radial waveform stay.
  - Vinyl 9:16: the whole stacked block lifts (record, radial waveform and text), because text alone would hit the disc.
  - Spec sheet: small caps, title and rule lift; waveform, time labels and the meta line stay. The bracket frame stays fixed (it never followed Position and also frames the waveform). The lift is clamped to the space between the text top and the frame top (12U margin), so the text stays inside the frame even at Position top and maximum nudge (review fix).
  - Caption box and Waveform card: the whole box or card lifts, including the waveform inside it.
  - Plain caption: all text lifts.
  - Letterbox: only the top-bar title lifts; bars, bottom meta and waveform stay. At maximum lift the title stays inside the bar in both ratios.
- Browser check on a synthetic 140 BPM kick track (Spec sheet 9:16, 1280 px tall preview): at a kick the meter read 97% and the text top row rose 38 px (expected 37.4); between kicks the lift fell with the meter (22 px at 56%).

### 5. Video seek skipping: final rule differs from the plan

The first version (`idx = floor(mediaTime * sourceFps + 1e-6)` on a rounded rate) was reviewed and found unsafe: it could skip a seek across a real frame boundary for NTSC rates, start offsets, variable rates and millisecond-rounded WebM times. Commit 62cf594 replaces it:

- At import, 8 presented frame times are measured (`requestVideoFrameCallback`, visible page only, 1.5 s timeout). The source is trusted only if all 8 times fit an exact whole-number rate within 0.1 ms: `times[0] + i / fps`. Then `MediaItem.sourceFps` (integer) and `sourcePhase` are stored (and saved in `FileRef`; the loader accepts an integer fps 1..240 and a phase in [0, 1/fps)). Otherwise `sourceFps` is null and every frame seeks.
- Not trusted, so always seeking: NTSC rates (29.97, 59.94, 23.976), variable frame rate, millisecond-rounded WebM times (including MediaRecorder output), dropped presentations, and any import in a hidden tab.
- At export a time gets a frame index only if it is at least 0.1 ms from both predicted boundaries. A seek is skipped only when the new time and the last recorded seek target share an index, the element's current time still has that index, and the element is not seeking and has `readyState >= 2`. A seek is recorded only if it landed within 1 ms of its target and inside that frame.
- Consequence for the acceptance test: with zero phase (zero frame offset), a 60 fps export over 30 fps footage still seeks on every frame (every other export time falls exactly on a boundary and is ambiguous). The saving appears with a non-zero phase (31 seeks for 60 frames) or at 120 fps over 30 (60 seeks for 120 frames). 30 over 30 and unknown rates seek every frame, as before.
- Measurements (hidden browser pane, generated WebM, so weak): 3 s at 60 fps with a forced rate of 30 went from 181 to 91 seeks, but time per frame fell only from about 42 ms to about 35 ms (about 18 percent). Chrome already seems to make a same-frame seek fairly cheap. A real measured rate could not be observed in a hidden pane, and the output check (120 frames hashed with and without skipping, identical) was weak because the recorded clip had few distinct pictures. That was the first version; the final rule was verified by unit tests only.
- Real-footage benefit is unmeasured. Check in a visible tab: the soak page Media line should read "source N fps" for a clean MP4 (or "unknown fps" when not trusted), and compare export times in the soak or export log.
- Known limit: a file steady over its first 8 frames that becomes variable later is not detected. A video import can take up to 1.5 s longer when the page is visible but frame callbacks do not fire.
- Other changes: `VideoSource` is exported for tests; `forgetFrames()` runs in `syncPreview`, `prefetchBackground`, `dispose` and when the file or grid changes; the soak Media line prints the measured rate.

### Follow-ups

- WebCodecs decode of video backgrounds remains the real fix for slow video renders; do it only if a real render over real footage is measured slow.
- Per-layout nudge tuning (for example whether the Spec sheet bracket frame should lift, or the Minimal and Vinyl splits).
- Thickness limits per waveform style.
- Prove that a seek exactly on a presentation time shows that frame in Chrome; boundary times could then be allowed, giving the 60 over 30 saving at zero phase.
- Trust more sources (NTSC, VFR) with a per-frame time table from the container instead of a fitted rate.
