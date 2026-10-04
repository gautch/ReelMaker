# Beat-Reactive Music Video Maker — PRD

Oct 4, 2026 · @Josh Goodwin

## Overview and goals

Build a local, browser-based tool that turns a finished mix, plus optional stems, into beat-aware promo videos at 15s, 30s, 60s or full-song length, in both 9:16 and 16:9, with enough control that the results of different videos don't all look the same.

The reference tool (Soundza Reel Maker) gets the basics right: pick a layout, a background, a waveform style and an accent color, preview live, and render in the browser. It stops at static styling. This tool keeps that speed and adds musical awareness: the video reacts to tempo, drums and song sections, and the user can correct and direct that behavior.

**Goals**

- Go from loading a track to an exported video in minutes, starting from presets.
- Detect BPM, drum hits and song sections automatically as a starting point.
- Let the user edit detected markers and add their own on a full-width waveform.
- Drive visual effects from continuous audio signals and from markers, with both active at once.
- Configure once, toggle between 9:16 and 16:9 to check, then export one or both.
- Run locally first, and structure the code so it can later be hosted as a plain static site behind a domain. Either way, everything stays on the user's machine: audio, stems, projects and rendered videos are never uploaded or stored on a server.

**Proposed success targets**

- A 30s promo exports in under five minutes of hands-on time.
- A second song, set up with different layouts, markers, mappings and backgrounds, looks clearly different from the first rather than a cookie-cutter copy.
- On steady-tempo tracks, cuts and pulses land on the beat grid without manual nudging.

## Reference tool and what changes

The reference is [Soundza Reel Maker](https://soundza.com/tools/music-reel-maker). The user adds a track, picks a layout and a background from Pexels footage, chooses a waveform, typeface and accent color, and adjusts three global controls (Darken, Text size, Position). A live preview shows every change. The background video loops with a crossfade so the seam is hidden, and the render happens entirely in the browser and downloads as an MP4.

| Area | Reference tool | This tool |
| --- | --- | --- |
| Audio input | One file | Final mix for preview/export, plus optional stems |
| Timing | None | BPM detection, beat grid, bar snapping |
| Rhythm | None | Drum/onset detection (kick, snare, hats from stems when present) |
| Structure | None | Auto-suggested sections (verse, chorus, drop), fully editable |
| Markers | None | Manual markers on a full-width waveform viewer |
| Effects | Static Darken, Text size, Position | Dials that can be driven by audio signals and markers |
| Aspect ratio | 9:16 | 9:16 and 16:9, toggle in preview, export one or both |
| Length | Short clips | 15s, 30s, 60s or full song |
| Backgrounds | Pexels stills and video | The user's own images and video, plus cuts that follow rhythm |
| Waveforms, typefaces, accents, layouts | Preset options | Same presets kept |

The preset-first workflow stays the default. Everything new is an optional layer on top of a preset, so a quick export is still a few clicks.

## Users and output targets

The primary user is one music producer making promo videos for their own tracks, comfortable with audio concepts like stems, BPM and sections, and wanting speed without a generic look. There is no multi-user, accounts or sharing requirement in the first version.

| Output | Length | Aspect | Resolution (proposed) | Typical use |
| --- | --- | --- | --- | --- |
| Short teaser | 15s | 9:16 or 16:9 | 1080x1920 / 1920x1080 | Reels, TikTok, Shorts hook |
| Standard promo | 30s | 9:16 or 16:9 | 1080x1920 / 1920x1080 | Release teaser, loop kit promo |
| Long promo | 60s | 9:16 or 16:9 | 1080x1920 / 1920x1080 | Longer social posts, YouTube Shorts |
| Full song | Track length | 16:9 mainly, 9:16 optional | 1920x1080 / 1080x1920 | YouTube upload |

For clips shorter than the song, the user picks the start point on the waveform (or accepts a suggested highlight). The clip start and end should snap to the beat grid or a marker so it never begins or ends mid-phrase.

9:16 and 16:9 are the same video in two shapes, sharing one project. Layout, markers and mappings are configured once; the layout engine re-flows text, waveform and background crop for each ratio, with per-ratio position overrides where the automatic result needs correcting.

## Core workflow

The flow runs left to right through six steps, and any step can be revisited without losing later work.

1. **Load audio.** Drop in the final mix (required), then optionally drop stems (drums, bass, vocals, other). The mix drives preview and export audio; stems drive analysis and reactivity when present.
2. **Analyze.** The app detects BPM, a beat grid, drum hits and suggested section boundaries, and shows them on the timeline. Analysis runs in the browser and shows progress.
3. **Choose a clip.** Pick 15s, 30s, 60s or full song, and set the start on the waveform. Start and end snap to the beat grid or a marker.
4. **Style.** Pick a preset layout, background, waveform, typeface and accent color. This step is identical in spirit to the reference tool and is fast on purpose.
5. **Direct.** Edit markers, label sections, and map signals or markers to effect dials. Presets provide sensible default mappings so this step is optional.
6. **Preview and export.** Scrub or play the live preview, toggle 9:16 and 16:9, then select one or both and render. Rendering happens in the browser and downloads the files.

## Audio analysis

Analysis produces suggestions the user can override. It never blocks the workflow: if detection is wrong or low confidence, the user can fix it by hand and keep going.

| Signal | Preferred source | Fallback (mix only) | Output |
| --- | --- | --- | --- |
| BPM and beat grid | Mix | Same | Tempo, first-beat offset, beat and bar times |
| Kick | Drum stem, low band | Low-band onsets in the mix | Timestamps with strength 0-1 |
| Snare / clap | Drum stem, mid band | Mid-band onsets in the mix | Timestamps with strength 0-1 |
| Hats / percussion | Drum stem, high band | High-band onsets in the mix | Timestamps with strength 0-1 |
| Continuous energy | Each stem separately | Mix, split into low/mid/high bands | Smoothed envelope per band at video frame rate |
| Sections | Mix | Same | Boundaries with suggested labels and confidence |

**Tempo.** Assume one constant tempo per track, show the detected BPM and a confidence value, and let the user type a BPM, tap a tempo, or nudge the grid offset. Half-time and double-time errors are the most likely failure, so offer one-click halve and double.

**Drums and rhythm.** Detect onsets per frequency band, then classify by band and strength. With a drum stem the result is clean. Without one, band-split the mix and accept some false hits; the user can mute a lane or delete individual hits.

**Sections.** Detect boundaries from changes in energy and spectral content over time (a novelty curve over bar-aligned windows is a good fit), then suggest labels such as intro, verse, build, chorus, drop and outro from simple heuristics like relative loudness and low-end density. Treat labels as guesses; boundaries snap to bar lines.

**Stems.** Accept any subset of drums, bass, vocals and other. All stems must match the mix length, and the app warns if they don't. Stems feed analysis and reactivity only; audio in the exported video always comes from the final mix.

**Implementation note.** Candidate libraries include Essentia.js (WASM) for tempo, beats and onsets, with Meyda or hand-written spectral flux as lighter options. The builder should pick based on accuracy on the user's own tracks and report what it chose.

## Timeline and marker editor

A full-width timeline sits under the preview and is the main control surface for direction. It shows the whole song, highlights the selected clip range, and stays in sync with the playhead and the preview.

**What the timeline shows**

- Full-width waveform of the mix, with a per-stem lane available when stems are loaded.
- Beat and bar grid lines, with a toggle to show beats, bars or neither.
- Detected drum hits as small ticks, one lane per drum type, each lane mutable.
- Section regions as colored bands with an editable label.
- User markers as flags, color-coded by type.
- The 15s, 30s or 60s clip window as a draggable handle pair that snaps to the grid.

**Marker types**

| Type | Purpose | Example |
| --- | --- | --- |
| Section marker | Starts a labeled section (verse, chorus, drop, custom) | Drop at bar 33 |
| Point marker | Fires a one-time event at a timestamp | Hard cut and flash on the downbeat |
| Range marker | Holds a state across a time range | Darker overlay for a breakdown |

**Editing actions**

- Click the waveform to place a marker; drag to move it; Delete removes it.
- Markers snap to the nearest beat by default, with a modifier key to place freely.
- Detected sections and hits can be accepted, moved, relabeled or deleted individually.
- Zoom and scroll the timeline for fine placement, with a minimap for the whole song.
- Keyboard shortcuts for play/pause, add marker at playhead, jump to previous/next marker, and nudge by one beat.
- Undo and redo for all marker and mapping edits.

Each section carries a **look**: a saved set of dial values and mappings (see the next section). Giving a chorus a bigger text size, brighter overlay and faster cut rate is one action: select the section and set its look.

## Reactivity and effects system

Continuous reactivity and marker-driven changes run side by side through one model: **sources** feed **mappings**, mappings move **dials**, and dials control the visuals. The user can leave the preset's defaults alone, tweak a few mappings, or build their own.

**Sources**

| Kind | Source | Description |
| --- | --- | --- |
| Continuous | Band energy | Low, mid and high energy, per stem when loaded, smoothed to 0-1 |
| Continuous | Kick / snare envelope | Decaying envelope that jumps on each detected hit |
| Continuous | Beat phase, bar phase | Sawtooth 0-1 across each beat or bar, for rhythmic sweeps |
| Event | Kick, snare, hat hit | Fires at each detected drum hit, carries hit strength |
| Event | Beat, downbeat, Nth beat or bar | Fires on the grid, such as every 2 beats or every bar |
| Event | Marker fired | Fires when the playhead crosses a point marker |
| State | Current section | Selects that section's look while inside it |

**Dials (effects)**

| Dial | What it does | Applies to |
| --- | --- | --- |
| Cut | Switches to the next background clip | Background |
| Overlay darkness | Raises or lowers the shade over the background (the reference tool's Darken) | Background |
| Brightness / flash | Brief lift in brightness | Background |
| Bloom | Soft glow on highlights | Background |
| Zoom punch | Quick scale-up that eases back | Background |
| Text swap | Steps through alternate text lines (for example the tagline, then the artist name) | Text |
| Text scale / nudge | Pulses text size or shifts its position | Text |
| Waveform response | Gain, thickness or accent intensity of the waveform | Waveform |
| Color shift | Moves hue or saturation of the grade | Background |

**Mapping parameters.** Each mapping connects one source to one dial and has an amount, a response curve (linear, ease or exponential), attack and release smoothing, a threshold below which nothing happens, and an invert switch. Several mappings can feed one dial; their contributions add and are clamped to the dial's range.

**Cut behavior.** Cuts can fire on a chosen event (every bar, every 2 beats, each kick, a marker) with a minimum gap so they don't strobe. The user picks a pool of background clips, and the app steps through them in order or in random order. Clips shorter than the gap loop with the same crossfade the reference tool uses.

**Section looks.** Each section can override dial base values and switch mappings on or off. Moving from one section to the next blends over a set number of beats (default one bar), or cuts instantly when the user chooses.

**Priority, lowest to highest.** Preset defaults, then section look, then continuous mappings, then point markers (one-shot effects), then any manual override the user pins on a dial.

**Determinism.** Every dial value is a pure function of playback time and the stored analysis data. Preview, scrubbing and export therefore show identical frames, and a render can start at any timestamp.

## Features carried over from the reference tool

These keep the same options and the same quick, preset-first feel. Names below come from the reference tool's UI and can be adjusted.

| Feature | Options kept | What changes here |
| --- | --- | --- |
| Background library | An upload-your-own tile for images and video, which is now the only source. A media bin with user tags replaces the category chips and search box | The upload tile also takes the user's own video, not just images, because nothing leaves the machine; the user can select several clips as a pool for rhythm-driven cuts, not just one |
| Waveform style | None, Bars, Mirror, Oscilloscope, Dots, Radial | Waveform can be fed by a chosen stem, and its gain and accent respond to dials |
| Typeface | Grotesk, Condensed, Serif, Mono, Clean, TikTok | Unchanged |
| Accent color | Preset swatches plus a custom color picker | Unchanged; can also be shifted per section through the Color shift dial |
| Preset layouts | Poster, Headline, Minimal, Vinyl, Editorial, Spec sheet, Caption box, Plain caption, Letterbox, Waveform card | Each layout also ships default mappings and section looks, and must work in both 9:16 and 16:9 |
| Text fields | Small caps line, track title, artist, tempo and key with a show toggle | Tempo is filled from detection and can be overridden; text swap can step through alternate lines |
| Adjustments | Darken, text size, and position (top, center, bottom) | These become base values for dials; section looks can override them |

**Background footage rules**

- Backgrounds come only from the user's own images and video, so nothing is fetched from any outside service.
- Preview with a lighter version when full-size files play poorly, and use the full-quality file for export.
- Video backgrounds loop with a crossfade at the seam, as in the reference tool.
- When a background is portrait-only or landscape-only, crop to the active aspect ratio with a draggable focus point, and warn if the crop is too tight.
- No watermark on exports.

**Local backgrounds**

- The upload tile accepts the user's own images and video, from any source. The reference tool accepts images only; here files are read in place by the browser and never uploaded, so video is safe to allow.
- Local video gets the same crossfade loop, clip-pool cuts and aspect-ratio crop as any other background.
- Supported formats depend on the browser's codecs, so unsupported files show a clear message, and long source clips offer simple in and out points.
- Projects store a reference to each local file rather than a copy, so reopening a project may ask the user to relink files that moved.
- Licensing of the user's own media is the user's responsibility.

* Loaded files collect in a media bin of thumbnails, so choosing and swapping backgrounds stays quick. Dropping a whole folder fills the bin at once.
* Clips can be tagged by the user (for example neon, nature, texture) and filtered by tag, which replaces the category chips of the reference tool.

## Preview, aspect ratio and export

**Preview**

- A live canvas preview plays the mix with every effect applied, and scrubbing the timeline updates it immediately.
- A 9:16 / 16:9 toggle above the preview switches the canvas without changing any settings, so the user can check both while configuring once.
- Position, text size and crop focus can be overridden per aspect ratio when the automatic layout is not right; overrides are marked so they are easy to find and reset.
- The preview frame rate may drop under load, but the exported video must always be frame-accurate.

**Export**

- The user chooses a length (15s, 30s, 60s or full song), then ticks 9:16, 16:9 or both. Choosing both renders the same video in each shape, one after the other.
- Output is MP4 (H.264 video, AAC audio) at the resolutions in the output table, at 30 fps by default with 60 fps optional.
- Audio in the file is the final mix, trimmed to the clip range, with an optional short fade-out at the end.
- Rendering runs in the browser, frame by frame from the deterministic dial model, so it can run faster than real time on capable machines. The finished file goes straight to the user's disk and is never uploaded. WebCodecs with an MP4 muxer is the preferred path; MediaRecorder is an acceptable fallback if it keeps quality and sync.
- For full-song renders, write output to disk as it is produced (File System Access API where available) so a 3-4 minute 1080p render doesn't exhaust memory.
- Show progress, estimated time remaining and a cancel button. A cancelled or failed render leaves the project untouched.
- File names default to track title, ratio and length (for example `track-name_9x16_30s.mp4`) and are editable.
- Chromium-based browsers on Windows are the supported target for the first version; other browsers should show a clear message instead of failing partway.

The project (track reference, stems, markers, mappings, style choices, chosen background clips) can be saved to and reopened from a local file, so a good setup becomes a reusable template for the next track.

## App UI and themes

The app's own interface uses the user's NASA/Braun theme. The theme is stored locally and is not described in this document. The user will point the builder to it at the start of development, and the builder should read it before designing any screen.

**Two separate theme layers**

- **App theme** styles the tool's chrome: panels, buttons, sliders, dials, timeline, markers, menus and typography. This is the NASA/Braun theme.
- **Video layout themes** are the preset layouts (Poster, Editorial, Spec sheet and so on). They style only the rendered video, have their own type and color rules, and are never affected by the app theme.

**Requirements**

- All app colors, type sizes, spacing, radii and control styles live in design tokens (CSS variables), with no hard-coded values in components, so the theme can be applied or revised in one place.
- Until the theme is supplied, build with neutral placeholder tokens that make it easy to swap in.
- Marker colors, lane colors and states on the timeline must stay readable in the theme and meet normal contrast guidelines.
- Dials and sliders are the most visible controls in the app, so they should be designed together with the theme rather than styled as an afterthought.

**Proposed app layout**

- Left: a control panel with sections for Audio, Layout, Text, Background, Style, Direct (mappings and looks) and Export, in the spirit of the reference tool's stacked panel.
- Center: the preview canvas with the aspect ratio toggle and transport controls.
- Bottom, full width: the timeline and marker editor.
- Narrow screens are not a priority for the first version; a desktop-sized window is the design target.

## Technical approach

A single-page web app built as a plain static site: all audio analysis and rendering happen in the browser, and the first version needs no server at all. Nothing the user loads or makes is ever uploaded. The app calls no outside service.

&#91;embedded content: architecture · local-first, 9 parts\]

Preview and export read the same dial values, so they match frame for frame. Nothing leaves the browser: audio, stems, images and video are read from the user's disk and processed in place.

**Proposed stack** (the builder may substitute where it has a better reason)

- TypeScript with a mainstream front-end framework and a Vite-style dev setup.
- Canvas 2D for compositing, or WebGL if bloom and color effects need shaders.
- Web Audio for decoding, with analysis in a Web Worker so the UI stays responsive.
- WebCodecs plus an MP4 muxer for rendering.
- Static hosting only, with no application server and no outside services.
- Project files saved as plain JSON.

**Local first, public later**

- Local: any simple local web server serves the static files. Audio, stems and renders stay on the machine.
- Public: the whole app is static files, so hosting behind a domain means putting them on any static host, with no server code to run. Each visitor's audio, stems, projects and rendered videos stay in their own browser: nothing is uploaded, stored or logged server-side, so there is no user data to host or protect.
- Keep that path open from day one: relative asset paths, no absolute file paths, no server-side state, and no outside service needed to run.

## Phasing and open questions

Build in four phases so a usable preset-based tool exists early and each new layer can be judged on real tracks before the next one starts.

&#91;embedded content: roadmap · 4 phases, 4 gates\]

Diamonds mark the gate that must pass before the next phase begins.

**Acceptance criteria**

1. **Foundation.** With a mix loaded, the user can pick a layout, a background from their own images or video, a waveform, typeface and accent, preview in both aspect ratios, and export a 15s or 30s MP4 in either or both. The interface is built on app theme tokens.
2. **Analysis.** BPM, beat grid, drum hits and section suggestions appear on a basic timeline for the user's own tracks, with halve and double tempo correction available.
3. **Direction.** Markers can be added, moved and labeled. Mappings and section looks visibly change the video, and a second song can be set up to look clearly different from the first.
4. **Stems and scale.** Stems feed their own lanes and reactivity, a full song renders to disk without running out of memory, and a project can be saved and reopened.

**Open questions**

- Render time: the proposed target is that a 60s clip exports in no more than about twice its length (around 2 minutes) on the user's Windows machine. The builder should measure export time early in phase 1 and report it, so the target can be confirmed or changed with real numbers.
