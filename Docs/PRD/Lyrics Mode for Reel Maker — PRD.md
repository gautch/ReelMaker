# Lyrics Mode for Reel Maker — PRD

Nov 22, 2026 · @Josh Goodwin

## Summary

Reel Maker gets a second project type, **Lyrics**: a full-song lyric video with real 3D text, timed from an LRC file, reacting to the same beat analysis as reels, and exported in 9:16 and 16:9 through the existing exporter. It is built inside Reel Maker, not as a separate app.

**Why inside.** Reel Maker already has the hardest parts of the earlier standalone plan: a WebCodecs export pipeline, background video with fast decode and beat cuts, tempo and drum-hit analysis, a marker timeline, project save and relink, undo, the Help drawer and the NASA/Braun theme. Rebuilding them would duplicate that work and leave a second app to maintain. The new work is the lyric data, the 3D text engine and its presets, line transitions, and compositing exports.

**What changes from the earlier PRD.**

- No export spike. It is replaced by an integration spike: render one 3D line into Reel Maker's existing frame path and export it.
- No new app shell or stack. Lyrics mode uses Reel Maker's React, zustand and Vite setup and adds Three.js.
- Extreme can be driven by Reel Maker's existing drop and breakdown markers and reaction dials, not only by hand-drawn ranges.
- Video backgrounds are no longer a later item. They already exist.

**Proof of concept.** A Three.js test page with four presets and a Simple-to-Extreme slider showed the target look is reachable: [Extreme Text Test](https://claude.ai/artifact/D3rCVs8CowpQmoAC1jLiFN).

**Basis.** Facts about Reel Maker come from its repository as of 2026-11-23: the README, backlog, package.json, renderer, exporter and project types. Nothing else in the codebase was reviewed yet.

## Goals and non-goals

Version 1 succeeds if a user can go from a song and an LRC file to two upload-ready lyric videos in one sitting, with Extreme moments that look as good as the prototype, and Reel Maker's existing projects behave exactly as before.

**Goals**

1. A Lyrics project type: audio plus LRC in, a styled full-song lyric video out, in 9:16 and 16:9.
2. Four launch text presets with a Simple and an Extreme state: Gold Award, Candy, Fire, Chrome.
3. One intensity dial for the whole look, set by ranges and fades on the timeline, by Reel Maker's existing markers (drop, breakdown) and by its reaction dials.
4. Line transitions from one dropdown, with separate exit and enter in advanced options.
5. Green screen and glow-on-black exports for compositing in DaVinci Resolve, Premiere Pro, Final Cut Pro and CapCut.
6. No regressions: Reel projects open and export as before, and Lyrics mode stays behind a flag until release.

**Non-goals for version 1**

- A separate lyric app.
- Changes to the ten existing reel layouts.
- Automatic word alignment from audio, accounts, mobile, and 4K export.
- Per-letter animation authoring.
- True-alpha formats (ProRes 4444, PNG sequence). These come after version 1.

## Reuse and new work

About two thirds of the product exists. This table shows where Lyrics mode plugs in. Paths are under `app/src`.

| Area | Reel Maker today | Lyrics mode |
| --- | --- | --- |
| Export | `export/encode.ts`: `encodeClip` calls a draw-frame callback for each frame at time t; H.264 High (12 Mbps, 16 Mbps at 60 fps), AAC 192 kbps, mp4-muxer, writes to a chosen folder, progress, cancel, wake lock | Reused. Add a bitrate option and a background mode (included, green, black). |
| Frame state | `engine/frameState.ts`: everything on screen at time t, shared by preview and export | Extended with lyric state: current line and words, intensity, transition progress. |
| Renderer | `renderer/renderFrame.ts`: Canvas 2D. Backgrounds, darken, flash, then layout draw commands. A comment already reserves a WebGL pass | New lyric layer drawn by Three.js on its own offscreen canvas and composited into the frame. |
| Backgrounds | `media/`: images and video, fast WebCodecs decode for H.264 MP4, cuts on beat, kick, snare or marker, playback direction flips | Reused as is. Add None, green and black for compositing exports. |
| Analysis | `analysis/`: tempo, kick, snare and hat hits, song sections and energy in a Web Worker, plus optional stems | Reused. Feeds intensity and motion. |
| Timeline and markers | `ui/timeline/`, `model/markers.ts`: flash, cut, punch, next line and blank points; breakdown, drop, blackout, freeze and spotlight ranges; named sections | New lyric lane (lines and words) and intensity lane. Existing markers can drive intensity. |
| Reactions | `reaction/`: dials (darken, flash, zoom, text scale, waveform, text nudge) mapped from signals, with Subtle, Punchy and Heavy presets | Add intensity as a dial that can be mapped like the others. |
| Project | `model/types.ts`, `project/`, `state/`: save, open, session drafts, relink, 5 MB cap, undo history | Add lyrics data and a project kind; bump the schema; lyric edits join undo. |
| Text and layouts | Ten 2D layouts, six typefaces, title and artist fields | Layouts stay. Lyric text is a separate layer on top of them. |
| UI | React shell and panels (Audio, Layout, Text, Background, Direct, Tempo, Style, Export), NASA/Braun theme, Help drawer | New Lyrics and Text Style panels in the same theme, plus Help and FAQ entries. |
| Quality | vitest for pure modules, snapshot tests of layouts, manual checklist, dev pages (`/#layouts`, `/#controls`) | Same pattern: unit tests for LRC parsing, intensity and motion, a `/#lyrics` dev page, a checklist section. |

## Workflow in Reel Maker

The primary user is a musician or small creator making a lyric video for their own song. The flow follows Reel Maker's existing tabs, so nothing is relearned.

1. **New project, choose Lyrics.** Pick the audio file. Analysis runs as it does today (tempo, hits, sections).
2. **Lyrics tab.** Import an LRC file (standard required, enhanced optional). Lines appear on a lyric lane in the timeline. Fix timing by dragging, edit text inline.
3. **Text Style tab.** Choose a preset (Gold Award, Candy, Fire, Chrome), edit the text, change a few named color roles, then open advanced controls for extrude, bevel, lights and materials.
4. **Intensity lane.** Mark Extreme moments with ranges and fades, or tick "drive from drops and breakdowns" to use the markers Reel Maker already detects. Preview shows the dial moving.
5. **Motion.** Pick how lines change (default Cascade or Dissolve). Open advanced for separate exit and enter, stagger, overlap and easing.
6. **Background.** Image or video from the existing Background tab, or None for compositing.
7. **Export.** Choose 9:16, 16:9 or both, plus Normal, Green screen or Glow on black. Files are written to the chosen folder.

## Core concepts

**Presets are recipes.** A preset is a JSON file holding two parameter sets of identical shape, `simple` and `extreme`, plus named color roles. Users never edit curves per parameter.

**One intensity dial.** A single value from 0 to 1 blends every parameter between the two sets at once: numbers and colors interpolate, so the whole look moves together. Most of a song sits near 0; key words and sections go to 1. This is what keeps a video cohesive.

**Layered shells.** The Extreme look is built from up to four stacked outline layers of the same text (face, two rims, body), each with its own offset, depth, bevel and material. Offsetting the bevel creates the nested outlines seen in gold-award style type.

**Color roles.** Users edit a few named swatches (for example Face, Rim, Body, Glow). Each role maps to the layer fields that use it, so one change recolors every layer consistently.

**Intensity sources.** Intensity at time t is the maximum of hand-drawn ranges, marker-driven ranges and an optional reaction-dial contribution. Fades use ease-in, ease-out, S-curve, linear or hard edges. Evaluation is per word as it appears by default, with a continuous option.

## Feature requirements

### Lyrics data and lanes

1. Import standard LRC (line timestamps) as required input; enhanced LRC (`<mm:ss.xx>` word times) as optional. Without word times, estimate them by syllable weighting.
2. Line end is the next line's start, capped by a maximum hold so long gaps clear the screen.
3. Timeline gains a lyric lane (lines, words) and an intensity lane, alongside Reel Maker's existing marker lane. Lines can be dragged, split, merged and edited inline.
4. Extreme ranges and fades live in the project, not in the LRC file. Lyric edits join the existing undo history.
5. Existing markers (drop, breakdown, next line, blank) keep their meaning. Next line and blank apply to lyric lines too.

### Style designer

- Preset picker with four launch presets, each with Simple and Extreme states and a live preview.
- Editable text, font choice and named color roles up front.
- Advanced: extrude depth, bevel size and segments, per-layer offset, light angle and strength, material (metalness, roughness, clearcoat), gradient stops, glow and sparkle amounts.
- Fonts: reuse Reel Maker's bundled typefaces and add two or three chunky display faces for Extreme looks.
- Geometry rebuilds only on shape changes and is cached per intensity step (20 steps); colors and glow update continuously.

### Layout and draw order

- Lyric text is centered by default with auto-fit to the frame for both ratios; users can nudge position and scale.
- Draw order: background, darken, flash, lyric layer, then layout draw commands (title, artist, waveform). Layouts can be hidden in Lyrics projects.
- Reaction dials (zoom, text scale, nudge, flash) apply to the lyric layer as they do to layout text.

### Motion and transitions

One dropdown sets how a line leaves and the next enters. Simple by default; separate exit and enter is an advanced option.

- Basic: Instant, Dissolve.
- Text presets: Cascade, Flip, Zoom through, Rise, Light sweep, Assemble, Pop.
- Directional: Move in, Move out, Push, Slide in, Slide out.
- Tweaks: duration, easing, direction, stagger (none, letter or word, with order), overlap, lead-in.
- All motion is an analytic function of time so preview and export match exactly.

### Backgrounds and preview

- Background uses Reel Maker's image and video pipeline unchanged, including beat cuts. Video loops for full-song length.
- Compositing backgrounds: None (transparent preview checkerboard), Green, Black.
- Preview uses the same frame function as export, at reduced resolution during editing, with play, scrub and loop-a-range.

## Integration architecture

Lyrics code lives in `app/src/lyrics/` behind a feature flag, with its own dev page, like the layouts dev page. Reel code paths are not edited except at a few named seams.

**Frame path.** `renderFrame` already draws backgrounds, darken and flash to a 2D canvas, then layout commands. Lyrics adds a step between them:

1. `frameState` computes lyric state for time t (current and previous line, word progress, transition progress, intensity).
2. A Three.js renderer draws the lyric layer to its own OffscreenCanvas at the export size, using a transparent clear.
3. `renderFrame` composites that canvas with `drawImage`. Premultiplied alpha must be handled so rims and glow do not gain dark halos.
4. `encodeClip` receives the same draw-frame callback it takes today. It needs only two additions: a bitrate option and a background mode.

**Seams touched in existing code.**

| Seam | Change |
| --- | --- |
| `model/types.ts` | Add `kind: 'reel' \| 'lyrics'` and an optional `lyrics` block; bump schema version with migration. |
| `engine/frameState.ts` | Add optional lyric state; unchanged for reel projects. |
| `renderer/renderFrame.ts` | Insert the lyric composite step; skip when absent. |
| `export/encode.ts` | Bitrate and background options. |
| `ui/` | New tabs shown only for Lyrics projects. |
| Reaction mapping | Intensity added as a dial target. |

**Data model additions.** Project stores lines (`start`, `end`, `text`, optional `words[]` with times and a `source` flag of lrc, enhanced or estimated), a style block (preset id, edited parameters, color roles, font), motion settings, intensity ranges (start, end, fade in and out, curves), and an export background mode. Media files stay referenced by name, as today. A 5 MB project cap is ample for text. Presets ship as JSON files in the app and are copied into the project when edited.

**Determinism.** Every frame is a pure function of the project, analysis and time t. Springs are analytic, randomness is seeded, nothing reads the wall clock. This preserves Reel Maker's core rule and makes preview match export.

**Performance.** Three.js and the text geometry run on the GPU; geometry is cached per intensity step. Budget: full-song export at 1080p no slower than about twice real time on a mid-range GPU (RX 6600 class). Measured in the integration spike.

## Export and compositing

The exporter is Reel Maker's: H.264 MP4 with AAC audio written to a chosen folder, with progress, cancel and wake lock. Lyrics adds output options. H.264 MP4 carries no alpha, so compositing uses a keyable background instead.

| Mode | Output | Use |
| --- | --- | --- |
| Normal | 1920×1080 and/or 1080×1920 MP4 with background | Upload-ready |
| Green screen | MP4, flat #00FF00 background, higher bitrate (about 20 Mbps), bloom reduced so edges key cleanly | Key in DaVinci Resolve, Premiere Pro, Final Cut Pro, CapCut |
| Glow on black | MP4, black background, full bloom | Screen or Add blend over footage |
| True alpha (after v1) | ProRes 4444 or PNG sequence via a headless render and ffmpeg; WebM alpha tested in the spike | Full transparency |

**Requirements**

1. Both ratios can be exported in one run; each is a separate file.
2. Output is deterministic: the same project and the same time give the same frame.
3. Long songs stream to disk, so memory stays flat.
4. A "Preview as keyed" toggle shows the green or black result before export.
5. Help includes a short key-out guide for each of the four editors.

All four target editors have a chroma keyer. Support for true alpha formats varies by editor, so it is tested per editor before it is promised.

## Prototype findings

A Three.js (r187) test page tried four presets with a Simple-to-Extreme slider: [Extreme Text Test](https://claude.ai/artifact/D3rCVs8CowpQmoAC1jLiFN).

**What worked**

- Stacked text shells, built with bevel offsets, give the nested-outline look.
- A custom studio environment (softboxes baked to a reflection map) beats the default environment for metals.
- Neutral tone mapping keeps saturated colors; ACES washed them out.
- Three-stop gradients (top, mid, bottom) avoid a gray midpoint.
- Fire as a shader on the emissive channel, plus sprite sparkle and streaks, adds energy cheaply.
- One intensity value drives geometry, color and effects together.

**What it took**

- Several rounds of lowering bloom, environment and key-light strength to stop gold, chrome and fire blowing out to white.
- Loosening the camera auto-fit so a long line stays in frame.
- Bundling the font loader locally; the stock loader fetches a library from a CDN and fails on restricted pages.

**Not proven yet**

- Frame cost at 1080p on real hardware, and in the Reel Maker export loop.
- Compositing a Three.js canvas into the 2D frame without edge artifacts.
- Word-level motion and stagger on the Extreme shells.
- True-alpha export routes.

## Milestones

Each milestone ends at a gate. Lyrics stays behind a feature flag until M7.

1. **M0 — Ship Reel Maker.** Tag a release of the current app so Lyrics work starts from a stable base. Gate: release tagged, manual checklist passed.
2. **M1 — Integration spike.** Render one 3D text line (Gold, Simple and Extreme) with Three.js on an OffscreenCanvas, composite it in `renderFrame`, export 16:9 and 9:16 through `encodeClip`. Measure frame time at 1080p. Test WebM alpha. Gate: both files play correctly, no edge halos, full-song export no slower than about 2× real time. If it fails, decide between lower-resolution 3D layer, fewer shells or a headless render path before going on.
3. **M2 — Lyrics data.** Project kind and schema migration, LRC parser (standard and enhanced, estimated word timing), lyric lane, inline editing, undo. Gate: unit tests pass; a real LRC round-trips.
4. **M3 — Style engine.** Preset format, the four launch presets, color roles, Text Style tab with advanced controls, geometry cache. Gate: all four presets match the prototype at both intensities.
5. **M4 — Intensity.** Intensity lane, ranges, fades and curves, marker-driven and reaction-driven sources. Gate: a full song with Extreme moments previews smoothly.
6. **M5 — Motion.** Transition dropdown, advanced exit and enter, stagger and overlap. Gate: every preset works on all four launch styles in both ratios.
7. **M6 — Compositing exports.** None, green and black backgrounds, bitrate option, keyed preview, key-out guides tested in the four editors. Gate: clean key in all four.
8. **M7 — Polish and release.** Help and FAQ, manual checklist section, performance pass, remove the flag. Gate: acceptance criteria met.

**After version 1:** ProRes 4444 or PNG sequence export, per-word style overrides, more presets, user-saved presets, automatic word alignment.

## Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| 3D layer too slow in the export loop | Long full-song exports | Measure in M1; cache geometry by intensity step; render the 3D layer at lower size and upscale; cap shells |
| Compositing artifacts (halos, wrong alpha) | Visible edges on text | Premultiplied-alpha handling tested in M1; green-screen mode lowers bloom |
| Reel regressions | Breaks a shippable app | Feature flag, isolated `lyrics/` module, schema migration tests, run existing checklist each milestone |
| WebGL context loss or GPU differences | Preview or export fails | Recreate context on loss; keep export deterministic; test on a second GPU |
| LRC quality varies | Poor timing | Editing in the lyric lane; estimated word timing; clear import warnings |
| Extreme looks blow out on other displays | Washed or white text | Conservative bloom and key light; tone mapping tests; per-preset limits |
| Editors differ on alpha and keying | Compositing promise fails | Green screen as the v1 route; test per editor before claiming support |
| Scope growth (two products in one) | Delays | Strict v1 non-goals; milestone gates; layouts untouched |
| Project size and media relink | Lost files | Reuse existing relink; lyrics text is small |

## Open questions

- Should Lyrics projects hide the ten reel layouts entirely, or let title and artist overlays stay available?
- Does the lyric layer follow reaction dials (zoom, nudge, flash) by default, or only when switched on?
- Fonts: which two or three chunky display faces to bundle, and do the existing six typefaces stay selectable for lyrics?
- Should intensity-from-markers be on by default, given drops are detected automatically and may not match the lyrics?
- Is a configurable bitrate acceptable in the shared exporter, or should Lyrics wrap `encodeClip` with its own options?
- Where should this spec live in the repo (for example `Docs/superpowers/specs`) and in what format? A copy in the repo would keep it next to the code.
- Ship Lyrics as a mode inside Reel Maker's name, or give the combined app a new name?

## Acceptance criteria

Version 1 is done when all of these hold.

**Lyrics**

- [ ] A standard LRC imports and plays line by line in time; an enhanced LRC drives word timing; missing word times are estimated.
- [ ] Lines can be edited, retimed, split and merged, and undo and redo cover each.
- [ ] All four presets show a clear Simple and Extreme look, and the intensity dial moves between them smoothly.
- [ ] Intensity ranges, fades and curves, marker-driven and reaction-driven sources work together.
- [ ] Every transition preset works, including separate exit and enter.

**Export**

- [ ] A full song exports at 1920×1080 and 1080×1920 with audio in sync, and both play on common platforms.
- [ ] Preview and export frames match for the same time.
- [ ] Full-song export finishes within about twice the song length on an RX 6600-class GPU.
- [ ] Green screen keys cleanly in DaVinci Resolve, Premiere Pro, Final Cut Pro and CapCut; glow on black works with Screen or Add blend.

**Reel Maker**

- [ ] Existing reel projects open, play and export exactly as before.
- [ ] Lyrics projects save, reopen, relink media and restore session drafts.
- [ ] Help and FAQ cover Lyrics, and the manual checklist has a Lyrics section.
- [ ] Unit tests cover LRC parsing, intensity evaluation, motion curves and schema migration.
