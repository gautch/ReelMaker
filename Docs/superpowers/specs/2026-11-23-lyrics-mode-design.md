# Lyrics mode - design

Status: draft for user review. Date: 2026-11-23. Source: the user's lyric-video idea (3D text, LRC import, Simple/Extreme intensity) and the decision, made in chat after reading this repo, to build it as a second project type inside Reel Maker rather than a separate app. The full PRD (goals, risks, acceptance) is the Claude doc "Lyrics Mode for Reel Maker - PRD"; this file is the design summary for the repo. Decisions made with the user in chat: presets first (pick a preset, edit text and a few named colours, then advanced sliders); each preset has a Simple and an Extreme state blended by one intensity value; standard LRC required, enhanced LRC optional; motion between lines from one dropdown, separate exit and enter as an advanced option; exports for 9:16 and 16:9, plus green screen and glow-on-black for compositing in DaVinci Resolve, Premiere Pro, Final Cut Pro and CapCut.

## 1. What is reused

The export pipeline (`export/encode.ts`, `encodeClip` and its draw-frame callback), background image and video with fast decode and beat cuts, tempo and hit analysis, the marker timeline, reaction dials, project save and relink, undo, the Help drawer and the theme are reused as they are. Reel projects must open and export exactly as before.

## 2. Project kind and data

- `Project.kind: 'reel' | 'lyrics'` (missing means `reel`). Schema version bumped with a migration; old files load unchanged.
- `Project.lyrics` (Lyrics projects only): `lines[]` with `start`, `end`, `text` and optional `words[]` (each with times and a `source` of `lrc`, `enhanced` or `estimated`); `style` (preset id, edited parameters, colour roles, font); `motion` (preset, duration, easing, direction, stagger, overlap, lead-in, optional separate exit and enter); `intensity` ranges (start, end, fade in and out, curves); `exportBackground` (`included`, `green`, `black`).
- Extreme ranges and fades are stored in the project, not in the LRC file.
- Presets ship as JSON in the app: identical-shape `simple` and `extreme` parameter sets plus colour roles. Editing a preset copies it into the project.

## 3. LRC

Standard LRC (line timestamps) is required; enhanced LRC (`<mm:ss.xx>` word times) is optional. Missing word times are estimated by syllable weighting. A line ends at the next line's start, capped by a maximum hold. Edits (retime, split, merge, text) go through `updateProject` with labels, so each is one undo step.

## 4. Text engine and intensity

- Three.js text on its own OffscreenCanvas. Each preset is up to four stacked outline shells (face, two rims, body); the bevel offset of each shell produces the nested outlines.
- One intensity value from 0 to 1 blends every parameter between `simple` and `extreme` (numbers and colours interpolate). Geometry is rebuilt only when shape parameters change and is cached per intensity step (20 steps); colour, metalness, roughness and glow update continuously.
- Intensity at time t is the maximum of the hand-drawn ranges, marker-driven ranges (drop, breakdown) and an optional reaction-dial contribution. Fades: ease-in, ease-out, S-curve, linear, hard. Evaluated per word as it appears by default, with a continuous option.
- Rendering settings from the prototype: custom studio environment map, neutral tone mapping, bloom threshold 1.0, three-stop gradients, shader fire on the emissive channel, sprite sparkle and streaks.

## 5. Motion

One dropdown: Instant, Dissolve; text presets Cascade, Flip, Zoom through, Rise, Light sweep, Assemble, Pop; Move in, Move out, Push, Slide in, Slide out. Tweaks: duration, easing, direction, stagger (none, letter or word, with order), overlap, lead-in. Motion is an analytic function of time.

## 6. Frame path

Lyric state is added to `engine/frameState.ts` (current and previous line, word progress, transition progress, intensity), computed only for Lyrics projects. `renderer/renderFrame.ts` draw order becomes: background layers, darken, flash, lyric layer, layout commands. The lyric layer is drawn by Three.js to an OffscreenCanvas at the export size with a transparent clear and composited with `drawImage`; premultiplied alpha is handled so rims and glow get no dark halos. Preview and export use the same function, so they match. Every frame is a pure function of the project, analysis and time: analytic springs, seeded randomness, no wall clock.

New code lives in `app/src/lyrics/` behind a feature flag, with a dev page (`/#lyrics`) like the layouts page. Existing code is touched only at: `model/types.ts`, `engine/frameState.ts`, `renderer/renderFrame.ts`, `export/encode.ts`, the UI tab list, and the reaction mapping (intensity as a dial target).

## 7. Export

`encodeClip` stays the encoder. Additions: a bitrate option and a background mode.

- Normal: background included, H.264 MP4 with AAC.
- Green screen: flat `#00FF00` background, about 20 Mbps, bloom reduced so edges key cleanly.
- Glow on black: black background, full bloom, for Screen or Add blend.
- After version 1: ProRes 4444 or PNG sequence through a headless render and ffmpeg. WebM alpha is tested in the integration spike.

H.264 MP4 has no alpha, so compositing in version 1 relies on keying. Support for true alpha varies by editor and is tested per editor before it is promised.

## Non-goals

Changes to the ten existing layouts, automatic word alignment from audio, per-letter animation authoring, 4K, true-alpha formats in version 1, user-saved presets.

## Milestones

M0 ship and tag Reel Maker. M1 integration spike: one 3D line through `renderFrame` and `encodeClip` at both ratios, frame-time measurement at 1080p, WebM alpha test. M2 lyrics data (kind, migration, LRC parser, lyric lane, undo). M3 style engine and the four presets (Gold Award, Candy, Fire, Chrome). M4 intensity lane. M5 motion. M6 compositing exports and key-out guides. M7 polish, Help and FAQ, checklist, remove the flag. Each milestone has a gate; see the PRD.

## Testing

Unit: LRC parsing (standard, enhanced, malformed, missing word times), line end rules, intensity evaluation (ranges, overlap, fades and curves, marker-driven), preset blending, motion curves at the ends and midpoints, schema migration (reel files unchanged, lyrics files round-trip). Layout snapshots for reel projects must stay unchanged. Browser: import a real LRC, edit lines, mark Extreme ranges, preview, export both ratios, check audio sync, key the green screen file in each of the four editors. Add both to the manual checklist.

## Open questions

Whether Lyrics projects hide the reel layouts or keep title and artist overlays; whether the lyric layer follows reaction dials by default; which chunky display fonts to bundle; whether intensity-from-markers is on by default; whether the shared exporter takes a bitrate option or Lyrics wraps `encodeClip`; whether the combined app is renamed.

## Not yet verified

The cost of the 3D layer per frame in the export loop (target: full-song export at about twice the song length or better on an RX 6600-class GPU), edge quality of the composited layer, and word-level motion on the Extreme shells. M1 answers these before further work.
