# Phase 2 (Analysis) — Design

Date: 2026-10-04
Builds on: `2026-10-04-phase-1-foundation-design.md` (merged to `master`). Source documents: `Docs/PRD/Beat-Reactive Music Video Maker — PRD.md` (Audio analysis, Timeline and marker editor, Phasing), the NASA Punk × Braun style guide and UI kit.

## Scope

Phase 2 adds automatic tempo, beat grid, drum hit and section detection, shown on the timeline, with tempo correction tools and bar-snapped clips.

**PRD acceptance criterion for Phase 2:** BPM, beat grid, drum hits and section suggestions appear on a basic timeline for the user's own tracks, with halve and double tempo correction available.

**In Phase 2**
- Analysis of the final mix only, in a Web Worker, with progress. It never blocks loading, previewing, scrubbing or exporting.
- One constant tempo per track (4/4 assumed), with a confidence value and alternative tempos.
- Beat and bar grid drawn on the timeline (None, Bars or Beats).
- Drum hit lanes (kick, snare, hats) from the mix, with a per-lane Mute that hides that lane's ticks.
- Section suggestions: bar-aligned bands with a guessed label, displayed read-only.
- Tempo tools: Half, Double, Set BPM (type a value), Grid offset nudge (Earlier / Later), Re-analyze.
- Clips snap to whole bars: the start snaps to a bar line and 15 s / 30 s / 60 s become the nearest whole number of bars.
- The Text panel's Tempo field follows the detected BPM until the user types in it.

**Not in Phase 2:** stems (Phase 4), editing, moving, relabeling or deleting hits and sections (Phase 3), markers, mappings and section looks (Phase 3), tap tempo, a metronome click, key detection, time signatures other than 4/4, tempo changes within a track.

## Decisions made with the user

| Topic | Decision |
| --- | --- |
| Tempo model | One constant BPM per track. The user's reference tracks confirm it: Get Weird is 140 BPM and Shut The Whole World Out is 148 BPM; neither changes tempo. Get Weird has stops and restarts (beat, bass and synth drop out for vocals) and style changes on top of a steady tempo. |
| Stems | Mix only in Phase 2. The analysis input is a mono signal, so a drum stem can feed the drum lanes in Phase 4 without redesigning the pipeline. |
| Detection library | Write the detection in TypeScript (no Essentia.js). Reasons: constant tempo makes grid fitting robust; drum hits need per-band onset code anyway; no AGPL-3.0 obligation if the tool is hosted publicly later; no multi-megabyte WASM. Fallback: if the spike cannot hit 140 and 148 on the reference tracks, evaluate Essentia.js (AGPL) and ask the user before adopting it. |
| Tempo tools | Half/Double (required), Set BPM, Grid offset nudge. No tap tempo. No metronome click. |
| Clip lengths | Snap to whole bars. A "30s" clip at 140 BPM is `round(30 × 140 ÷ 240)` = 18 bars (about 30.9 s). File names keep the label (`…_30s.mp4`). Full song is unchanged. |
| Reference tracks | `Docs/Sample Tracks/` (git-ignored, user's audio, never committed): "Untitled-441 - Get Weird" (full mix, wav and mp3, stems) and "Untitled-455 - Shut The Whole World Out" (full mix and stems). Used for the accuracy check only. |

## Data model

Added to `Project` (user-editable, will be saved in Phase 4):
```ts
interface Tempo { bpm: number; offset: number } // offset = seconds from track start to beat 1 of bar 1, in [0, barLength)
// Project.tempo: Tempo | null   (null until detection finishes or the user sets a BPM)
// Project.text gains `tempoAuto: boolean` (true until the user edits the Tempo text field)
```
Derived, not stored: `barLength = 4 × 60 / bpm`; beat and bar times are pure functions of `Tempo` (`beatTimes(tempo, from, to)`, `barTimes(...)`, `nearestBar(tempo, t)`), so every tempo edit is instant and needs no re-analysis.

Analysis output (kept in the app store, not in `Project`; recomputed when audio is loaded):
```ts
interface Hit { t: number; strength: number }            // seconds, 0..1
type SectionLabel = 'intro' | 'verse' | 'build' | 'chorus' | 'drop' | 'break' | 'outro';
interface SectionGuess { start: number; label: SectionLabel; confidence: number } // runs to the next start or the track end
interface AnalysisResult {
  detected: { bpm: number; offset: number; confidence: number; alternatives: { bpm: number; score: number }[] };
  hits: { kick: Hit[]; snare: Hit[]; hat: Hit[] };
  sections: SectionGuess[];   // raw boundaries; snapped to bars for display using the current Tempo
  durationSec: number; analysisMs: number;
}
```
`Project.tempo` is initialised from `detected` when analysis completes (unless the user already set a BPM). Re-analyze replaces `detected` and, after a confirmation if the user edited the tempo, `Project.tempo`.

## Analysis pipeline (worker, mix only)

1. **Prepare (main thread):** downmix to mono and resample to 22,050 Hz with an `OfflineAudioContext`; transfer the buffer to the worker (`postMessage` with transferable).
2. **Spectrum:** STFT, 1024-sample frames, 256-sample hop (about 11.6 ms). Three bands: low (30–150 Hz, kick), mid (200–3000 Hz, snare and clap body), high (6–11 kHz, hats).
3. **Onset envelopes:** per band, log-compressed spectral flux (sum of positive frame-to-frame increases), smoothed lightly.
4. **Tempo:** combine low and mid envelopes, autocorrelate over lags for 60–200 BPM, score candidates with a comb that also credits half and double time, apply a mild prior toward 80–180 BPM, take the best candidate. `confidence` = how much the best score stands out from the runner-up and the noise floor; `alternatives` lists the next candidates (this is where half and double come from). BPM is refined to 0.1 BPM by a local search over the fit of the grid to the envelope.
5. **Offset and downbeat:** for the chosen BPM, search the phase that maximises the onset sum along the grid; then pick which of the four beats is beat 1 of the bar by the highest low-band (kick) energy sum. The downbeat guess can be wrong, which is what Grid offset nudge is for.
6. **Drum hits:** peak-pick each band's envelope with an adaptive threshold (local median plus a multiple of the median absolute deviation over about a second) and a minimum spacing of 40 ms. `strength` is the peak height normalised to the band's 95th percentile. Bands are lanes: low is kick, mid is snare, high is hat. A mid peak within 25 ms of a kick is suppressed unless it is at least as strong, normalised, as the kick peak, so kicks do not create phantom snares.
7. **Sections:** summarise each bar (using the detected tempo) as a feature vector (mean log band energies, spectral centroid, onset density, loudness), z-normalise, build a cosine self-similarity matrix, run a checkerboard-kernel novelty curve (kernel about 8 bars), and take peaks with a minimum spacing of 4 bars. Boundaries are bar lines. A run of near-silent bars becomes its own `break` section, which is how the stops in Get Weird appear. Labels are heuristic guesses: first section `intro`, last `outro`, the loudest and most low-end-heavy sections `drop`, a section whose loudness rises across its length `build`, quiet low-end-light sections mid-track `break`, high-energy sections that recur (high similarity to another section) `chorus`, everything else `verse`. Each label carries a confidence.

Progress is reported per stage (decode and resample, spectrum, tempo, hits, sections). Loading a new track terminates any running worker.

**Performance target:** analysis of a 4-minute track in about 10 seconds or less on the user's machine, measured in the first task.

## UI

(Approved mockup: `.superpowers/brainstorm/*/content/phase2-ui-v1.html`.)

**Tempo group, at the top of the Audio tab:** large BPM readout; confidence meter (segmented bar) with a status square (green when confidence is high, gold with a "Check the tempo" hint below about 60%); Half and Double buttons that show the result, for example "Half (70)"; Set BPM field with Apply (accepts 40–300, rounded to 0.1); Grid offset with Earlier and Later (10 ms steps, Shift for 1 ms) and a signed readout; Analysis progress bar and Re-analyze. Text labels only, no icons.

**Timeline:**
- A Grid toggle (None, Bars, Beats) draws faint lines over the MIX waveform (bar lines use `--viz-grid-bar`, beat lines `--viz-grid-beat`).
- A SECTIONS lane shows bands coloured by label (intro `--viz-section-intro`, build `--viz-section-build`, drop `--viz-section-drop`, others from the same token family) with an uppercase 14 px label.
- KICK, SNARE and HATS tick lanes using `--viz-lane-kick`, `--viz-lane-snare`, `--viz-lane-hat`. Each lane has a Mute toggle that hides its ticks (view-only in Phase 2).
- The timeline area grows to fit the lanes (minimum height increases) and scrolls vertically if the window is short.
- All timeline labels are 14 px minimum.

**Clip window:** the grip label reads in bars (for example "CLIP bar 9 → 17"). The seconds readout stays in the bar above the preview. The clip start snaps to bar lines while dragging.

## Clip, transport and export changes

One helper replaces the clip-window arithmetic that Phase 1 copied into several places: `clipWindow(project, trackDuration): { start: number; duration: number }`. With a `Tempo` it returns a bar-snapped start and a whole-bar duration for 15 s, 30 s and 60 s (at least one bar; never longer than the track); without a `Tempo` it behaves as Phase 1 (whole seconds). `frameState`, `useTransportSync`, the timeline, the preview bar, the Audio panel and the exporter all call it. Changing BPM or offset re-snaps the clip start to the nearest bar and recomputes the duration. Exported audio and video use the bar-snapped window, and the fade-out applies to its end.

The Text panel's Tempo field is set to `"<bpm> BPM"` whenever the tempo changes while `text.tempoAuto` is true; typing in the field sets `tempoAuto` to false.

## Error handling

Analysis never blocks the app.
- Silence, files shorter than 8 seconds, a worker crash or a timeout: a warning notice ("Couldn't detect tempo. Type a BPM.") and the grid stays hidden until a BPM is set. The rest of the app keeps working and clips use whole seconds.
- Low confidence: gold status and hint; detection results are still shown.
- Invalid Set BPM input (outside 40–300 or not a number): the field shows the kit's error state and the tempo is unchanged.
- Loading a new track, or leaving the page, terminates the worker.

## Testing

- **Unit tests (generated audio, run anywhere):** click tracks at 100, 128, 140 and 148 BPM with different offsets; a half-time feel; a track with a stop in the middle (the grid must stay locked after the restart); separate kick, snare and hat bursts landing in the right lanes; a kick not producing a phantom snare; an energy step producing a section boundary at a bar line; a near-silent bar run becoming a `break`.
- **Pure tempo math:** `beatTimes`, `barTimes`, `nearestBar`, Half, Double, nudge, Set BPM validation, bar-snapped durations (30 s at 140 BPM is 18 bars; never below one bar or above the track), and the unchanged Phase 1 fallback when `Tempo` is null.
- **Store tests:** tempo edits re-snap the clip; `tempoAuto` behaviour.
- **Real-track check:** a local script (not part of the unit suite) decodes the tracks in `Docs/Sample Tracks` if present, runs the analyzer in Node, and prints BPM against the expected 140 and 148, hit counts per lane and the section boundaries with labels, for the user to review. It skips cleanly when the folder is missing.
- **First task, as in Phase 1:** a spike that measures analysis time on a 4-minute track and reports the BPM, offset, hit and section results on both reference tracks. This is the gate for the library decision.

## Acceptance criteria

1. Loading Get Weird and Shut The Whole World Out detects 140 and 148 BPM (within 0.5 BPM) without manual correction, or Half, Double or Set BPM fixes it in one action.
2. The kick lane's ticks sit on the beat grid on both tracks; after at most one nudge the grid lines up with the downbeat.
3. Sections show sensible bars on both tracks, including the stops in Get Weird, with guessed labels.
4. A 30 s clip exports as a whole number of bars with the start on a bar line, audio and video in sync, and the exported file length matches the bar count.
5. Analysis shows progress, does not freeze the UI, and a failed analysis leaves the app fully usable.

## Open items

- Confirm the analysis-time target (about 10 s for 4 minutes) after the spike.
- Whether the library decision holds after the spike (own detection versus Essentia.js).
- Exact section label heuristics and thresholds will be tuned on the two reference tracks; the user reviews the results and may adjust.
- Which beat is "beat 1" is a guess; nudge is the correction. Revisit if the guess is wrong often.

## Spike result (2026-10-04, first measurement, no tuning)

`npm run analyze:samples` on the full mixes in `Docs/Sample Tracks` (22,050 Hz mono, own detector).

| Track | Detected BPM | Expected | Confidence | Analysis time | Hits (kick / snare / hat) | Kicks within 40 ms of the grid |
| --- | --- | --- | --- | --- | --- | --- |
| Untitled-441 - Get Weird (137 s) | 140.0 | 140 | 76% | 1.3 s | 879 / 268 / 329 | 23% (median 102 ms) |
| Untitled-455 - Shut The Whole World Out (172 s) | 146.8 | 148 | 85% | 1.6 s | 1338 / 238 / 370 | 20% (median 102 ms) |

Reading: analysis time is far under the 10 s target. Get Weird's BPM is right; Shut The Whole World Out is 1.2 BPM low (a 0.8% error drifts the grid by about 1.4 s over the track). The kick lane has about 2.7 hits per beat (879 kicks against roughly 320 beats), and its alignment to the grid equals random (a quarter-beat median is about 107 ms), so on real music the low band fires on bass notes and sub-bass movement as well as kicks. Sections: 11 for Get Weird and 10 for Shut The Whole World Out, plausible but not yet checked against the user's knowledge of the tracks.

### After tuning against the Drums stems (Task 6b, 2026-10-04)

Measured with `npm run analyze:samples`: the same detector runs on each track's Drums stem and its hits are the reference for the mix (tolerance 40 ms; a proxy for ground truth, used only by the local dev script).

| Track | BPM mix / stem / expected | Kick P / R | Snare P / R | Hat P / R | Hits (kick / snare / hat) | Kicks within 40 ms of the grid | Analysis (per 4 min) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Get Weird, before | 140 / 140 / 140 | 0.18 / 0.69 | 0.50 / 0.66 | 0.46 / 0.87 | 879 / 268 / 329 | 23% | 3.0 s |
| Get Weird, after | 140 / 140 / 140 | 0.72 / 1.00 | 0.51 / 0.67 | 0.46 / 0.87 | 100 / 275 / 329 | 75% | 2.7 s |
| Shut The Whole World Out, before | 146.8 / 146.8 / 148 | 0.44 / 0.66 | 0.75 / 0.61 | 0.59 / 0.79 | 1338 / 238 / 370 | 20% | 2.6 s |
| Shut The Whole World Out, after | 146.8 / 146.8 / 148 | 0.79 / 0.93 | 0.75 / 0.61 | 0.59 / 0.79 | 191 / 239 / 370 | 28% | 2.6 s |

Approach (kick lane only; tempo, snare and hat unchanged): the kick envelope is the low band's linear-magnitude flux (only loud low attacks count; log flux made a snare's quiet low body and every bass note look like a kick), weighted by a saturating mid-band click term; peaks must also show a 6 dB rise in the 100-165 Hz punch band over the preceding ~80 ms (a sustained or sub bass does not re-attack there) and reach within 12 dB of the track's loud low level. The baseline stem reference was itself polluted (on Get Weird a quarter of its "kicks" were the halftime snare), so the kick counts dropped on both sides; a fixed stem-kick check independent of the detector gives P 0.65 / R 0.93 (Get Weird) and P 0.80 / R 0.62 (Shut The Whole World Out).

Tempo: Shut The Whole World Out does not have a constant tempo. Local grid fits on its Drums stem give about 146.7 BPM from 0:18 to 1:10, a gradual rise to about 148.9 by 2:12 (the long drop averages about 148), then about 146.5-147.5 for the last section. Every whole-track fit tried (finer phase step, wider refinement, an onset function built from the detected kick and snare hits, stem instead of mix) returns 146.75, so the "148" target is the drop's tempo, not a property of the whole track. A single grid cannot follow it (the spec excludes tempo changes); Set BPM to 148 aligns the drop but drifts in the first half.

Remaining weaknesses: the snare lane still fires on many kicks' clicks (stem snare and kick lanes overlap); hat precision is about 0.46-0.59; kicks masked by a loud bass with no visible click are missed (about a third of Shut The Whole World Out's stem kicks by the fixed check); quiet kicks more than 12 dB below the loudest are dropped by design.

## Deviations and follow-ups

Recorded at the Phase 2 acceptance pass.

1. **Tempo model.** One constant tempo per track. The user chose this at the Task 6b gate even though Shut The Whole World Out drifts 146.7 -> 148.9 -> 146.5 BPM. Set BPM plus a grid nudge is the correction; a tempo map is out of scope.
2. **Downbeat.** The downbeat is chosen from the low-band onset rise (not spectral flux or an energy peak). Confidence is scaled down for very short inputs.
3. **Drum lanes.** Classification is by spectral balance: a snare needs mid >= high, a hat needs high >= mid. The kick lane uses linear low-band flux with a click weight, a 6 dB punch rise and a 12 dB level gate. All of this was tuned on the two reference tracks plus synthetic audio, so other material (sub-only 808 kicks, dense mid sections, very dynamic tracks, fast kick rolls) may need retuning.
4. **Section labels.** Labels come from percentile-relative heuristics and are guesses. The first section is always `intro`, quiet verses may read as `break`, and builds are judged by loudness slope only.
5. **View-only controls.** The timeline grid and the lane Mute buttons only affect the view; they do not change the audio or the export.
6. **Review-found fixes to the plan's own code.** Confidence runner-up bug, downbeat measure, phantom snare/hat classification, silent bars distorting section features, encoding glitches, and `.tl-over` overlay positioning.
7. **Known gaps carried forward.** Lane/overlay border offset of 1-2 px; lanes are not scrubbable; the level gate is untested on dynamic tracks; `vite-node`, used by the sample script, is only a transitive dev dependency of Vitest.

- Known limitation: a lone start-up transient on a rhythm-free tone (for example a constant sine) can produce a spurious tempo at low confidence (about 0.46 for a 220 Hz sine in testing). It is only visible as low confidence (gold status and "CHECK THE TEMPO"); the user corrects it with Set BPM. A tempo with no onset information at all is rejected (analysis fails with a notice).
