# Phase 4c: Stems - design

Status: draft for user review. Date: 2026-10-06.

Phase 4 sub-phases: 4a Save and reopen (merged), 4b Full-song render at scale (merged), **4c Stems (this spec)**. After 4c the remaining loose ends from earlier phases are addressed.

## Decisions made with the user

- Stems add one **level per stem** as reaction sources (Drums, Bass, Vocals, Other level), not per-band energy per stem.
- When a drums stem is loaded, **tempo, beat grid and drum hits are detected on the drums stem**; a hand-set tempo is never replaced. Sections stay on the mix.
- Stems feed analysis, reactions and the waveform only; **exported audio always comes from the final mix** (PRD).

## Goals

- Load any subset of Drums, Bass, Vocals, Other stems, warn when their length does not match the mix.
- Cleaner rhythm detection with a drums stem; stem levels as reaction sources; a lane per stem on the timeline; the video waveform can be fed by a chosen stem.
- Stems are saved as file references in the project file and handled by Open / Relink.

## Non-goals

Per-stem energy bands, muting or editing stem lanes, editing stem hits, stems as exported audio, per-stem sections, stem-based section looks (3c), automatic stem separation.

## Stems in the store

- `StemId = 'drums' | 'bass' | 'vocals' | 'other'`.
- `StemState = { id, fileName, duration, sampleRate, buffer: AudioBuffer, peaks: Peaks, file: File, handle?: FileSystemFileHandle }`.
- Store gains `stems: Partial<Record<StemId, StemState>>`, `setStem(id, state | null)`, `clearStems()`; `applyLoaded` accepts stems; replacing the mix keeps stems (length warning recomputed).
- Length check (pure `stemLengthStatus(mixDuration, stemDuration)`): within 0.1 s is `'match'`; otherwise `'shorter'` or `'longer'` with the difference. Shorter stems read as silence after their end; longer ones are cut at the mix length. The warning text names the stem and both lengths.
- Memory: each stem buffer is held like the mix (about 60-90 MB per 4 minutes); buffers are dropped on Remove, replacing a stem, or applyLoaded without it.

## Analysis

- Worker request gains `stems?: { id: StemId; samples: Float32Array; sampleRate: number }[]` (mono mixdowns, transferred). The response gains `tempoSource: 'mix' | 'drums'` and `stemLevels: Partial<Record<StemId, LevelCurve>>`.
- `analyze(samples, sampleRate, onProgress?, stems?)`: with a usable drums stem (long enough, not silent, produces a tempo) the spectrum, `estimateTempo` and `pickHits` run on the drums stem; otherwise on the mix (`tempoSource: 'mix'`, with a notice when a drums stem was loaded but unusable). `detectSections` and `buildEnergy` always use the mix, with the tempo found above.
- `LevelCurve = { rate: number; t0: number; values: Float32Array }` (values 0..1), built by a pure `buildLevel(samples, sampleRate)`: windowed RMS (about 20 ms hop, 50 ms window), converted to a dB-like scale, normalised between the 10th and 95th percentile like `buildEnergy`, light smoothing (about 80 ms), zeros for a silent or constant stem; deterministic.
- Progress stages add `'stems'` ("Reading stems").
- Re-run: adding, replacing or removing a stem re-runs analysis (the existing controller path). A user-edited tempo (`tempoUserEdited`) is kept; an untouched tempo is replaced by the one from the new source. `AnalysisResult` gains `tempoSource`, `stemLevels`. The Tempo panel shows the source ("from drums stem" / "from the mix").
- Cost: roughly one extra detector pass for the drums stem plus a cheap level pass per stem.

## Reaction sources

- `SignalSource` gains `'drumsLevel' | 'bassLevel' | 'vocalsLevel' | 'otherLevel'`. `signalFn` looks up `analysis.stemLevels[stem]` (via `curveAt`); no curve gives `null` (the mapping contributes 0, like a phase source without tempo).
- The Direct tab source picker lists the four level sources only for loaded stems; a mapping that points at an unloaded stem is kept, shows "no stem loaded" on its row and contributes 0. Kick/Snare/Hat keep their names and use whatever hits the analysis holds (drum-stem hits when available).
- `sanitizeProject` / enums accept the four new source ids (the exhaustiveness guards in `project/enums.ts` must be updated and still pass).
- Presets are unchanged.

## Timeline

A **STEMS** group under the drum lanes: one thin waveform lane per loaded stem using that stem's peaks, same zoom, playhead and clip overlay as the mix lane; a show/hide chip (default shown when any stem is loaded); hidden when none are loaded. Labels Drums, Bass, Vocals, Other. No muting or editing.

## Video waveform source

`project.waveformSource: 'mix' | StemId` (default `'mix'`). Style tab: **Waveform source** segmented control (Mix plus loaded stems). Preview and export compute the clip's waveform levels from the chosen stem's peaks (`waveformLevels`) with the same Rest/Peak range; an unloaded or missing stem falls back to Mix. The loader validates the field (enum, default `'mix'`).

## Audio tab

A **Stems** group under the final mix: four rows (Drums, Bass, Vocals, Other), each with Choose (file picker with handle where available, hidden-input fallback), drag and drop onto the row, Remove, and a status line (file name, length, "matches the mix" or the warning). A **Clear stems** button when any is loaded. Loading is disabled during export.

## Saving and relink

- `FileRef.role` gains `'stem'` with a `stem: StemId` field; the loader accepts at most one `stem` ref per stem id, drops unknown stem ids, and ignores stems for ids with no valid ref. Old files without stems load unchanged.
- `serializeProject`, `buildSerializeInput`, `resolveFiles`, `finishOpen` and the Relink panel treat stems like media: handles first, then name-and-size matching, Skip allowed (a skipped stem is simply not loaded), size mismatch needs confirmation. Opening decodes stems after the track.
- `applyTemplate` (Use a different track) clears stems (they belong to the old track).
- The session draft saves stem references the same way as media.

## Errors and edge cases

- Undecodable or silent stem file: a notice naming the stem; that stem is not loaded.
- Stem decoded while a new track loads: stems of the old track are cleared by `beginNewTrack` unless the user keeps them (default: kept with a length warning; "Clear stems" is one click).
- Very short or silent drums stem: mix fallback with a notice.
- Sample rates differ: each stem is analysed at its own rate; levels are on the mix's time axis via `t0`/`rate`.

## Testing

- Unit: `stemLengthStatus`; `buildLevel` (range 0..1, silence/constant, short input, determinism, loud/quiet sections); worker request/response with stems (drums-stem tempo and hits on a synthetic drums track versus the mix, fallback for silent/short stem, `tempoSource`, user tempo kept); `signalFn` for the four sources (curve found, missing curve gives null); the not-loaded rule in `reactionAt`; loader (stem refs: at most one per id, unknown ids dropped, waveformSource validated, round trip with stems); `matchFiles` unchanged; relink model with a stem row; enum exhaustiveness for the new sources.
- Browser (implementer): load synthetic stems in the Audio tab, check lanes appear and align with the mix lane, Direct picker lists the level sources only for loaded stems, waveform source switch changes the preview, save then open restores stems (with stubs for pickers as in 4a).
- Existing 679 tests unchanged and green.
- Manual (user): your Get Weird and Shut The Whole World Out stems: grid and hits from the drums stem line up better than from the mix; Bass level drives a visible effect; lanes look right; reopen a saved project and relink stems.

## Deviations and follow-ups

What was actually built and measured. Where this differs from the sections above, this section wins.

### Level curves (buildLevel)

- Hop 20 ms, RMS window 50 ms, so the curve rate is sampleRate / hop and t0 is half a window.
- Level in dB per window, then normalised between the 10th and 95th percentile of the stem's own values and clamped to 0..1.
- A flat guard: if the p95 - p10 spread is under 3 dB (silence or a constant tone) the curve is all zeros.
- Smoothed with an 80 ms moving average (prefix sums).
- Non-finite samples (NaN, Infinity) are treated as 0 when summing a window, so a partly corrupt stem cannot poison the rest of the curve (output stays finite, 0..1).
- Input shorter than one window gives an empty curve; an empty curve means the source has no signal (signalFn returns null).

### Analysis with stems

- The mix spectrum is always computed; energy and sections always come from the mix.
- A drums stem is usable when it is at least the minimum analysis length, its peak is at least 1e-4 and the tempo estimator finds a result on it. If usable, tempo and drum hits come from the drums stem and `tempoSource` is 'drums'. Otherwise the mix is used and the note "The drums stem could not be used (silent, too short or no clear beat); using the mix." is shown (the first stem note becomes a warning notice). "No clear beat" is wider than the original "silent or too short" wording.
- A failing buildLevel for one stem adds a note and skips that level only.
- Client side, each stem is converted to the analysis rate in parallel with the mix. A stem whose conversion fails is dropped with a note; analysis goes on.
- Progress weights: without stems the original weights are kept (spectrum 0-0.7, tempo 0.7-0.8, hits 0.8-0.9, sections 0.9-1.0). With stems present, spectrum takes 0-0.4 and a "Reading stems" stage takes 0.4-0.7 (the drums spectrum reports sub-progress); the later stages are unchanged. The weights live in `ui/panels/tempoView.ts`, which the plan did not list.
- Measured on the local sample tracks (scratch script with the drums stem, not `npm run analyze:samples`):
  - Get Weird (expected 140): mix 140 BPM, confidence 0.76; drums stem 140 BPM, confidence 0.91. Mix kicks versus stem kicks: precision 0.72, recall 1.0.
  - Shut The Whole World Out (expected 148): 146.8 BPM from the mix and from the drums stem, confidence 0.85 both. This is a known tempo-drift limit of the estimator, not something a stem fixes. Mix kicks versus stem kicks: precision 0.79, recall 0.93.
  - Synthetic 140 BPM, 30 s: mix and drums stem both 140.0, kick recall and precision 1.0.
  - Analysis takes about twice as long with a drums stem (Get Weird 1.4 s to 2.7 s, Shut The Whole World Out 1.8 s to 3.3 s). Four real stems have not been timed yet.
- A user-edited tempo is kept when a stem is added or removed (analysis re-runs without replacing the tempo).

### Store and dirty state

- `stems` is a `Partial<Record<StemId, StemState>>` (id, fileName, duration, sampleRate, buffer, peaks, file, optional handle). Every change makes a new object.
- `setStem(id, null)` for an absent stem and `clearStems()` with no stems return the same state (no change, no dirty flag, no re-render).
- Replacing the mix keeps the stems; opening a project replaces them. `showStemLanes` is a view toggle and is not part of dirty.
- Dirty baseline: `cleanStemFiles` (the File of each stem, not the buffers) is set by `markClean` and `applyLoaded`; dirty is true when project, name or media differ by identity or when `sameStemFiles(stems, cleanStemFiles)` is false (same ids, same File each). The session draft watcher includes stems in its dirty test, baseline-moved check and change check. `saveProject` snapshots stems, only treats the save as current if the stems are unchanged during the write, and otherwise keeps the session dirty with `cleanStemFiles` set to the written stems' files.

### Audio tab

- A Stems group under the mix with a short note, four rows (Drums, Bass, Vocals, Other), each with Choose/Replace, Remove, a status line and a drop target; plus Clear stems when any is loaded.
- Status text: "not loaded"; "name - m:ss" when no mix is loaded; "name - m:ss - matches the mix" within 0.1 s; otherwise the gold warning "Bass is 3:12 but the mix is 3:14." (when the two whole-second times would read the same, tenths are shown: "3:14.2" versus "3:14.0"). The same text is shown once as a warning notice when the stem is loaded.
- Non-finite durations count as a match (no warning).
- A stem load or removal re-runs analysis when a track is loaded (Clear stems runs it once). A stem that cannot be decoded gives an error notice and is not loaded; it never touches the mix or transport.
- Controls are disabled while exporting; drops on a disabled row are still default-prevented so the browser does not navigate to the file.
- The Tempo panel adds a line "from drums stem" or "from the mix".

### Timeline, Style and Direct

- Stem lanes: a STEMS heading and one read-only 26 px waveform lane per loaded stem under HATS, in stem order, with UPPERCASE labels (DRUMS, BASS, VOCALS, OTHER) to match KICK, SNARE and HATS (the spec text above says Drums, Bass, ...). Dimmed outside the clip like the MIX lane; no muting. A Stems chip in the header toggles them; chip and lanes only exist when a stem is loaded.
- Style tab: a Waveform source control (Mix plus the loaded stems). The saved `waveformSource` is never overwritten when its stem is not loaded; the effective source falls back to Mix and the control shows Mix. With no stems a hint points to the Audio tab. Preview and export read the same helper (`audio/waveSource.ts`); exported audio is always the mix.
- Direct tab: the source list gains Drums level, Bass level, Vocals level and Other level, offered only for loaded stems plus the row's current source. A row left on an unloaded stem level shows "no stem loaded" and reads zero. Known and short-lived: after a stem is removed, the old level curve stays in the analysis until the re-analysis finishes, so such a row can keep reacting for a moment.

### Save, open and relink

- Stems are saved as file refs only (no audio): `{ id: 'stem:<id>', role: 'stem', stem, name, size, type, lastModified }`, written after the track and before the media, in stem order. The loader forces the id to `stem:<id>`, so there is one ref per stem (the first wins), drops unknown stem ids, and rejects a media ref whose id starts with `stem:` (like the reserved id `track`). Stem ids never become media ids.
- `finishOpen` order: track, then the stems in ref order, then the media, then `applyLoaded` (so a late failure leaves the previous stems in place; real-store tests cover this). An unresolved stem counts toward "Opened with N missing"; an undecodable stem is dropped and named in "could not be read". The template path (Use a different track) decodes no stems, passes none and `applyLoaded` clears them.
- `decodeStem` decodes without touching the store or transport. Stem handles are stored on open and on save, so a reopen finds them without the Relink panel. A missing, size-different or unloaded stem makes the open lossy (the save handle is dropped).
- The Relink panel shows stem rows ("Drums stem") with Pick file and Skip; Locate folder resolves stems through the same candidate search. Skip is allowed for everything except the track. The footer reads "N clips and M stems will be left out".

### Other changes by the implementers

- `AnalysisResult` gained `tempoSource`, `stemLevels` and `stemNotes`; `LevelCurve` lives in `analysis/types.ts` (re-exported from `level.ts`) to avoid an import cycle.
- `ui/panels/tempoView.ts` changed (stage label and weights, above); its test was adjusted.
- `STEM_IDS` (model) and `STEM_ID_LIST` (project enums) are separate lists; a test pins them to the same members and order.

### Review fix wave (resolved)

- I1 (memory): the dirty baseline no longer holds the StemsState, so a removed or replaced stem's buffer is released at once (see the dirty baseline above). A test checks that no store field reaches a removed stem.
- I2: a drums stem shorter than 90% of the mix is not usable; the mix is used with the note "The drums stem is too short compared with the mix; using the mix." Drum hits past the mix end are dropped when the drums stem is longer.
- M1: removing a stem (or Clear stems) also removes its level curve from the stored analysis at once, so a mapping on it stops reacting before re-analysis finishes. Hits and tempo source stay until re-analysis.
- M2: progress weights with stems apply only when a drums stem is loaded; M3: the "from drums stem / from the mix" line shows only for a detected (not user-set) tempo and when a stem is loaded.
- M4: a generation counter per stem row (`state/stemGeneration.ts`) is bumped when a load starts, by `setStem`, `clearStems` and `applyLoaded`; a decode whose counter moved is dropped (no stem, no analysis, no notice). The newest load into a row wins.
- M5: replacing the mix while stems are loaded shows "Stems from the previous track are still loaded. Clear stems if they belong to another song."; the same stem note is not shown again for the same stem files.
- M6 (deviation from the Errors section): a silent non-drums stem is loaded with an all-zero level curve and no notice; only a silent drums stem gets a note.
- Memory estimate: about 0.46 GB steady with the mix plus four 4-minute stems, about 0.7 GB at the peak while analysing; a 4 GB machine may struggle.

### Follow-ups

- Per-stem frequency bands (low/mid/high per stem).
- Muting of stem lanes.
- Editing of stem hits.
- Stem-based section looks (phase 3c).
- Real analysis cost with four stems, to be measured by the user (the numbers above are for one drums stem).
- Decoded stem buffers stay in memory (about 60-90 MB each for a normal song), so four stems add 250-350 MB on top of the mix.
- The loose ends from earlier phases (Phase 3) are still open.
- Debounce re-analysis by about 250 ms after a stem change.
- Cache the mono render per stem buffer so re-analysis does not redo it.
