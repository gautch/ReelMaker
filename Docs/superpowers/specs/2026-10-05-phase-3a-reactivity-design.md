# Phase 3a: Reactivity engine - design

Status: draft for user review. Date: 2026-10-05.

Phase 3 (Direction) of the PRD is split into sub-phases, each with its own spec, plan and merge:

- **3a Reactivity (this spec):** sources -> mappings -> dials, presets, the Direct tab cards.
- 3b Cuts: rhythm-driven switching between a pool of background clips.
- 3c Markers and section looks: point/range/section markers, per-section looks, undo/redo.
- 3d Editing detections: accept, move, relabel, delete detected hits and sections.

Order chosen by the user: reactivity first, because the video starts moving with the music immediately and markers later feed the same sources.

## Goals

- Dial values driven by audio signals through user-editable mappings.
- Presets that make the video react with no setup (Off, Subtle, Punchy, Heavy; new projects start on Subtle).
- Preview and export stay frame-identical: every dial value is a pure function of `(project, analysis, t)`.
- Without analysis or tempo, output is exactly what Phase 1/2 produce today.

## Non-goals (3a)

Markers, Cut dial, section looks, Bloom, Color shift (needs a WebGL grade pass), stem sources, undo/redo, per-layout presets.

## Data path

```
analysis (once per track)         project (saved)             each frame
 hits, tempo, sections     +      reaction: {preset,     ->  signals(t) -> mappings -> dial values -> frameState
 + energy curves                   mappings[]}                 (pure)       (pure)      (clamped)
```

### Signals (sources), all pure functions of `t`

| Signal | Definition |
| --- | --- |
| Kick, Snare, Hat envelope | Jumps to the hit strength at each detected hit of that lane, then decays exponentially. Computed from the last hit at or before `t` (binary search), no replay. |
| Low, Mid, High energy | Analysis stores one smoothed 0..1 curve per band at 100 values per second; the signal is an interpolated lookup. |
| Beat phase, Bar phase | Sawtooth 0..1 across each beat / bar from `Tempo` (4/4). 0 without tempo. |

Muted lanes (Timeline Mute) stay view-only and do not affect signals.

### Mapping

`Mapping = { id, dial, source, amount, curve ('linear'|'ease'|'exp'), attack, release, threshold, invert }`.

Evaluation per frame: read source at `t`; apply invert; subtract threshold and rescale; apply curve; multiply by amount; smooth with attack/release. Smoothing is analytic and stateless: the smoothed value is computed from the signal over a short trailing window (about 4x the release time), so evaluating at any `t` in any order gives the same result. Several mappings on one dial add, then the dial's total is clamped to its range.

### Dials in 3a

| Dial | Effect | Range of modulation |
| --- | --- | --- |
| Overlay darkness | Adds to the existing darken overlay alpha | clamp total 0..1 |
| Flash | White layer above background, below layout | alpha 0..0.6 |
| Zoom punch | Scales background layers about the centre | up to +8% |
| Text scale / nudge | Multiplies layout `textScale`, shifts position a few px | scale 0.5..2 total |
| Waveform response | Scales waveform gain and thickness via layout draw commands | gain 0.5..2 |
| Text swap | Chooses which alternate text line shows, from the bar index | steps on Every bar / Every 2 bars / Each kick |

Static dials (Darken, Text size, Position) stay in their tabs and are the base value; mappings add on top. Priority order from the PRD is kept where it applies in 3a: preset defaults, then mappings. Section looks, point markers and manual pins arrive in later sub-phases.

### Rendering (Canvas 2D only)

`FrameState` gains `flash`, `zoom`, `waveGain`, `textSwapIndex`, plus the modulated `darken` and `textScale`. `renderFrame` draw order becomes: background layers (scaled by zoom) -> darken overlay -> flash layer -> layout commands (flash is drawn after the darken overlay so it is not buried). A WebGL grade pass remains the plan for Bloom and Color shift in a later phase.

### Data and storage

- `project.reaction = { preset: 'off'|'subtle'|'punchy'|'heavy'|'custom', mappings: Mapping[] }`.
- `analysis.energy = { low, mid, high }` as `Float32Array`s at 100 Hz, computed in the existing worker from the spectrum it already builds.
- Projects without `reaction` load as Subtle. Text swap needs `text.alternates: string[]` (tagline, artist name); the Text tab gains an optional field for them.

## Direct tab

1. **Reaction preset** segmented bar: Off, Subtle, Punchy, Heavy. Editing any card shows "Custom". Picking a preset while Custom edits exist asks for confirmation (same pattern as Re-analyze).
2. **Dial cards**, one per dial: live value meter (moves during playback), Source picker (Off, Kick, Snare, Hat, Low, Mid, High, Beat phase, Bar phase), Amount rail slider, Release rail slider, an Advanced fold-out (Curve, Attack, Threshold, Invert), and "+ Add source" which stacks a second mapping row in the same card (with a remove button).
3. **Text swap card:** event picker (Every bar, Every 2 bars, Each kick). Shown only when at least one alternate line exists.
4. The Overlay darkness card shows "base 0.35 + reaction".
5. **No analysis yet:** cards are disabled with the note "Load a track and run analysis to enable reactions."

Controls reuse the Phase 1 rail slider, segmented bar and rotary dial. Meters use existing viz tokens; no new colours.

## Presets

- **Off:** no mappings.
- **Subtle:** low energy -> Overlay darkness (small), kick -> Zoom punch (small), snare -> Flash (very small).
- **Punchy:** kick -> Zoom punch and Flash, low energy -> Overlay darkness, snare -> Text scale, hat -> Waveform response.
- **Heavy:** Punchy with larger amounts, plus bar phase -> Overlay darkness sweep.

Exact numbers are tuned by eye on the two reference tracks and recorded in the spec's "Deviations" section after the build.

## Error handling and edge cases

- No analysis / no tempo: all mappings evaluate to 0; Phase 1/2 output unchanged; layout snapshots do not change.
- Phase signals return 0 without tempo; hit envelopes return 0 before the first hit.
- Stale analysis after Re-analyze: energy curves are replaced together with hits.
- Mapping values are clamped; invalid saved values fall back to defaults.

## Testing

- Unit tests: each signal (envelope decay, phases, energy lookup), mapping maths (curve, threshold, invert, attack/release, stacking, clamp), presets, `frameState` determinism (same `t` gives identical output on repeats and out of order).
- All existing tests stay green; export frame paths use the same `frameState`.
- Manual checklist additions: kick-driven Zoom punch lands on kick ticks; Off removes all motion; an export matches the preview; no strobing at 60 fps with Heavy.
- Measure: export time with Heavy at 30 and 60 fps versus the 0.21x / 0.45x baselines, and report it.

## Deviations and follow-ups

Recorded after the build.

- Waveform response scales the waveform gain only; thickness is deferred.
- Text scale does not nudge position (layouts use three fixed positions); nudge is deferred.
- Band energy is stored at the analysis frame rate (about 86 values per second) with an explicit `t0`, not at 100 Hz.
- Mappings need analysis; only the phase sources (Beat phase, Bar phase) need a tempo. Hit and energy sources work without one.
- Text swap replaces the track title with the alternate lines.
- Draw order is background (zoomed about the centre) -> darken overlay -> flash -> layout (see the fix-wave notes below; this supersedes the order in the Renderer section).
- Text swap uses the existing `.seg` button group, because SegBar is a progress meter in this codebase.
- The "base" readout on the Overlay darkness card shows the project-level value and ignores per-ratio overrides.

### Known minors / follow-ups

- Keyboard can still change sliders in the disabled Direct tab (a disabled fieldset does not cover role=slider).
- Meters keep their last width when analysis goes null.
- The mapping id counter resets on every page load; reseed it when projects load (Phase 4).
- Per-frame cost: the kick scan for Text swap is O(n), and usableAlternates runs on every tick.
- Negative zoom is not clamped in renderFrame.
- A hidden Text swap mode stays set when alternates drop to 0 (reactionAt ignores it).

### Final tuning and fix-wave notes

- Final preset darken amounts: Subtle low -> Overlay darkness 0.3; Punchy low -> Overlay darkness 0.4; Heavy low -> Overlay darkness 0.6 and Heavy Bar phase -> Overlay darkness 0.25.
- The darken contribution from reactions is capped at 0.35 (DIAL_LIMIT), flash at 0.6 and zoom at 0.08, matching the caps above. Zoom and flash are also clamped at 0 from below.
- Flash is drawn after the darken overlay so a flash is not buried under a dark overlay.
- The energy curves are centred-smoothed (about 80 ms), so they lead hits by roughly 40-50 ms. That is fine for darkness; avoid mapping Low to Zoom if exact kick timing matters. Follow-up: make the smoothing trailing.
- Bar and 2-bar text swap count bars from the track offset, not from the clip start, so a clip can open on an alternate line. Follow-up.
- Phase 4 save/load must merge defaults for `reaction` and `textAlternates`, clamp values, and reseed `newMappingId`.
- Still pending the user's manual checklist: the export-time measurement (Heavy at 30 and 60 fps) and the feel of the presets on real tracks.
- Resolved in the fix wave: the disabled Direct tab is now inert (keyboard cannot change sliders), meters reset to 0% when analysis goes null, and negative zoom/flash are clamped.
