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
